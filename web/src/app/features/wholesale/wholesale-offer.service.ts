import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import { isImageFile, validateImageFiles } from '../../core/models/product.model';
import { validateOfferInput } from '../../core/wholesale';
import {
  mapCommissionTier,
  mapPriceTier,
  mapWholesaleOffer,
  toCommissionTierRows,
  toPriceTierRows,
  toWholesaleOfferRow,
  type CommissionTier,
  type PriceTier,
  type WholesaleOffer,
  type WholesaleOfferInput,
  type WholesaleOfferRow,
  type WholesalePriceTierRow,
} from '../../core/models/wholesale.model';

const STORAGE_BUCKET = 'product-images';
/** URLs firmadas válidas por 1 hora. */
const SIGNED_URL_TTL_SECONDS = 3600;

/** Extensión de archivo a partir del MIME type o el nombre. */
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

type OfferRowWithSupplier = WholesaleOfferRow & {
  supplier?: { name: string | null } | { name: string | null }[] | null;
};

/** Agrega los escalones de las tablas hijas por oferta. */
async function loadTiersForOffers(
  offerIds: string[],
): Promise<{
  priceTiers: Map<string, PriceTier[]>;
  commissionTiers: Map<string, CommissionTier[]>;
}> {
  const result = { priceTiers: new Map<string, PriceTier[]>(), commissionTiers: new Map<string, CommissionTier[]>() };
  if (offerIds.length === 0) return result;

  const { data: priceData, error: priceError } = await supabase
    .from('wholesale_price_tiers')
    .select('*')
    .in('offer_id', offerIds);
  if (priceError) throw priceError;
  for (const row of (priceData ?? []) as WholesalePriceTierRow[]) {
    const tier = mapPriceTier(row);
    const list = result.priceTiers.get(tier.offerId) ?? [];
    list.push(tier);
    result.priceTiers.set(tier.offerId, list);
  }

  const { data: commissionData, error: commissionError } = await supabase
    .from('wholesale_commission_tiers')
    .select('*')
    .in('offer_id', offerIds);
  if (commissionError) throw commissionError;
  for (const row of (commissionData ?? []) as never[]) {
    // El tipo de fila distingue por block_size/amount.
    const tier = mapCommissionTier(row as never);
    const list = result.commissionTiers.get(tier.offerId) ?? [];
    list.push(tier);
    result.commissionTiers.set(tier.offerId, list);
  }

  return result;
}

/**
 * Servicio de ofertas mayoristas: CRUD con validación (S1), gestión de
 * escalones en tablas hijas, estados (activar/pausar) y borrado
 * lógico, y subida/eliminación de imágenes en el bucket privado
 * `product-images` con prefijo `wholesale/{offerId}/`.
 */
@Injectable({ providedIn: 'root' })
export class WholesaleOfferService {
  private readonly table = () => supabase.from('wholesale_offers');

  /** Lista ofertas (deleted_at IS NULL) con sus escalones y proveedor. Orden name asc. */
  async list(): Promise<WholesaleOffer[]> {
    const { data, error } = await this.table()
      .select('*, supplier:suppliers(name)')
      .is('deleted_at', null)
      .order('name', { ascending: true });
    if (error) throw error;
    const rows = (data ?? []) as OfferRowWithSupplier[];
    if (rows.length === 0) return [];
    const tiers = await loadTiersForOffers(rows.map((r) => r.id));
    return rows.map((row) => {
      const offer = mapWholesaleOffer(row);
      offer.priceTiers = tiers.priceTiers.get(row.id) ?? [];
      offer.commissionTiers = tiers.commissionTiers.get(row.id) ?? [];
      return offer;
    });
  }

  /** Obtiene una oferta por id (excluye eliminadas) con sus escalones. */
  async get(id: string): Promise<WholesaleOffer | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as OfferRowWithSupplier;
    const tiers = await loadTiersForOffers([id]);
    const offer = mapWholesaleOffer(row);
    offer.priceTiers = tiers.priceTiers.get(id) ?? [];
    offer.commissionTiers = tiers.commissionTiers.get(id) ?? [];
    return offer;
  }

  /**
   * Crea una oferta validada (`validateOfferInput`) y sus escalones.
   * Si fallan los escalones, borra la oferta recién creada (best-effort)
   * y relanza.
   */
  async create(input: WholesaleOfferInput): Promise<WholesaleOffer> {
    const errors = validateOfferInput(input);
    if (errors.length > 0) throw new Error(errors.join('. '));

    const { data: orderRow, error } = await this.table()
      .insert(toWholesaleOfferRow(input))
      .select('*')
      .single();
    if (error) throw error;
    if (!orderRow) throw new Error('No se pudo crear la oferta');
    const offer = mapWholesaleOffer(orderRow as OfferRowWithSupplier);
    const offerId = offer.id;

    const priceTierRows = toPriceTierRows(offerId, input.priceTiers ?? []);
    const commissionTierRows = toCommissionTierRows(offerId, input.commissionTiers ?? []);
    try {
      if (priceTierRows.length > 0) {
        const { error: tierError } = await supabase.from('wholesale_price_tiers').insert(priceTierRows);
        if (tierError) throw tierError;
      }
      if (commissionTierRows.length > 0) {
        const { error: tierError } = await supabase.from('wholesale_commission_tiers').insert(commissionTierRows);
        if (tierError) throw tierError;
      }
    } catch (err) {
      await this.deleteOfferBestEffort(offerId);
      throw err;
    }

    offer.priceTiers = (input.priceTiers ?? []).map((t) => ({
      id: `pt-${t.minQuantity}`,
      offerId,
      minQuantity: t.minQuantity,
      maxQuantity: t.maxQuantity,
      priceUsd: t.priceUsd,
      priceCup: t.priceCup,
    }));
    offer.commissionTiers = (input.commissionTiers ?? []).map((t) => ({
      id: `ct-${t.minQuantity}`,
      offerId,
      minQuantity: t.minQuantity,
      maxQuantity: t.maxQuantity,
      blockSize: t.blockSize,
      amount: t.amount,
    }));
    return offer;
  }

  /**
   * Actualiza una oferta. Rechaza cambiar el tipo (`kind` es inmutable).
   * Reemplaza los escalones de precio y de comisión (delete + insert).
   */
  async update(id: string, input: WholesaleOfferInput): Promise<WholesaleOffer> {
    const current = await this.get(id);
    if (!current) throw new Error('Oferta no encontrada');
    if (current.kind !== input.kind) {
      throw new Error('No se puede cambiar el tipo de una oferta');
    }

    const { data: row, error } = await this.table()
      .update({ ...toWholesaleOfferRow(input), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;

    await supabase.from('wholesale_price_tiers').delete().eq('offer_id', id);
    const priceTierRows = toPriceTierRows(id, input.priceTiers ?? []);
    if (priceTierRows.length > 0) {
      const { error: tierError } = await supabase.from('wholesale_price_tiers').insert(priceTierRows);
      if (tierError) throw tierError;
    }
    await supabase.from('wholesale_commission_tiers').delete().eq('offer_id', id);
    const commissionTierRows = toCommissionTierRows(id, input.commissionTiers ?? []);
    if (commissionTierRows.length > 0) {
      const { error: tierError } = await supabase.from('wholesale_commission_tiers').insert(commissionTierRows);
      if (tierError) throw tierError;
    }

    const offer = mapWholesaleOffer(row as OfferRowWithSupplier);
    offer.priceTiers = (input.priceTiers ?? []).map((t) => ({
      id: `pt-${t.minQuantity}`,
      offerId: id,
      minQuantity: t.minQuantity,
      maxQuantity: t.maxQuantity,
      priceUsd: t.priceUsd,
      priceCup: t.priceCup,
    }));
    offer.commissionTiers = (input.commissionTiers ?? []).map((t) => ({
      id: `ct-${t.minQuantity}`,
      offerId: id,
      minQuantity: t.minQuantity,
      maxQuantity: t.maxQuantity,
      blockSize: t.blockSize,
      amount: t.amount,
    }));
    return offer;
  }

  /** Cambia el estado de una oferta (activo/pausado). */
  async setStatus(id: string, status: WholesaleOffer['status']): Promise<void> {
    const { error } = await this.table()
      .update({ status })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;
  }

  /** Borrado lógico. */
  async remove(id: string): Promise<void> {
    const { error } = await this.table()
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;
  }

  /**
   * Sube imágenes al bucket privado bajo `wholesale/{offerId}/{uuid}.{ext}`
   * y añade sus paths a `wholesale_offers.images`.
   * Valida tipo de imagen y capacidad (máx. MAX_OFFER_IMAGES en total) antes
   * de subir; si la subida falla a mitad, elimina los ya subidos
   * (best-effort).
   */
  async uploadImages(offerId: string, files: File[]): Promise<string[]> {
    for (const file of files) {
      if (!isImageFile(file)) {
        throw new Error(`"${file.name}" no es un archivo de imagen`);
      }
    }
    const existing = await this.currentImages(offerId);
    const invalid = validateImageFiles(files, existing.length);
    if (invalid) throw new Error(invalid);

    const newPaths: string[] = [];
    try {
      for (const file of files) {
        const path = `wholesale/${offerId}/${crypto.randomUUID()}.${fileExtension(file)}`;
        const { error } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        newPaths.push(path);
      }
      const fresh = await this.currentImages(offerId);
      const merged = [...fresh, ...newPaths];
      const { error: updateError } = await this.table()
        .update({ images: merged })
        .eq('id', offerId);
      if (updateError) throw updateError;
    } catch (err) {
      await this.cleanupUploads(newPaths);
      throw err;
    }
    return newPaths;
  }

  /**
   * Quita los paths de `images` (los elimina del bucket; el borrado en
   * storage es best-effort).
   */
  async removeImages(offerId: string, paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    const current = await this.currentImages(offerId);
    const remaining = current.filter((p) => !paths.includes(p));
    const { error } = await this.table()
      .update({ images: remaining })
      .eq('id', offerId);
    if (error) throw error;
    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove(paths);
    if (storageError) {
      console.warn('No se pudieron eliminar objetos de storage:', storageError);
    }
  }

  /**
   * Pares path → URL firmada (o null si falló), conservando el orden.
   */
  async imageEntries(
    offer: Pick<WholesaleOffer, 'images'>,
  ): Promise<{ path: string; url: string | null }[]> {
    if (offer.images.length === 0) return [];
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrls(offer.images, SIGNED_URL_TTL_SECONDS);
    if (error) throw error;
    return offer.images.map((path, i) => ({
      path,
      url: data?.[i]?.signedUrl ?? null,
    }));
  }

  /** URLs firmadas para una lista de paths del bucket (sin nulos). */
  async imageUrlsForPaths(paths: string[]): Promise<string[]> {
    const entries = await this.imageEntries({ images: paths });
    return entries.map((e) => e.url).filter((u): u is string => !!u);
  }

  /** paths actuales en wholesale_offers.images. */
  private async currentImages(offerId: string): Promise<string[]> {
    const { data, error } = await this.table()
      .select('images')
      .eq('id', offerId)
      .single();
    if (error) throw error;
    return ((data as { images: string[] | null } | null)?.images ?? []) as string[];
  }

  /** Borra (best-effort) una oferta recién creada tras fallar los escalones. */
  private async deleteOfferBestEffort(id: string): Promise<void> {
    try {
      await this.table()
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id);
    } catch {
      // Best-effort: si falla, queda la oferta huérfana que se revisa manualmente.
    }
  }

  /** Borra del bucket los archivos recién subidos (best-effort, nunca lanza). */
  private async cleanupUploads(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    } catch {
      // Best-effort.
    }
  }
}
