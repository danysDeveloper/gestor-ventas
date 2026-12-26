import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Image } from '@primeicons/angular/image';
import { Plus } from '@primeicons/angular/plus';
import { Times } from '@primeicons/angular/times';
import type { Supplier } from '../../core/models/supplier.model';
import type { Channel } from '../../core/models/channel.model';
import {
  MAX_PRODUCT_IMAGES,
  PRODUCT_STATUSES,
  validateCommission,
  validateImageFiles,
  type CommissionType,
  type Product,
  type ProductFormResult,
  type ProductInput,
} from '../../core/models/product.model';
import { MODAL_DATA, ModalRef } from '../../shared/ui/modal';
import { SupplierService } from '../suppliers/supplier.service';
import { ChannelsService } from '../catalog/channels.service';
import { ProductService } from './product.service';

interface SelectedImage {
  file: File;
  url: string;
}

interface ExistingImage {
  path: string;
  url: string | null;
}

/**
 * Diálogo de alta/edición de producto. Se abre con `ModalService`:
 * - `data: { product: Product | null }` → null = crear, Product = editar.
 * - Devuelve `ProductFormResult` (input + archivos nuevos + paths eliminados)
 *   al confirmar, o `undefined` al cancelar. El padre ejecuta el guardado.
 */
@Component({
  selector: 'app-product-form-dialog',
  imports: [ReactiveFormsModule, Image, Plus, Times],
  template: `
    <form [formGroup]="form" id="product-form" class="product-form">
      <div class="row">
        <div class="field third-width">
          <label class="field-label" for="product-sku">SKU</label>
          <input
            class="input"
            id="product-sku"
            formControlName="sku"
            readonly
            [placeholder]="isEdit ? '' : 'Automático'"
            [attr.aria-describedby]="isEdit ? null : 'product-sku-hint'"
          />
          @if (!isEdit) {
            <small class="field-hint" id="product-sku-hint">
              Se genera automáticamente al crear el producto
            </small>
          }
        </div>

        <div class="field two-thirds-width">
          <label class="field-label" for="product-name">Nombre</label>
          <input class="input" id="product-name" formControlName="name" autocomplete="off" />
          @if (form.controls.name.hasError('required')) {
            <small class="field-error">El nombre es obligatorio</small>
          }
        </div>
      </div>

      <div class="field full-width">
        <label class="field-label" for="product-description">Descripción</label>
        <textarea
          class="input"
          id="product-description"
          formControlName="description"
          rows="2"
        ></textarea>
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="product-price">Precio público</label>
          <input
            class="input"
            id="product-price"
            formControlName="price"
            type="number"
            min="0"
            step="0.01"
          />
          @if (form.controls.price.hasError('required')) {
            <small class="field-error">El precio es obligatorio</small>
          }
          @if (form.controls.price.hasError('min')) {
            <small class="field-error">El precio no puede ser negativo</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="product-supplier">Proveedor</label>
          <select class="input" id="product-supplier" formControlName="supplierId">
            @for (opt of supplierOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
        </div>
      </div>

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="product-supplier-cost">Costo del proveedor</label>
          <input
            class="input"
            id="product-supplier-cost"
            formControlName="supplierCost"
            type="number"
            min="0"
            step="0.01"
          />
          @if (form.controls.supplierCost.hasError('min')) {
            <small class="field-error">El costo no puede ser negativo</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="product-stock">Stock</label>
          <input
            class="input"
            id="product-stock"
            formControlName="stock"
            type="number"
            min="0"
            step="1"
          />
          @if (form.controls.stock.hasError('min')) {
            <small class="field-error">El stock no puede ser negativo</small>
          }
        </div>
      </div>

      <div class="row commission-row">
        <div class="commission-type">
          <span class="field-label" id="product-commission-type-label">Comisión</span>
          <div class="segmented" role="radiogroup" aria-labelledby="product-commission-type-label">
            @for (opt of commissionTypeOptions; track opt.value) {
              <label>
                <input type="radio" formControlName="commissionType" [value]="opt.value" />
                {{ opt.label }}
              </label>
            }
          </div>
        </div>

        <div class="field half-width">
          <label class="field-label" for="product-commission-value">Valor de comisión</label>
          <input
            class="input"
            id="product-commission-value"
            formControlName="commissionValue"
            type="number"
            min="0"
            step="0.01"
          />
          @if (form.controls.commissionValue.hasError('required')) {
            <small class="field-error">La comisión es obligatoria</small>
          }
          @if (form.controls.commissionValue.hasError('min')) {
            <small class="field-error">La comisión no puede ser negativa</small>
          }
          @if (commissionError(); as err) {
            <small class="field-error">{{ err }}</small>
          }
        </div>
      </div>

      <div class="field full-width">
        <label class="field-label" for="product-status">Estado</label>
        <select class="input" id="product-status" formControlName="status">
          @for (opt of statusOptions; track opt.value) {
            <option [value]="opt.value">{{ opt.label }}</option>
          }
        </select>
      </div>

      <div class="channels-section">
        <span class="section-label">Canales de venta</span>
        @if (channels().length === 0) {
          <p class="muted">No hay canales. Créalos en la sección Canales.</p>
        } @else {
          <div class="channels-grid">
            @for (c of channels(); track c.id) {
              <label class="checkbox-field" [for]="'product-channel-' + c.id">
                <input
                  type="checkbox"
                  [id]="'product-channel-' + c.id"
                  [checked]="selectedChannelIds().has(c.id)"
                  (change)="toggleChannel(c.id, $any($event.target).checked)"
                />
                <span>{{ c.name }}</span>
              </label>
            }
          </div>
        }
      </div>

      <div class="images-section">
        <span class="section-label">Imágenes (máx. {{ maxImages }})</span>
        <div class="thumb-row">
          @for (img of existingImages(); track img.path) {
            <div class="thumb-box">
              @if (img.url) {
                <img [src]="img.url" alt="Imagen del producto" />
              } @else {
                <svg data-p-icon="image" class="thumb-placeholder" aria-hidden="true"></svg>
              }
              <button
                type="button"
                class="btn btn-icon btn-sm thumb-remove"
                (click)="removeExisting(img.path)"
                aria-label="Quitar imagen"
                title="Quitar imagen"
              >
                <svg data-p-icon="times" aria-hidden="true"></svg>
              </button>
            </div>
          }
          @for (sel of selectedFiles(); track sel.url) {
            <div class="thumb-box">
              <img [src]="sel.url" alt="Nueva imagen" />
              <button
                type="button"
                class="btn btn-icon btn-sm thumb-remove"
                (click)="removeSelected(sel.url)"
                aria-label="Quitar imagen nueva"
                title="Quitar imagen nueva"
              >
                <svg data-p-icon="times" aria-hidden="true"></svg>
              </button>
            </div>
          }
          @if (canAddMore()) {
            <button type="button" class="btn btn-outline btn-sm" (click)="fileInput.click()">
              <svg data-p-icon="plus" aria-hidden="true"></svg>
              <span>Agregar</span>
            </button>
          }
        </div>
        @if (imageError(); as err) {
          <p class="image-error" role="alert">{{ err }}</p>
        }
        <input
          #fileInput
          type="file"
          accept="image/*"
          multiple
          hidden
          (change)="onFilesSelected($event)"
        />
      </div>
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="product-form"
        [disabled]="form.invalid"
        (click)="submit()"
      >
        {{ isEdit ? 'Guardar' : 'Crear' }}
      </button>
    </div>
  `,
  styles: `
    .product-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(480px, 100%);
      /* Deja hueco para header + acciones + paddings del diálogo (max-height 88vh)
         para que el scrollbar del diálogo no aparezca y el del form quede a 2px
         de su borde derecho. */
      max-height: min(70vh, calc(88vh - 170px));
      overflow-y: auto;
      padding-top: var(--space-xs);
      /* Carril del scrollbar a 2px del borde derecho del diálogo: el form se
         extiende 22px sobre el padding del body y recupera el margen del
         contenido con padding-right (24px contando el carril de 4px). */
      margin-right: calc(2px - var(--space-lg));
      padding-right: calc(var(--space-lg) - 6px);
      /* Scrollbar estándar (Firefox): fina y en color primario */
      scrollbar-width: thin;
      scrollbar-color: var(--color-primary) transparent;
    }

    /* Chromium/WebKit: 4px exactos. Las propiedades estándar se resetean porque,
       si no son auto, el navegador ignora ::-webkit-scrollbar (thin mide ~10px). */
    @supports selector(::-webkit-scrollbar) {
      .product-form {
        scrollbar-width: auto;
        scrollbar-color: auto;
      }
      .product-form::-webkit-scrollbar {
        width: 4px;
        height: 4px;
      }
      .product-form::-webkit-scrollbar-track {
        background: transparent;
      }
      .product-form::-webkit-scrollbar-thumb {
        background: var(--color-primary);
        border-radius: 2px;
      }
      .product-form::-webkit-scrollbar-button {
        display: none;
      }
    }
    .third-width { flex: 1; min-width: 0; }
    .two-thirds-width { flex: 2; min-width: 0; }
    #product-sku[readonly] {
      background: var(--color-paper-2);
      color: var(--color-ink-2);
    }
    .field-hint {
      color: var(--color-muted);
      font-size: var(--text-xs);
      line-height: 1.4;
    }
    .commission-row { align-items: flex-start; }
    .commission-type {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-width: 0;
    }
    .section-label {
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--color-muted);
      margin-bottom: var(--space-xs);
      display: block;
    }
    .channels-section,
    .images-section {
      margin: var(--space-sm) 0;
    }
    .channels-grid {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-md);
    }
    .thumb-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-sm);
      align-items: center;
    }
    .thumb-box {
      position: relative;
      width: 72px;
      height: 72px;
      border-radius: var(--radius-input);
      overflow: hidden;
      border: 1px solid var(--color-rule);
      background: var(--color-paper-2);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .thumb-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .thumb-placeholder {
      color: var(--color-muted);
      width: 24px;
      height: 24px;
    }
    .thumb-remove {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--color-board);
      color: var(--color-board-type);
    }
    .thumb-remove:not(:disabled):hover {
      background: var(--color-ink-2);
      color: var(--color-board-type);
    }
    .image-error {
      color: var(--color-error);
      font-size: var(--text-xs);
      margin: var(--space-xs) 0 0;
    }
  `,
})
export class ProductFormDialogComponent implements OnInit, OnDestroy {
  protected readonly dialogRef = inject<ModalRef<ProductFormResult>>(ModalRef);
  private readonly data = inject<{ product: Product | null } | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);
  private readonly supplierService = inject(SupplierService);
  private readonly channelsService = inject(ChannelsService);
  private readonly productService = inject(ProductService);

  protected readonly isEdit = !!this.data?.product;
  protected readonly maxImages = MAX_PRODUCT_IMAGES;
  protected readonly statusOptions = PRODUCT_STATUSES;
  protected readonly commissionTypeOptions: { label: string; value: CommissionType }[] = [
    { label: 'Porcentaje', value: 'percent' },
    { label: 'Monto fijo', value: 'fixed' },
  ];

  readonly form = this.fb.group({
    // Solo lectura: al crear lo genera la base de datos; al editar se muestra el existente.
    sku: [this.data?.product?.sku ?? ''],
    name: [this.data?.product?.name ?? '', Validators.required],
    description: [this.data?.product?.description ?? ''],
    price: [this.data?.product?.price ?? (null as number | null), [Validators.required, Validators.min(0)]],
    supplierId: [this.data?.product?.supplierId ?? ''],
    supplierCost: [this.data?.product?.supplierCost ?? (null as number | null), Validators.min(0)],
    commissionType: [this.data?.product?.commissionType ?? ('percent' as CommissionType)],
    commissionValue: [
      this.data?.product?.commissionValue ?? (null as number | null),
      [Validators.required, Validators.min(0)],
    ],
    stock: [this.data?.product?.stock ?? (null as number | null), Validators.min(0)],
    status: [this.data?.product?.status ?? ('draft' as Product['status'])],
  });

  readonly suppliers = signal<Supplier[]>([]);
  readonly channels = signal<Channel[]>([]);
  readonly existingImages = signal<ExistingImage[]>([]);
  readonly selectedFiles = signal<SelectedImage[]>([]);
  readonly removedPaths = signal<string[]>([]);
  readonly imageError = signal<string | null>(null);

  readonly supplierOptions = computed(() => [
    { id: '', label: 'Sin proveedor' },
    ...this.suppliers().map((s) => ({ id: s.id, label: s.name })),
  ]);

  readonly selectedChannelIds = signal<Set<string>>(
    new Set(this.data?.product?.channelIds ?? []),
  );

  readonly canAddMore = computed(
    () => this.existingImages().length + this.selectedFiles().length < MAX_PRODUCT_IMAGES,
  );

  /** Error de reglas de negocio de la comisión (ej. >100% en percent). */
  readonly commissionError = computed(() => {
    const type = (this.form.controls.commissionType.value ?? 'percent') as CommissionType;
    const raw = this.form.controls.commissionValue.value;
    const value = raw == null ? NaN : Number(raw);
    if (this.form.controls.commissionValue.invalid) return null; // ya cubierto por validators
    return validateCommission(type, value);
  });

  ngOnInit(): void {
    void this.loadMeta();
  }

  ngOnDestroy(): void {
    for (const sel of this.selectedFiles()) {
      URL.revokeObjectURL(sel.url);
    }
  }

  private async loadMeta(): Promise<void> {
    const product = this.data?.product;
    try {
      const [suppliers, channels] = await Promise.all([
        this.supplierService.list(),
        this.channelsService.list(),
      ]);
      this.suppliers.set(suppliers);
      this.channels.set(channels);
    } catch {
      // Los selects quedan vacíos; el usuario puede reintentar guardando.
    }
    if (product && product.images.length > 0) {
      try {
        this.existingImages.set(await this.productService.imageEntries(product));
      } catch {
        this.existingImages.set(product.images.map((path) => ({ path, url: null })));
      }
    }
  }

  toggleChannel(channelId: string, checked: boolean): void {
    const next = new Set(this.selectedChannelIds());
    if (checked) next.add(channelId);
    else next.delete(channelId);
    this.selectedChannelIds.set(next);
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;

    const existingCount = this.existingImages().length + this.selectedFiles().length;
    const error = validateImageFiles(files, existingCount);
    if (error) {
      this.imageError.set(error);
      return;
    }
    this.imageError.set(null);

    const additions: SelectedImage[] = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
    }));
    this.selectedFiles.update((list) => [...list, ...additions]);
  }

  removeExisting(path: string): void {
    this.existingImages.update((list) => list.filter((i) => i.path !== path));
    this.removedPaths.update((list) => [...list, path]);
  }

  removeSelected(url: string): void {
    const target = this.selectedFiles().find((s) => s.url === url);
    if (target) URL.revokeObjectURL(target.url);
    this.selectedFiles.update((list) => list.filter((s) => s.url !== url));
    this.imageError.set(null);
  }

  protected submit(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const toNumberOrNull = (x: number | string | null): number | undefined =>
      x === null || x === '' ? undefined : Number(x);

    const commissionType = (v.commissionType ?? 'percent') as CommissionType;
    const commissionValue = Number(v.commissionValue ?? 0);
    if (validateCommission(commissionType, commissionValue)) return;

    const input: ProductInput = {
      name: (v.name ?? '').trim(),
      description: v.description?.trim() || undefined,
      price: Number(v.price ?? 0),
      supplierId: v.supplierId?.trim() || undefined,
      supplierCost: toNumberOrNull(v.supplierCost),
      commissionType,
      commissionValue,
      stock: toNumberOrNull(v.stock),
      status: v.status ?? 'draft',
      channelIds: [...this.selectedChannelIds()],
    };

    const result: ProductFormResult = {
      input,
      newFiles: this.selectedFiles().map((s) => s.file),
      removedImagePaths: this.removedPaths(),
    };
    this.dialogRef.close(result);
  }
}
