import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Eye } from '@primeicons/angular/eye';
import { Image } from '@primeicons/angular/image';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import { Trash } from '@primeicons/angular/trash';
import type { Supplier } from '../../core/models/supplier.model';
import { commissionLabel, type Product, type ProductFormResult } from '../../core/models/product.model';
import { isUniqueViolation } from '../../core/db-errors';
import { ModalService } from '../../shared/ui/modal';
import { ToastService } from '../../shared/ui/toast';
import { ProductService } from './product.service';
import { SupplierService } from '../suppliers/supplier.service';
import { ProductFormDialogComponent } from './product-form-dialog.component';

const STATUS_LABELS: Record<Product['status'], string> = {
  draft: 'Borrador',
  published: 'Publicado',
  paused: 'Pausado',
};

@Component({
  selector: 'app-products',
  imports: [NgClass, RouterLink, Eye, Image, Pencil, Plus, Search, Trash],
  templateUrl: './products.component.html',
  styleUrl: './products.component.scss',
})
export class ProductsComponent implements OnInit {
  private readonly productService = inject(ProductService);
  private readonly supplierService = inject(SupplierService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly search = signal('');
  private readonly products = signal<Product[]>([]);
  private readonly suppliers = signal<Supplier[]>([]);
  /** productId → URL firmada de la primera imagen (thumbnail). */
  readonly thumbnails = signal<Record<string, string>>({});

  readonly displayedColumns = ['thumb', 'sku', 'name', 'price', 'commission', 'status', 'supplier', 'actions'];

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const all = this.products();
    if (!q) return all;
    return all.filter((p) =>
      [p.sku, p.name, p.description, this.supplierName(p.supplierId)]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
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

  statusLabel(status: Product['status']): string {
    return STATUS_LABELS[status];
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
      try {
        const saved = product
          ? await this.productService.update(product.id, result.input)
          : await this.productService.create(result.input);
        await this.applyImageChanges(saved.id, result);
        this.toast.add({
          severity: 'success',
          summary: product ? 'Producto actualizado' : 'Producto creado',
          life: 3000,
        });
        await this.load();
      } catch (e) {
        const msg = isUniqueViolation(e)
          ? 'El SKU ya existe. Usa uno diferente.'
          : 'No se pudo guardar el producto';
        this.toast.add({ severity: 'error', summary: msg, life: 5000 });
      }
    });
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
    if (!confirm(`¿Eliminar el producto "${product.name}"?`)) return;
    try {
      await this.productService.remove(product.id);
      this.toast.add({
        severity: 'success',
        summary: 'Producto eliminado',
        life: 3000,
      });
      await this.load();
    } catch {
      this.toast.add({
        severity: 'error',
        summary: 'No se pudo eliminar el producto',
        life: 4000,
      });
    }
  }
}
