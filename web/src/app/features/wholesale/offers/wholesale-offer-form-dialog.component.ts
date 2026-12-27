import { Component, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Image } from '@primeicons/angular/image';
import { Plus } from '@primeicons/angular/plus';
import { Times } from '@primeicons/angular/times';
import type { Supplier } from '../../../core/models/supplier.model';
import {
  MAX_OFFER_IMAGES,
  type PriceTier,
  type WholesaleOffer,
  type WholesaleOfferFormResult,
  type WholesaleOfferInput,
} from '../../../core/models/wholesale.model';
import { SupplierService } from '../../suppliers/supplier.service';
import { validateImageFiles } from '../../../core/models/product.model';
import { validateOfferInput } from '../../../core/wholesale';
import { MODAL_DATA, ModalRef } from '../../../shared/ui/modal';

/** Datos que el padre pasa al diálogo: oferta (null = crear) e imágenes existentes. */
export interface WholesaleOfferFormDialogData {
  offer: WholesaleOffer | null;
  imageEntries: { path: string; url: string | null }[];
}

interface ExistingImage {
  path: string;
  url: string | null;
}

interface SelectedImage {
  file: File;
  url: string;
}

/** Valor de una fila de escalón de precio editable. */
interface PriceTierRowValue {
  minQuantity: number;
  maxQuantity: number | null;
  priceUsd: number | null;
  priceCup: number | null;
}

/** Valor de una fila de escalón de comisión `fixed_min_purchase` editable. */
interface CommissionTierRowValue {
  minQuantity: number;
  maxQuantity: number | null;
  blockSize: number;
  amount: number;
}

@Component({
  selector: 'app-wholesale-offer-form-dialog',
  imports: [ReactiveFormsModule, Image, Plus, Times],
  templateUrl: './wholesale-offer-form-dialog.component.html',
  styleUrl: './wholesale-offer-form-dialog.component.scss',
})
export class WholesaleOfferFormDialogComponent {
  protected readonly dialogRef = inject<ModalRef<WholesaleOfferFormResult>>(ModalRef);
  private readonly data = inject<WholesaleOfferFormDialogData | null>(MODAL_DATA);
  private readonly fb = inject(FormBuilder);
  private readonly supplierService = inject(SupplierService);

  protected readonly isEdit = !!this.data?.offer;
  protected readonly maxImages = MAX_OFFER_IMAGES;
  protected readonly formError = signal<string | null>(null);
  protected readonly imageError = signal<string | null>(null);

  constructor() {
    // El tipo es inmutable en edición: se deshabilita el control (no el
    // atributo `disabled`, incompatible con formControlName).
    if (this.data?.offer) {
      this.form.controls.kind.disable();
    }

    // Al elegir comisión por compra mínima se ofrece una fila vacía para no
    // dejar la sección sin campos visibles. Su mínimo se copia del primer
    // escalón de precio, que es la compra mínima de la oferta.
    this.form.controls.commissionType.valueChanges.subscribe((type) => {
      if (type === 'fixed_min_purchase' && this.commissionTiers.length === 0) {
        this.addCommissionTier();
        this.syncFirstCommissionMin();
      }
    });
    this.priceTiers.valueChanges.subscribe(() => this.syncFirstCommissionMin());

    // Un aviso viejo se borra en cuanto el usuario corrige el formulario.
    this.form.valueChanges.subscribe(() => this.formError.set(null));
    this.priceTiers.valueChanges.subscribe(() => this.formError.set(null));
    this.commissionTiers.valueChanges.subscribe(() => this.formError.set(null));
  }

  /** Copia la compra mínima del primer escalón de precio al primero de comisión. */
  private syncFirstCommissionMin(): void {
    const priceMin = Number(this.priceTiers.at(0)?.get('minQuantity')?.value);
    const commissionMin = this.commissionTiers.at(0)?.get('minQuantity');
    if (!commissionMin || !Number.isInteger(priceMin) || priceMin < 1) return;
    commissionMin.setValue(priceMin, { emitEvent: false });
  }

  readonly form = this.fb.group({
    supplierId: [this.data?.offer?.supplierId ?? '', Validators.required],
    name: [this.data?.offer?.name ?? '', Validators.required],
    description: [this.data?.offer?.description ?? ''],
    kind: [this.data?.offer?.kind ?? 'normal'],
    status: [this.data?.offer?.status ?? 'active'],
    packageUnit: [this.data?.offer?.packageUnit ?? ''],
    unitsPerPackage: [this.data?.offer?.unitsPerPackage ?? null],
    baseUnit: [this.data?.offer?.baseUnit ?? ''],
    containerPriceUsd: [this.data?.offer?.containerPriceUsd ?? null],
    containerPriceCup: [this.data?.offer?.containerPriceCup ?? null],
    commissionType: [this.data?.offer?.commissionType ?? 'percent'],
    commissionPercent: [this.data?.offer?.commissionPercent ?? null],
    commissionUnitBasis: [this.data?.offer?.commissionUnitBasis ?? 'article'],
    commissionFixedAmount: [this.data?.offer?.commissionFixedAmount ?? null],
    commissionCurrency: [this.data?.offer?.commissionCurrency ?? 'USD'],
  });

  // Escalones de precio y de comisión (solo para ofertas normales).
  readonly priceTiers: FormArray<FormGroup> = this.fb.nonNullable.array(
    (this.data?.offer?.priceTiers ?? []).map((t) => this.priceTierRowFrom(t)),
  );
  readonly commissionTiers: FormArray<FormGroup> = this.fb.nonNullable.array(
    (this.data?.offer?.commissionTiers ?? []).map((t) => this.commissionTierRowFrom(t)),
  );

  readonly suppliers = signal<Supplier[]>([]);
  readonly existingImages = signal<ExistingImage[]>(this.data?.imageEntries ?? []);
  readonly selectedFiles = signal<SelectedImage[]>([]);
  readonly removedPaths = signal<string[]>([]);

  /** Opciones de proveedor; el proveedor actual de la oferta se añade si falta. */
  readonly supplierOptions = computed<{ id: string; label: string }[]>(() => {
    const list = this.suppliers().map((s) => ({ id: s.id, label: s.name }));
    const offer = this.data?.offer;
    if (offer && !list.some((o) => o.id === offer.supplierId)) {
      return [...list, { id: offer.supplierId, label: offer.supplierName ?? offer.supplierId }];
    }
    return list;
  });

  ngOnInit(): void {
    this.syncLastTierMax();
    void this.loadSuppliers();
  }

  /**
   * El último escalón de cada lista no lleva «Hasta»: su máximo se vacía y se
   * bloquea, para que el usuario no pueda crear un error que la validación
   * rechaza.
   */
  private syncLastTierMax(): void {
    for (const array of [this.priceTiers, this.commissionTiers]) {
      array.controls.forEach((row, index) => {
        const max = row.get('maxQuantity');
        if (!max) return;
        if (index === array.length - 1) {
          if (max.value !== null) max.setValue(null, { emitEvent: false });
          max.disable({ emitEvent: false });
        } else {
          max.enable({ emitEvent: false });
        }
      });
    }
  }

  private async loadSuppliers(): Promise<void> {
    try {
      this.suppliers.set(await this.supplierService.list());
    } catch {
      // Los selects quedan vacíos; el guardado valida el proveedor.
    }
  }

  // ── Escalones ──────────────────────────────────────────────────

  addPriceTier(): void {
    this.priceTiers.push(this.newPriceTierRow());
    this.syncLastTierMax();
  }

  removePriceTier(index: number): void {
    this.priceTiers.removeAt(index);
    this.syncLastTierMax();
  }

  addCommissionTier(): void {
    this.commissionTiers.push(this.newCommissionTierRow());
    this.syncLastTierMax();
  }

  removeCommissionTier(index: number): void {
    this.commissionTiers.removeAt(index);
    this.syncLastTierMax();
  }

  /** Control de una fila de escalón (para `[formControl]` en la plantilla). */
  tierControl(row: AbstractControl, name: string): FormControl {
    return row.get(name) as FormControl;
  }

  private newPriceTierRow(): FormGroup {
    return this.fb.group({
      minQuantity: [1],
      maxQuantity: [null as number | null],
      priceUsd: [null as number | null],
      priceCup: [null as number | null],
    });
  }

  private newCommissionTierRow(): FormGroup {
    return this.fb.group({
      minQuantity: [1],
      maxQuantity: [null as number | null],
      blockSize: [1],
      amount: [0],
    });
  }

  private priceTierRowFrom(t: PriceTier): FormGroup {
    const row = this.newPriceTierRow();
    row.patchValue({
      minQuantity: t.minQuantity,
      maxQuantity: t.maxQuantity ?? null,
      priceUsd: t.priceUsd ?? null,
      priceCup: t.priceCup ?? null,
    });
    return row;
  }

  private commissionTierRowFrom(t: {
    minQuantity: number;
    maxQuantity?: number;
    blockSize: number;
    amount: number;
  }): FormGroup {
    const row = this.newCommissionTierRow();
    row.patchValue({
      minQuantity: t.minQuantity,
      maxQuantity: t.maxQuantity ?? null,
      blockSize: t.blockSize,
      amount: t.amount,
    });
    return row;
  }

  // ── Imágenes ───────────────────────────────────────────────────

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;

    // Las imágenes eliminadas ya no cuentan para el máximo.
    const existingCount = this.existingImages().length;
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
  }

  // ── Submit ─────────────────────────────────────────────────────

  protected submit(): void {
    const input = this.buildInput();
    const errors = validateOfferInput(input);
    if (errors.length > 0) {
      this.formError.set(errors.join('. '));
      return;
    }
    const result: WholesaleOfferFormResult = {
      input,
      newFiles: this.selectedFiles().map((s) => s.file),
      removedImagePaths: this.removedPaths(),
    };
    this.dialogRef.close(result);
  }

  private buildInput(): WholesaleOfferInput {
    const v = this.form.getRawValue();
    // Normalizaciones defensivas: el grupo no tipado devuelve null posibles.
    const commissionCurrency = v.commissionCurrency === 'CUP' ? 'CUP' : 'USD';
    const input: WholesaleOfferInput = {
      supplierId: (v.supplierId ?? '').trim(),
      kind: v.kind === 'import' ? 'import' : 'normal',
      name: (v.name ?? '').trim(),
      description: v.description?.trim() || undefined,
      status: v.status === 'paused' ? 'paused' : 'active',
      // Se sobrescribe abajo según el tipo real del formulario.
      commissionType: 'percent',
    };

    if (input.kind === 'normal') {
      input.packageUnit = v.packageUnit?.trim() || undefined;
      input.baseUnit = v.baseUnit?.trim() || undefined;
      input.unitsPerPackage = this.numOrNull(v.unitsPerPackage);
      input.priceTiers = (this.priceTiers.getRawValue() as PriceTierRowValue[]).map((r) => ({
        minQuantity: r.minQuantity,
        maxQuantity: r.maxQuantity ?? undefined,
        priceUsd: r.priceUsd ?? undefined,
        priceCup: r.priceCup ?? undefined,
      }));
      switch (v.commissionType) {
        case 'per_unit':
          input.commissionType = 'per_unit';
          input.commissionUnitBasis = v.commissionUnitBasis === 'package' ? 'package' : 'article';
          input.commissionFixedAmount = this.numOrNull(v.commissionFixedAmount);
          input.commissionCurrency = commissionCurrency;
          break;
        case 'fixed_min_purchase':
          input.commissionType = 'fixed_min_purchase';
          input.commissionTiers = (
            this.commissionTiers.getRawValue() as CommissionTierRowValue[]
          ).map((r) => ({
            minQuantity: r.minQuantity,
            maxQuantity: r.maxQuantity ?? undefined,
            blockSize: r.blockSize,
            amount: r.amount,
          }));
          input.commissionCurrency = commissionCurrency;
          break;
        default:
          input.commissionType = 'percent';
          input.commissionPercent = this.numOrNull(v.commissionPercent);
          break;
      }
    } else {
      // Importación: comisión fija por contenedor.
      input.containerPriceUsd = this.numOrNull(v.containerPriceUsd);
      input.containerPriceCup = this.numOrNull(v.containerPriceCup);
      input.commissionType = 'fixed_per_container';
      input.commissionFixedAmount = this.numOrNull(v.commissionFixedAmount);
      input.commissionCurrency = commissionCurrency;
    }
    return input;
  }

  private numOrNull(x: number | null | undefined): number | undefined {
    return x === null || x === undefined ? undefined : x;
  }
}
