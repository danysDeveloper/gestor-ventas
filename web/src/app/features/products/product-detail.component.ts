import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArrowLeft } from '@primeicons/angular/arrow-left';
import { Image } from '@primeicons/angular/image';
import { Pencil } from '@primeicons/angular/pencil';
import type { Channel } from '../../core/models/channel.model';
import type { Supplier } from '../../core/models/supplier.model';
import { commissionLabel, type Product, type ProductFormResult } from '../../core/models/product.model';
import { isUniqueViolation } from '../../core/db-errors';
import { ModalService } from '../../shared/ui/modal';
import { ToastService } from '../../shared/ui/toast';
import { ProductService } from './product.service';
import { SupplierService } from '../suppliers/supplier.service';
import { ChannelsService } from '../catalog/channels.service';
import { ProductFormDialogComponent } from './product-form-dialog.component';

const STATUS_LABELS: Record<Product['status'], string> = {
  draft: 'Borrador',
  published: 'Publicado',
  paused: 'Pausado',
};

interface GalleryImage {
  path: string;
  url: string | null;
}

@Component({
  selector: 'app-product-detail',
  imports: [NgClass, RouterLink, ArrowLeft, Image, Pencil],
  templateUrl: './product-detail.component.html',
  styleUrl: './product-detail.component.scss',
})
export class ProductDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly productService = inject(ProductService);
  private readonly supplierService = inject(SupplierService);
  private readonly channelsService = inject(ChannelsService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly product = signal<Product | null>(null);
  readonly gallery = signal<GalleryImage[]>([]);
  readonly supplier = signal<Supplier | null>(null);
  readonly channels = signal<Channel[]>([]);

  /**
   * Las signed URLs caducan a la hora; al volver a la pestaña se renueva
   * la galería para no mostrar imágenes rotas en sesiones largas.
   */
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    const p = this.product();
    if (document.visibilityState !== 'visible' || this.loading() || !p) return;
    void this.loadGallery(p);
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('Producto no encontrado.');
      this.loading.set(false);
      return;
    }
    void this.load(id);
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const product = await this.productService.get(id);
      if (!product) {
        this.errorMessage.set('Producto no encontrado.');
        return;
      }
      this.product.set(product);
      await Promise.all([this.loadGallery(product), this.loadRelations(product)]);
    } catch {
      this.errorMessage.set('No se pudo cargar el producto.');
    } finally {
      this.loading.set(false);
    }
  }

  private async loadGallery(product: Product): Promise<void> {
    try {
      this.gallery.set(await this.productService.imageEntries(product));
    } catch {
      this.gallery.set(product.images.map((path) => ({ path, url: null })));
    }
  }

  private async loadRelations(product: Product): Promise<void> {
    try {
      const [suppliers, channels] = await Promise.all([
        this.supplierService.list(),
        this.channelsService.list(),
      ]);
      this.supplier.set(suppliers.find((s) => s.id === product.supplierId) ?? null);
      this.channels.set(channels.filter((c) => product.channelIds.includes(c.id)));
    } catch {
      // Las relaciones son opcionales; se muestran como no disponibles.
    }
  }

  channelNames(): string {
    const names = this.channels().map((c) => c.name);
    return names.length ? names.join(', ') : '—';
  }

  statusLabel(status: Product['status']): string {
    return STATUS_LABELS[status];
  }

  money(value?: number): string {
    return value === undefined ? '—' : `$${value.toFixed(2)}`;
  }

  commissionText(product: Product): string {
    return commissionLabel(product);
  }

  openEdit(): void {
    const product = this.product();
    if (!product) return;
    const ref = this.modal.open<{ product: Product }, ProductFormResult>(
      ProductFormDialogComponent,
      {
        data: { product },
        header: 'Editar producto',
        width: '640px',
      },
    );
    ref.onClose.subscribe(async (result) => {
      if (!result) return;
      try {
        const saved = await this.productService.update(product.id, result.input);
        if (result.removedImagePaths.length > 0) {
          await this.productService.removeImages(saved.id, result.removedImagePaths);
        }
        if (result.newFiles.length > 0) {
          await this.productService.uploadImages(saved.id, result.newFiles);
        }
        this.toast.add({
          severity: 'success',
          summary: 'Producto actualizado',
          life: 3000,
        });
        await this.load(saved.id);
      } catch (e) {
        const msg = isUniqueViolation(e)
          ? 'El SKU ya existe. Usa uno diferente.'
          : 'No se pudo guardar el producto';
        this.toast.add({ severity: 'error', summary: msg, life: 5000 });
      }
    });
  }
}
