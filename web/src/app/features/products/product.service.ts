import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  MAX_PRODUCT_IMAGES,
  isImageFile,
  mapProduct,
  toProductRow,
  type Product,
  type ProductInput,
  type ProductRow,
} from '../../core/models/product.model';

const STORAGE_BUCKET = 'product-images';
/** URLs firmadas válidas por 1 hora. */
const SIGNED_URL_TTL_SECONDS = 3600;

/** Extensión de archivo a partir del MIME type o del nombre. */
function fileExtension(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (fromName && fromName !== file.name.toLowerCase()) return fromName;
  const mimeExt: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/svg+xml': 'svg',
  };
  return mimeExt[file.type] ?? 'bin';
}

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly table = () => supabase.from('products');

  /** Lista productos activos (deleted_at IS NULL) con sus channelIds. */
  async list(): Promise<Product[]> {
    const { data, error } = await this.table()
      .select('*')
      .is('deleted_at', null)
      .order('name', { ascending: true });
    if (error) throw error;
    const rows = (data ?? []) as ProductRow[];
    const channelsByProduct = await this.channelIdsFor(rows.map((r) => r.id));
    return rows.map((r) => mapProduct(r, channelsByProduct.get(r.id) ?? []));
  }

  async get(id: string): Promise<Product | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as ProductRow;
    const channelsByProduct = await this.channelIdsFor([row.id]);
    return mapProduct(row, channelsByProduct.get(row.id) ?? []);
  }

  async create(data: ProductInput): Promise<Product> {
    const { data: row, error } = await this.table()
      .insert(toProductRow(data))
      .select('*')
      .single();
    if (error) throw error;
    const product = row as ProductRow;
    await this.syncChannels(product.id, data.channelIds);
    return mapProduct(product, data.channelIds);
  }

  async update(id: string, data: ProductInput): Promise<Product> {
    const { data: row, error } = await this.table()
      .update({ ...toProductRow(data), updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();
    if (error) throw error;
    const product = row as ProductRow;
    await this.syncChannels(id, data.channelIds);
    return mapProduct(product, data.channelIds);
  }

  /** Actualiza solo el estado del producto activo. */
  async updateStatus(id: string, status: Product['status']): Promise<void> {
    const { error } = await this.table()
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;
  }

  /** Soft delete: marca deleted_at y limpia product_channels. */
  async remove(id: string): Promise<void> {
    const { error } = await this.table()
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;
    const { error: pcError } = await supabase
      .from('product_channels')
      .delete()
      .eq('product_id', id);
    if (pcError) throw pcError;
  }

  /**
   * Sube imágenes al bucket privado y añade sus paths a `products.images`.
   * Valida: máx. MAX_PRODUCT_IMAGES en total y tipo imagen antes de subir.
   * Si la subida falla a mitad o la actualización de la columna falla,
   * elimina (best-effort) los archivos ya subidos para no dejar huérfanos.
   * Devuelve los paths nuevos.
   */
  async uploadImages(productId: string, files: File[]): Promise<string[]> {
    if (files.length === 0) return [];

    const invalid = files.find((f) => !isImageFile(f));
    if (invalid) {
      throw new Error(`"${invalid.name}" no es un archivo de imagen`);
    }

    const existing = await this.currentImages(productId);
    this.assertImageCapacity(existing.length, files.length);

    const newPaths: string[] = [];
    try {
      for (const file of files) {
        const path = `${productId}/${crypto.randomUUID()}.${fileExtension(file)}`;
        const { error } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        newPaths.push(path);
      }

      // Re-chequeo con datos frescos antes de escribir (mitiga la race
      // read-check-update; con un solo usuario la ventana residual es mínima).
      const fresh = await this.currentImages(productId);
      const merged = [...fresh, ...newPaths];
      this.assertImageCapacity(fresh.length, newPaths.length);

      const { error: updateError } = await this.table()
        .update({ images: merged })
        .eq('id', productId);
      if (updateError) throw updateError;
    } catch (err) {
      // Los paths nuevos aún no están en products.images: limpiar storage.
      await this.cleanupUploads(newPaths);
      throw err;
    }

    return newPaths;
  }

  /**
   * Quita paths de `products.images` y luego elimina los objetos del bucket.
   * El borrado en storage es best-effort: si falla, quedan objetos huérfanos
   * pero la columna ya no los referencia (la UI no muestra imágenes rotas).
   */
  async removeImages(productId: string, paths: string[]): Promise<void> {
    if (paths.length === 0) return;

    const current = await this.currentImages(productId);
    const removed = new Set(paths);
    const remaining = current.filter((p) => !removed.has(p));

    const { error: updateError } = await this.table()
      .update({ images: remaining })
      .eq('id', productId);
    if (updateError) throw updateError;

    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove(paths);
    if (storageError) {
      console.warn('No se pudieron eliminar objetos de storage:', storageError);
    }
  }

  /** Descarga el contenido binario de una imagen del bucket privado. */
  async imageBlob(path: string): Promise<Blob> {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(path);
    if (error) throw error;
    if (!data) throw new Error(`No se pudo descargar la imagen: ${path}`);
    return data;
  }

  /** URLs firmadas (temporal) para las imágenes de un producto. */
  async imageUrls(product: Pick<Product, 'images'>): Promise<string[]> {
    const entries = await this.imageEntries(product);
    return entries.map((e) => e.url).filter((u): u is string => !!u);
  }

  /**
   * Pares path → URL firmada (o null si falló), conservando el orden.
   * Útil para galerías que necesitan saber qué path representa cada imagen.
   */
  async imageEntries(
    product: Pick<Product, 'images'>,
  ): Promise<{ path: string; url: string | null }[]> {
    const paths = product.images;
    return this.imageEntriesForPaths(paths);
  }

  /** URLs firmadas para una lista de paths del bucket (sin nulos). */
  async imageUrlsForPaths(paths: string[]): Promise<string[]> {
    const entries = await this.imageEntriesForPaths(paths);
    return entries.map((e) => e.url).filter((u): u is string => !!u);
  }

  /** Pares path → URL firmada (o null si falló), conservando el orden. */
  async imageEntriesForPaths(
    paths: string[],
  ): Promise<{ path: string; url: string | null }[]> {
    if (paths.length === 0) return [];
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    if (error) throw error;
    return paths.map((path, i) => ({
      path,
      url: data?.[i]?.signedUrl ?? null,
    }));
  }

  /** paths actuales en products.images (array de text, nunca null tras default). */
  private async currentImages(productId: string): Promise<string[]> {
    const { data, error } = await this.table()
      .select('images')
      .eq('id', productId)
      .single();
    if (error) throw error;
    return ((data as { images: string[] | null } | null)?.images ?? []) as string[];
  }

  private assertImageCapacity(existingCount: number, addingCount: number): void {
    if (existingCount + addingCount > MAX_PRODUCT_IMAGES) {
      throw new Error(`Máximo ${MAX_PRODUCT_IMAGES} imágenes por producto`);
    }
  }

  /** Borra del bucket los archivos recién subidos (best-effort, nunca lanza). */
  private async cleanupUploads(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    } catch {
      // Best-effort: si falla la limpieza, quedan objetos huérfanos en storage.
    }
  }

  /** Consulta product_channels y devuelve mapa product_id → channel_ids. */
  private async channelIdsFor(productIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (productIds.length === 0) return map;
    const { data, error } = await supabase
      .from('product_channels')
      .select('product_id, channel_id')
      .in('product_id', productIds);
    if (error) throw error;
    for (const row of (data ?? []) as { product_id: string; channel_id: string }[]) {
      const list = map.get(row.product_id) ?? [];
      list.push(row.channel_id);
      map.set(row.product_id, list);
    }
    return map;
  }

  /** Sincroniza product_channels: borra las filas actuales e inserta las nuevas. */
  private async syncChannels(productId: string, channelIds: string[]): Promise<void> {
    const { error: deleteError } = await supabase
      .from('product_channels')
      .delete()
      .eq('product_id', productId);
    if (deleteError) throw deleteError;

    if (channelIds.length === 0) return;
    const rows = channelIds.map((channel_id) => ({ product_id: productId, channel_id }));
    const { error: insertError } = await supabase.from('product_channels').insert(rows);
    if (insertError) throw insertError;
  }
}
