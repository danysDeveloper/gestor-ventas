import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Copy } from '@primeicons/angular/copy';
import { Download } from '@primeicons/angular/download';
import { Eye } from '@primeicons/angular/eye';
import { Image } from '@primeicons/angular/image';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import { Trash } from '@primeicons/angular/trash';
import type { Supplier } from '../../core/models/supplier.model';
import {
  PRODUCT_STATUSES,
  commissionLabel,
  type Product,
  type ProductFormResult,
  type ProductStatus,
} from '../../core/models/product.model';
import { publicationImageFileName } from '../../core/product-publication';
import { isUniqueViolation } from '../../core/db-errors';
import { downloadBlob } from '../../shared/ui/download';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
import { findMatchingEncargos, type FollowUp } from '../../core/follow-up';
import { FollowUpService } from '../follow-ups/follow-up.service';
import { showEncargoAlert } from '../follow-ups/encargo-alert';
import { ProductService } from './product.service';
import { SupplierService } from '../suppliers/supplier.service';
import { ProductFormDialogComponent } from './product-form-dialog.component';
import { ProductPublicationDialogComponent } from './product-publication-dialog.component';

const isProductStatus = (value: string): value is ProductStatus =>
  PRODUCT_STATUSES.some((status) => status.value === value);

type StatusFilter = 'all' | ProductStatus;

/** Normaliza texto de búsqueda: minúsculas y sin acentos. */
const normalizeSearch = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

@Component({
  selector: 'app-products',
  imports: [NgClass, RouterLink, Copy, Download, Eye, Image, Pencil, Plus, Search, Trash],
  templateUrl: './products.component.html',
  styleUrl: './products.component.scss',
})
export class ProductsComponent implements OnInit {
  private readonly productService = inject(ProductService);
  private readonly supplierService = inject(SupplierService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);
  private readonly router = inject(Router);
  private readonly followUpService = inject(FollowUpService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly search = signal('');
  private readonly products = signal<Product[]>([]);
  private readonly suppliers = signal<Supplier[]>([]);
  /** productId → URL firmada de la primera imagen (thumbnail). */
  readonly thumbnails = signal<Record<string, string>>({});
  /** Producto cuyas imágenes se están descargando (null si no hay descarga activa). */
  readonly downloadingId = signal<string | null>(null);
  /** Producto cuyo estado se está guardando (null si no hay actualización activa). */
  readonly savingStatusId = signal<string | null>(null);
  readonly statusOptions = PRODUCT_STATUSES;
  readonly statusFilterOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'Todos los estados' },
    ...PRODUCT_STATUSES,
  ];
  readonly statusFilter = signal<StatusFilter>('all');

  readonly displayedColumns = ['thumb', 'sku', 'name', 'price', 'commission', 'status', 'supplier', 'actions'];

  readonly filtered = computed(() => {
    const status = this.statusFilter();
    const sorted = [...this.products()]
      .filter((p) => status === 'all' || p.status === status)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const q = normalizeSearch(this.search().trim());
    if (!q) return sorted;
    return sorted.filter((p) =>
      [p.sku, p.name, p.description, this.supplierName(p.supplierId)]
        .filter(Boolean)
        .some((v) => normalizeSearch(v!).includes(q)),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  /**
   * Las signed URLs caducan a la hora; al volver a la pestaña se renuevan
   * los thumbnails para no mostrar imágenes rotas en sesiones largas.
   */
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState !== 'visible' || this.loading()) return;
    void this.loadThumbnails(this.products());
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const [products, suppliers] = await Promise.all([
        this.productService.list(),
        this.supplierService.list(),
      ]);
      this.products.set(products);
      this.suppliers.set(suppliers);
      await this.loadThumbnails(products);
    } catch {
      this.errorMessage.set('No se pudieron cargar los productos.');
    } finally {
      this.loading.set(false);
    }
  }

  private async loadThumbnails(products: Product[]): Promise<void> {
    const withImage = products.filter((p) => p.images.length > 0);
    if (withImage.length === 0) {
      this.thumbnails.set({});
      return;
    }
    // Si falla la firma de URLs, los thumbnails quedan vacíos (placeholder).
    let entries: { path: string; url: string | null }[];
    try {
      entries = await this.productService.imageEntriesForPaths(
        withImage.map((p) => p.images[0]),
      );
    } catch {
      this.thumbnails.set({});
      return;
    }
    const urlByPath = new Map(entries.map((e) => [e.path, e.url]));
    const map: Record<string, string> = {};
    for (const p of withImage) {
      const url = urlByPath.get(p.images[0]);
      if (url) map[p.id] = url;
    }
    this.thumbnails.set(map);
  }

  supplierName(supplierId?: string): string | undefined {
    return this.suppliers().find((s) => s.id === supplierId)?.name;
  }

  commissionText(product: Product): string {
    return commissionLabel(product);
  }

  priceText(product: Product): string {
    return `$${product.price.toFixed(2)}`;
  }

  openCreate(): void {
    this.openDialog(null);
  }

  openEdit(product: Product): void {
    this.openDialog(product);
  }

  openPublication(product: Product): void {
    this.modal.open<{ product: Product }>(ProductPublicationDialogComponent, {
      data: { product },
      header: 'Anuncio para Revolico',
      width: '560px',
    });
  }

  /** Guarda el estado elegido y actualiza la fila sin recargar toda la tabla. */
  async changeStatus(product: Product, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const next = select.value;
    if (next === product.status) return;
    if (this.savingStatusId() !== null || !isProductStatus(next)) {
      select.value = product.status;
      return;
    }

    this.savingStatusId.set(product.id);
    try {
      await this.productService.updateStatus(product.id, next);
      this.products.update((list) =>
        list.map((item) => (item.id === product.id ? { ...item, status: next } : item)),
      );
      showToast('success', 'Estado actualizado', 3000);
    } catch {
      select.value = product.status;
      showToast('error', 'No se pudo actualizar el estado', 4000);
    } finally {
      this.savingStatusId.set(null);
    }
  }

  /** Descarga cada imagen del producto como archivo individual (`SKU-1.jpg`…). */
  async downloadImages(product: Product): Promise<void> {
    if (product.images.length === 0) {
      showToast('error', 'El producto no tiene imágenes', 3000);
      return;
    }
    if (this.downloadingId()) return;

    this.downloadingId.set(product.id);
    let downloaded = 0;
    let failed = 0;
    try {
      for (const [index, path] of product.images.entries()) {
        try {
          const blob = await this.productService.imageBlob(path);
          downloadBlob(blob, publicationImageFileName(product.sku, path, index));
          downloaded++;
        } catch {
          failed++;
        }
      }
    } finally {
      this.downloadingId.set(null);
    }

    if (failed === 0) {
      const msg = downloaded === 1 ? 'Imagen descargada' : `${downloaded} imágenes descargadas`;
      showToast('success', msg, 3000);
    } else if (downloaded > 0) {
      showToast('error', `Se descargaron ${downloaded} de ${product.images.length} imágenes`, 4000);
    } else {
      showToast('error', 'No se pudieron descargar las imágenes', 4000);
    }
  }

  private openDialog(product: Product | null): void {
    const ref = this.modal.open<{ product: Product | null }, ProductFormResult>(
      ProductFormDialogComponent,
      {
        data: { product },
        header: product ? 'Editar producto' : 'Nuevo producto',
        width: '640px',
      },
    );
    ref.onClose.subscribe(async (result) => {
      if (!result) return;
      let createdName: string | null = null;
      await this.globalLoading.run(async () => {
        try {
          const saved = product
            ? await this.productService.update(product.id, result.input)
            : await this.productService.create(result.input);
          await this.applyImageChanges(saved.id, result);
          showToast('success', product ? 'Producto actualizado' : 'Producto creado', 3000);
          await this.load();
          if (!product) createdName = saved.name;
        } catch (e) {
          const msg = isUniqueViolation(e)
            ? 'El SKU ya existe. Usa uno diferente.'
            : 'No se pudo guardar el producto';
          showToast('error', msg, 5000);
        }
      });
      if (createdName) await this.notifyEncargos(createdName);
    });
  }

  /**
   * Tras crear un producto, avisa si algún encargo activo busca ese producto
   * y, si el usuario lo pide, abre Seguimiento filtrado por esos encargos.
   */
  private async notifyEncargos(productName: string): Promise<void> {
    let matches: FollowUp[];
    try {
      matches = findMatchingEncargos(await this.followUpService.list(), productName);
    } catch {
      return;
    }
    if (matches.length === 0) return;
    const go = await showEncargoAlert(matches, productName);
    if (go) {
      void this.router.navigate(['/follow-ups'], {
        queryParams: { ids: matches.map((m) => m.id).join(',') },
      });
    }
  }

  /** Aplica remoción y subida de imágenes sobre el producto ya guardado. */
  private async applyImageChanges(productId: string, result: ProductFormResult): Promise<void> {
    if (result.removedImagePaths.length > 0) {
      await this.productService.removeImages(productId, result.removedImagePaths);
    }
    if (result.newFiles.length > 0) {
      await this.productService.uploadImages(productId, result.newFiles);
    }
  }

  async deactivate(product: Product): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Eliminar producto',
      text: `¿Eliminar el producto "${product.name}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.productService.remove(product.id);
      showToast('success', 'Producto eliminado', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudo eliminar el producto', 4000);
    }
  }
}
