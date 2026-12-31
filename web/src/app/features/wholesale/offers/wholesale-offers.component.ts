import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { Ban } from '@primeicons/angular/ban';
import { Check } from '@primeicons/angular/check';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Trash } from '@primeicons/angular/trash';
import type { Currency } from '../../../core/money';
import type { Supplier } from '../../../core/models/supplier.model';
import {
  WHOLESALE_OFFER_KIND_LABELS,
  WHOLESALE_OFFER_STATUS_LABELS,
  type WholesaleOffer,
  type WholesaleOfferFormResult,
  type WholesaleOfferKind,
  type WholesaleOfferStatus,
} from '../../../core/models/wholesale.model';
import { LoadingService } from '../../../shared/ui/loading';
import { ModalService } from '../../../shared/ui/modal';
import { confirmAction, showToast } from '../../../shared/ui/swal';
import { SupplierService } from '../../suppliers/supplier.service';
import { WholesaleOfferService } from '../wholesale-offer.service';
import {
  WholesaleOfferFormDialogComponent,
  type WholesaleOfferFormDialogData,
} from './wholesale-offer-form-dialog.component';

type KindFilter = 'all' | WholesaleOfferKind;
type StatusFilter = 'all' | WholesaleOfferStatus;

@Component({
  selector: 'app-wholesale-offers',
  imports: [NgClass, Ban, Check, Pencil, Plus, Trash],
  templateUrl: './wholesale-offers.component.html',
  styleUrl: './wholesale-offers.component.scss',
})
export class WholesaleOffersComponent implements OnInit {
  private readonly offerService = inject(WholesaleOfferService);
  private readonly supplierService = inject(SupplierService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly kindFilter = signal<KindFilter>('all');
  readonly statusFilter = signal<StatusFilter>('all');

  private readonly offers = signal<WholesaleOffer[]>([]);
  private readonly suppliers = signal<Supplier[]>([]);

  readonly kindOptions: { value: KindFilter; label: string }[] = [
    { value: 'all', label: 'Todos los tipos' },
    { value: 'normal', label: 'Normal' },
    { value: 'import', label: 'Importación' },
  ];

  readonly statusOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'Todos los estados' },
    { value: 'active', label: 'Activa' },
    { value: 'paused', label: 'Pausada' },
  ];

  readonly displayedColumns = ['supplier', 'name', 'type', 'price', 'status', 'actions'];

  readonly filtered = computed(() => {
    const kind = this.kindFilter();
    const status = this.statusFilter();
    return this.offers().filter(
      (o) =>
        (kind === 'all' || o.kind === kind) && (status === 'all' || o.status === status),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const [offers, suppliers] = await Promise.all([
        this.offerService.list(),
        this.supplierService.list(),
      ]);
      this.offers.set(offers);
      this.suppliers.set(suppliers);
    } catch {
      this.errorMessage.set('No se pudieron cargar las ofertas.');
    } finally {
      this.loading.set(false);
    }
  }

  supplierName(offer: WholesaleOffer): string | undefined {
    return offer.supplierName ?? this.suppliers().find((s) => s.id === offer.supplierId)?.name;
  }

  kindLabel(kind: WholesaleOfferKind): string {
    return WHOLESALE_OFFER_KIND_LABELS[kind];
  }

  statusLabel(status: WholesaleOfferStatus): string {
    return WHOLESALE_OFFER_STATUS_LABELS[status];
  }

  /** Monto con su moneda: «0.85 USD» (2 decimales) o «10 000 CUP» (sin ceros de más). */
  private amountText(value: number, currency: Currency): string {
    if (currency === 'USD') return `${value.toFixed(2)} USD`;
    const text = value
      .toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
      .replace(/,/g, ' ');
    return `${text} CUP`;
  }

  /** Cantidad con separador de miles: «1 000». */
  private quantityText(value: number): string {
    return value.toLocaleString('en-US').replace(/,/g, ' ');
  }

  /** Descripción del rango: «De 50 a 100» o «De 101 en adelante». */
  private rangeText(tier: { minQuantity: number; maxQuantity?: number }): string {
    const min = this.quantityText(tier.minQuantity);
    return tier.maxQuantity === undefined
      ? `De ${min} en adelante`
      : `De ${min} a ${this.quantityText(tier.maxQuantity)}`;
  }

  /**
   * Comisión por bloques del escalón de precio que empieza en `minQuantity`.
   * La comisión por compra mínima va en la misma línea del precio.
   */
  private blockCommissionText(offer: WholesaleOffer, minQuantity: number): string | undefined {
    if (offer.commissionType !== 'fixed_min_purchase') return undefined;
    const tier = offer.commissionTiers.find((t) => t.minQuantity === minQuantity);
    if (!tier) return undefined;
    return this.amountText(tier.amount, offer.commissionCurrency ?? 'USD');
  }

  /**
   * Una línea por escalón de precio, con el formato
   * «0.85 USD / 10 000 CUP - De 50 a 100». Si la comisión es por compra
   * mínima, su monto se suma a la línea del escalón correspondiente.
   */
  priceLines(offer: WholesaleOffer): string[] {
    if (offer.kind === 'import') {
      const prices: string[] = [];
      if (offer.containerPriceUsd !== undefined) {
        prices.push(this.amountText(offer.containerPriceUsd, 'USD'));
      }
      if (offer.containerPriceCup !== undefined) {
        prices.push(this.amountText(offer.containerPriceCup, 'CUP'));
      }
      return [prices.length > 0 ? `${prices.join(' / ')} - Contenedor` : '—'];
    }
    const lines = offer.priceTiers.map((tier) => {
      const prices: string[] = [];
      if (tier.priceUsd !== undefined) prices.push(this.amountText(tier.priceUsd, 'USD'));
      if (tier.priceCup !== undefined) prices.push(this.amountText(tier.priceCup, 'CUP'));
      const blockCommission = this.blockCommissionText(offer, tier.minQuantity);
      if (blockCommission) prices.push(blockCommission);
      return `${prices.length > 0 ? prices.join(' / ') : '—'} - ${this.rangeText(tier)}`;
    });
    return lines.length > 0 ? lines : ['—'];
  }

  /**
   * Comisión en una línea compacta: «Comisión 10%», «Comisión 5.00 USD por artículo».
   * Los bloques de compra mínima no van aquí: se muestran junto a su precio.
   */
  commissionText(offer: WholesaleOffer): string {
    const currency = offer.commissionCurrency ?? 'USD';
    switch (offer.commissionType) {
      case 'percent':
        return `Comisión ${offer.commissionPercent ?? 0}%`;
      case 'per_unit': {
        const basis = offer.commissionUnitBasis === 'package' ? 'empaque' : 'artículo';
        return `Comisión ${this.amountText(offer.commissionFixedAmount ?? 0, currency)} por ${basis}`;
      }
      case 'fixed_per_container':
        return `Comisión ${this.amountText(offer.commissionFixedAmount ?? 0, currency)} por contenedor`;
      case 'fixed_min_purchase':
        return '';
      default:
        return '';
    }
  }

  openCreate(): void {
    this.openDialog(null, []);
  }

  async openEdit(offer: WholesaleOffer): Promise<void> {
    let imageEntries: { path: string; url: string | null }[] = [];
    try {
      imageEntries = await this.offerService.imageEntries(offer);
    } catch {
      imageEntries = offer.images.map((path) => ({ path, url: null }));
    }
    this.openDialog(offer, imageEntries);
  }

  private openDialog(
    offer: WholesaleOffer | null,
    imageEntries: { path: string; url: string | null }[],
  ): void {
    const ref = this.modal.open<WholesaleOfferFormDialogData, WholesaleOfferFormResult>(
      WholesaleOfferFormDialogComponent,
      {
        data: { offer, imageEntries },
        header: offer ? 'Editar oferta' : 'Nueva oferta',
        width: '720px',
      },
    );
    ref.onClose.subscribe(async (result) => {
      if (!result) return;
      await this.applyResult(offer, result);
    });
  }

  private async applyResult(
    offer: WholesaleOffer | null,
    result: WholesaleOfferFormResult,
  ): Promise<void> {
    let id: string | null = offer ? offer.id : null;
    await this.globalLoading.run(async () => {
      try {
        if (offer) {
          await this.offerService.update(offer.id, result.input);
        } else {
          const created = await this.offerService.create(result.input);
          id = created.id;
        }
        if (result.newFiles.length > 0 && id) {
          await this.offerService.uploadImages(id, result.newFiles);
        }
        if (result.removedImagePaths.length > 0 && id) {
          await this.offerService.removeImages(id, result.removedImagePaths);
        }
        showToast('success', offer ? 'Oferta actualizada' : 'Oferta creada', 3000);
        await this.load();
      } catch {
        showToast('error', 'No se pudo guardar la oferta', 4000);
        await this.load();
      }
    });
  }

  async toggleStatus(offer: WholesaleOffer): Promise<void> {
    const next: WholesaleOfferStatus = offer.status === 'active' ? 'paused' : 'active';
    try {
      await this.offerService.setStatus(offer.id, next);
      showToast('success', next === 'paused' ? 'Oferta pausada' : 'Oferta activada', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudo actualizar la oferta', 4000);
    }
  }

  async remove(offer: WholesaleOffer): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Eliminar oferta',
      text: `¿Eliminar la oferta "${offer.name}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.offerService.remove(offer.id);
      showToast('success', 'Oferta eliminada', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudo eliminar la oferta', 4000);
    }
  }
}
