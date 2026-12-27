import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Plus } from '@primeicons/angular/plus';
import { Trash } from '@primeicons/angular/trash';
import type { Channel } from '../../../core/models/channel.model';
import type { Customer } from '../../../core/models/customer.model';
import type {
  WholesaleOffer,
  WholesaleOrderInput,
  WholesaleOrderItemInput,
} from '../../../core/models/wholesale.model';
import { CURRENCIES, formatMoney, type Currency } from '../../../core/money';
import { roundMoney } from '../../../core/commission';
import { computeWholesaleLine, type WholesaleLineCalc } from '../../../core/wholesale';
import { ModalRef } from '../../../shared/ui/modal';
import { ChannelsService } from '../../catalog/channels.service';
import { CustomerService } from '../../customers/customer.service';
import { ScammerAlertService } from '../../scammers/scammer-alert.service';
import { WholesaleOfferService } from '../wholesale-offer.service';

/** Valor especial del select de cliente: nombre libre sin ficha. */
const FREE_CUSTOMER = '__free__';

/** Resultado del cálculo de una línea del formulario. */
export type WholesaleLineResult = { calc: WholesaleLineCalc } | { error: string };

/** Cantidad entera > 0 (los inputs type=number llegan como string). */
function positiveInt(control: AbstractControl): ValidationErrors | null {
  const n = Number(control.value);
  return Number.isInteger(n) && n > 0 ? null : { notPositiveInt: true };
}

/**
 * Diálogo de creación de venta mayorista normal. Se abre con `ModalService`
 * sin data y devuelve `WholesaleOrderInput` al confirmar o `undefined` al
 * cancelar.
 *
 * Cliente: select de clientes existentes o "nombre libre" (snapshot en
 * `customerName`; `customerId` queda undefined). El teléfono solo se muestra
 * y persiste para nombre libre. Ítems: oferta normal activa + cantidad en
 * empaques; la línea (precio por escalón, subtotal y comisión) se calcula en
 * vivo con `computeWholesaleLine`; los errores por ítem impiden cerrar.
 */
@Component({
  selector: 'app-wholesale-order-form-dialog',
  imports: [ReactiveFormsModule, Plus, Trash],
  template: `
    <form [formGroup]="form" id="wholesale-order-form" class="order-form">
      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="wholesale-order-customer">Cliente</label>
          <select class="input" id="wholesale-order-customer" formControlName="customerId">
            @for (opt of customerOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
          @if (form.hasError('customerRequired')) {
            <small class="field-error">Selecciona un cliente o escribe un nombre</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="wholesale-order-channel">Canal de venta</label>
          <select class="input" id="wholesale-order-channel" formControlName="channelId">
            @for (opt of channelOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
        </div>
      </div>

      @if (isFreeCustomer()) {
        <div class="row">
          <div class="field half-width">
            <label class="field-label" for="wholesale-order-customer-name">Nombre del cliente</label>
            <input
              class="input"
              id="wholesale-order-customer-name"
              formControlName="customerName"
              autocomplete="off"
            />
            @if (form.controls.customerName.hasError('required')) {
              <small class="field-error">El nombre es obligatorio</small>
            }
          </div>

          <div class="field half-width">
            <label class="field-label" for="wholesale-order-customer-phone">Teléfono (opcional)</label>
            <input
              class="input"
              id="wholesale-order-customer-phone"
              formControlName="customerPhone"
              type="tel"
              autocomplete="off"
            />
          </div>
        </div>
      }

      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="wholesale-order-currency">Moneda de la venta</label>
          <select class="input" id="wholesale-order-currency" formControlName="currency">
            @for (c of currencies; track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </div>

        <div class="field half-width">
          <label class="field-label" for="wholesale-order-notes">Notas</label>
          <input class="input" id="wholesale-order-notes" formControlName="notes" />
        </div>
      </div>

      <div class="items-section">
        <span class="section-label">Ítems de la venta (cantidad en empaques)</span>
        @if (items.length === 0) {
          <p class="muted">Agrega al menos una oferta.</p>
        }
        @for (item of items.controls; track $index) {
          <div class="item-row" [formGroup]="item">
            <div class="field item-offer">
              <label class="field-label" [attr.for]="'wholesale-item-offer-' + $index">Oferta</label>
              <select
                class="input"
                [id]="'wholesale-item-offer-' + $index"
                formControlName="offerId"
              >
                <option value="" disabled [selected]="!item.controls['offerId'].value">
                  Elegir oferta…
                </option>
                @for (opt of offerOptions(); track opt.id) {
                  <option [value]="opt.id">{{ opt.label }}</option>
                }
              </select>
              @if (item.controls['offerId'].hasError('required')) {
                <small class="field-error">Obligatorio</small>
              }
            </div>

            <div class="field item-qty">
              <label class="field-label" [attr.for]="'wholesale-item-qty-' + $index">
                Cant. (empaques)
              </label>
              <input
                class="input"
                [id]="'wholesale-item-qty-' + $index"
                formControlName="quantityPackages"
                type="number"
                min="1"
                step="1"
              />
              @if (item.controls['quantityPackages'].invalid) {
                <small class="field-error">≥ 1</small>
              }
            </div>

            <div class="item-totals">
              @if (itemCalc(item); as calc) {
                <span class="item-commission" title="Comisión de esta línea">
                  Comisión: {{ money(calc.commissionAmount, calc.commissionCurrency) }}
                </span>
                <span class="item-line-total">
                  Línea: {{ money(calc.subtotal, currency()) }} · {{ calc.unitsTotal }} u.
                </span>
              } @else if (itemError(item); as err) {
                <small class="field-error item-error">{{ err }}</small>
              }
            </div>

            <button
              type="button"
              class="btn btn-danger-text btn-icon btn-sm item-remove"
              (click)="removeItem($index)"
              title="Quitar ítem"
              aria-label="Quitar ítem"
            >
              <svg data-p-icon="trash" aria-hidden="true"></svg>
            </button>
          </div>
        }

        <button type="button" class="btn btn-outline btn-sm" (click)="addItem()">
          <svg data-p-icon="plus" aria-hidden="true"></svg>
          <span>Agregar ítem</span>
        </button>

        <div class="order-totals">
          <div><span>Subtotal</span><strong>{{ money(subtotal(), currency()) }}</strong></div>
          <div><span>Total</span><strong>{{ money(total(), currency()) }}</strong></div>
          @for (c of commissionTotals(); track c.currency) {
            <div>
              <span>Comisión ({{ c.currency }})</span>
              <strong>{{ money(c.amount, c.currency) }}</strong>
            </div>
          }
        </div>
      </div>

      @if (formError(); as msg) {
        <p class="error-message" role="alert">{{ msg }}</p>
      }
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="wholesale-order-form"
        [disabled]="form.invalid || submitting()"
        (click)="submit()"
      >
        Crear venta
      </button>
    </div>
  `,
  styles: `
    .order-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(620px, 100%);
      max-width: 760px;
      padding-top: var(--space-xs);
    }
    .section-label {
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--color-muted);
      margin-bottom: var(--space-xs);
      display: block;
    }
    .items-section {
      margin-top: var(--space-sm);
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .item-row {
      display: grid;
      grid-template-columns: minmax(0, 2.4fr) minmax(0, 0.9fr) minmax(0, 1.6fr) auto;
      column-gap: var(--space-xs);
      row-gap: var(--space-2xs);
      align-items: start;
    }
    .item-totals {
      align-self: center;
      display: flex;
      flex-direction: column;
      justify-content: center;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      font-size: var(--text-xs);
      color: var(--color-muted);
      white-space: nowrap;
    }
    .item-line-total {
      font-weight: 500;
      color: var(--color-ink);
    }
    .item-error {
      white-space: normal;
    }
    .item-remove {
      align-self: center;
    }
    .order-totals {
      margin-top: var(--space-md);
      margin-left: auto;
      width: 320px;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      font-size: var(--text-sm);
    }
    .order-totals > div {
      display: flex;
      justify-content: space-between;
      gap: var(--space-md);
    }
  `,
})
export class WholesaleOrderFormDialogComponent implements OnInit {
  protected readonly dialogRef = inject<ModalRef<WholesaleOrderInput>>(ModalRef);
  private readonly fb = inject(FormBuilder);
  private readonly offerService = inject(WholesaleOfferService);
  private readonly customerService = inject(CustomerService);
  private readonly channelsService = inject(ChannelsService);
  private readonly scammerAlert = inject(ScammerAlertService);

  protected readonly freeCustomer = FREE_CUSTOMER;
  protected readonly currencies = CURRENCIES;

  /** Solo ofertas normales activas. */
  readonly offers = signal<WholesaleOffer[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly channels = signal<Channel[]>([]);
  readonly formError = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly customerOptions = computed(() => [
    { id: '', label: 'Seleccionar cliente…' },
    ...this.customers().map((c) => ({ id: c.id, label: c.name })),
    { id: FREE_CUSTOMER, label: 'Otro (nombre libre)' },
  ]);

  readonly channelOptions = computed(() => [
    { id: '', label: 'Sin canal' },
    ...this.channels().map((ch) => ({ id: ch.id, label: ch.name })),
  ]);

  readonly offerOptions = computed(() =>
    this.offers().map((o) => ({
      id: o.id,
      label: `${o.name} — ${o.supplierName ?? 'Sin proveedor'}`,
    })),
  );

  /** Cliente válido: id real de la lista, o "libre" con nombre escrito. */
  private readonly customerValidator = (group: AbstractControl): ValidationErrors | null => {
    const id = group.get('customerId')?.value as string;
    const name = (group.get('customerName')?.value as string) ?? '';
    if (id && id !== FREE_CUSTOMER) return null;
    if (id === FREE_CUSTOMER && name.trim()) return null;
    return { customerRequired: true };
  };

  protected readonly form = this.fb.group(
    {
      customerId: [''],
      customerName: [''],
      customerPhone: [''],
      channelId: [''],
      currency: ['USD' as Currency],
      notes: [''],
      items: this.fb.array<FormGroup>([], Validators.minLength(1)),
    },
    { validators: this.customerValidator },
  );

  protected get items(): FormArray<FormGroup> {
    return this.form.controls.items;
  }

  ngOnInit(): void {
    // "Nombre libre" exige customerName; cliente existente no lo necesita.
    this.form.controls.customerId.valueChanges.subscribe((val) => {
      const ctrl = this.form.controls.customerName;
      if (val === FREE_CUSTOMER) ctrl.setValidators(Validators.required);
      else ctrl.clearValidators();
      ctrl.updateValueAndValidity();
    });
    void this.loadMeta();
  }

  private async loadMeta(): Promise<void> {
    try {
      const [offers, customers, channels] = await Promise.all([
        this.offerService.list(),
        this.customerService.list(),
        this.channelsService.list(),
      ]);
      // Solo ofertas normales activas (las de importación van a reservas).
      this.offers.set(
        offers.filter((o) => o.kind === 'normal' && o.status === 'active' && !o.deletedAt),
      );
      this.customers.set(customers);
      this.channels.set(channels);
    } catch {
      // Selects vacíos; el usuario puede cerrar y reintentar.
    }
  }

  protected isFreeCustomer(): boolean {
    return this.form.controls.customerId.value === FREE_CUSTOMER;
  }

  protected addItem(): void {
    this.formError.set(null);
    this.items.push(this.newItemGroup());
  }

  protected removeItem(index: number): void {
    this.formError.set(null);
    this.items.removeAt(index);
  }

  private newItemGroup(): FormGroup {
    return this.fb.group({
      offerId: ['', Validators.required],
      quantityPackages: [1, [Validators.required, Validators.min(1), positiveInt]],
    });
  }

  /** Moneda de la venta seleccionada (USD por defecto). */
  currency(): Currency {
    return this.form.controls.currency.value === 'CUP' ? 'CUP' : 'USD';
  }

  /**
   * Calcula la línea del ítem con la oferta y moneda actuales.
   * Devuelve `{ calc }` o `{ error }` con el mensaje de dominio.
   */
  lineFor(item: AbstractControl): WholesaleLineResult {
    const v = item.getRawValue() as {
      offerId?: string | null;
      quantityPackages?: number | string | null;
    };
    const offer = this.offers().find((o) => o.id === v.offerId);
    if (!offer) return { error: 'Selecciona una oferta' };
    try {
      return {
        calc: computeWholesaleLine(offer, Number(v.quantityPackages), this.currency()),
      };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'No se pudo calcular la línea',
      };
    }
  }

  itemCalc(item: AbstractControl): WholesaleLineCalc | null {
    const r = this.lineFor(item);
    return 'calc' in r ? r.calc : null;
  }

  itemError(item: AbstractControl): string | null {
    const r = this.lineFor(item);
    return 'error' in r ? r.error : null;
  }

  subtotal(): number {
    return roundMoney(
      this.items.controls.reduce((sum, item) => {
        const r = this.lineFor(item);
        return 'calc' in r ? sum + r.calc.subtotal : sum;
      }, 0),
    );
  }

  /** El cliente paga el precio público; la comisión es nuestra parte. */
  total(): number {
    return this.subtotal();
  }

  /** Comisiones agrupadas por moneda (USD primero, luego CUP). */
  commissionTotals(): { currency: Currency; amount: number }[] {
    const totals = new Map<Currency, number>();
    for (const item of this.items.controls) {
      const r = this.lineFor(item);
      if ('calc' in r) {
        const c = r.calc.commissionCurrency;
        totals.set(c, (totals.get(c) ?? 0) + r.calc.commissionAmount);
      }
    }
    return CURRENCIES.filter((c) => totals.has(c)).map((c) => ({
      currency: c,
      amount: roundMoney(totals.get(c) ?? 0),
    }));
  }

  protected money(value: number, currency: Currency): string {
    return formatMoney(value, currency);
  }

  protected async submit(): Promise<void> {
    if (this.submitting()) return;
    this.formError.set(null);
    if (this.items.length === 0) {
      this.formError.set('Agrega al menos un ítem');
      return;
    }
    const results = this.items.controls.map((item) => this.lineFor(item));
    const firstError = results.find((r): r is { error: string } => 'error' in r);
    if (firstError) {
      this.formError.set(firstError.error);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    try {
      const v = this.form.getRawValue();
      const rawCustomerId = (v.customerId as string) || '';
      const isFree = rawCustomerId === FREE_CUSTOMER;
      const customerId = isFree ? undefined : rawCustomerId || undefined;
      const selectedCustomer = this.customers().find((c) => c.id === customerId);
      const freePhone = isFree ? (v.customerPhone ?? '').trim() : '';
      const phoneToCheck = isFree ? freePhone || undefined : selectedCustomer?.phone;

      const proceed = await this.scammerAlert.confirmIfReported(phoneToCheck);
      if (!proceed) return;

      const items: WholesaleOrderItemInput[] = this.items.controls.map((g) => {
        const iv = g.getRawValue() as { offerId: string; quantityPackages: number | string };
        return { offerId: iv.offerId, quantityPackages: Number(iv.quantityPackages) };
      });

      const input: WholesaleOrderInput = {
        customerId,
        customerName: isFree
          ? (v.customerName ?? '').trim()
          : (selectedCustomer?.name ?? ''),
        // Teléfono solo para nombre libre (se persiste en la venta).
        customerPhone: isFree ? freePhone || undefined : undefined,
        channelId: (v.channelId as string) || undefined,
        currency: this.currency(),
        notes: (v.notes ?? '').trim() || undefined,
        items,
      };
      this.dialogRef.close(input);
    } finally {
      this.submitting.set(false);
    }
  }
}
