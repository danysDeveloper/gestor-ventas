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
import type { Channel } from '../../core/models/channel.model';
import type { Customer } from '../../core/models/customer.model';
import type { CommissionType, Product } from '../../core/models/product.model';
import type { OrderInput, OrderItemInput } from '../../core/models/order.model';
import { calculateLineCommission, roundMoney } from '../../core/commission';
import { ModalRef } from '../../shared/ui/modal';
import { CustomerService } from '../customers/customer.service';
import { ChannelsService } from '../catalog/channels.service';
import { ProductService } from '../products/product.service';
import { ScammerAlertService } from '../scammers/scammer-alert.service';

/** Valor especial del select de cliente: nombre libre sin ficha. */
const FREE_CUSTOMER = '__free__';

/** Cantidad entera > 0 (los inputs type=number llegan como string). */
function positiveInt(control: AbstractControl): ValidationErrors | null {
  const n = Number(control.value);
  return Number.isInteger(n) && n > 0 ? null : { notPositiveInt: true };
}

/**
 * Diálogo de creación de pedido. Se abre con `ModalService` sin data.
 * Devuelve `OrderInput` al confirmar o `undefined` al cancelar.
 *
 * Cliente: select de clientes existentes o "nombre libre" (snapshot en
 * `customer_name`, `customer_id` queda null). Ítems: select de producto que
 * autocompleta snapshot (nombre, precio) y comisión del producto; precio y
 * cantidad editables, comisión por línea calculada en vivo.
 */
@Component({
  selector: 'app-order-form-dialog',
  imports: [ReactiveFormsModule, Plus, Trash],
  template: `
    <form [formGroup]="form" id="order-form" class="order-form">
      <div class="row">
        <div class="field half-width">
          <label class="field-label" for="order-customer">Cliente</label>
          <select class="input" id="order-customer" formControlName="customerId">
            @for (opt of customerOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
          @if (form.hasError('customerRequired')) {
            <small class="field-error">Selecciona un cliente o escribe un nombre</small>
          }
        </div>

        <div class="field half-width">
          <label class="field-label" for="order-channel">Canal de venta</label>
          <select class="input" id="order-channel" formControlName="channelId">
            @for (opt of channelOptions(); track opt.id) {
              <option [value]="opt.id">{{ opt.label }}</option>
            }
          </select>
        </div>
      </div>

      @if (isFreeCustomer()) {
        <div class="row">
          <div class="field half-width">
            <label class="field-label" for="order-customer-name">Nombre del cliente</label>
            <input
              class="input"
              id="order-customer-name"
              formControlName="customerName"
              autocomplete="off"
            />
            @if (form.controls.customerName.hasError('required')) {
              <small class="field-error">El nombre es obligatorio</small>
            }
          </div>

          <div class="field half-width">
            <label class="field-label" for="order-customer-phone">Teléfono (opcional)</label>
            <input
              class="input"
              id="order-customer-phone"
              formControlName="customerPhone"
              type="tel"
              autocomplete="off"
            />
          </div>
        </div>
      }

      <div class="field full-width">
        <label class="field-label" for="order-notes">Notas</label>
        <textarea class="input" id="order-notes" formControlName="notes" rows="2"></textarea>
      </div>

      <div class="items-section">
        <span class="section-label">Ítems del pedido</span>
        @if (items.length === 0) {
          <p class="muted">Agrega al menos un producto.</p>
        }
        @for (item of items.controls; track $index) {
          <div class="item-row" [formGroup]="item">
            <div class="field item-product">
              <label class="field-label" for="order-item-product-{{ $index }}">Producto</label>
              <select
                class="input"
                id="order-item-product-{{ $index }}"
                formControlName="productId"
                (change)="onProductSelect(item, $any($event.target).value)"
              >
                <option value="" disabled [selected]="!item.controls['productId'].value">
                  Elegir producto…
                </option>
                @for (opt of productOptions(); track opt.id) {
                  <option [value]="opt.id">{{ opt.label }}</option>
                }
              </select>
              @if (item.controls['productId'].hasError('required')) {
                <small class="field-error">Obligatorio</small>
              }
            </div>

            <div class="field item-qty">
              <label class="field-label" for="order-item-qty-{{ $index }}">Cant.</label>
              <input
                class="input"
                id="order-item-qty-{{ $index }}"
                formControlName="quantity"
                type="number"
                min="1"
                step="1"
              />
              @if (item.controls['quantity'].invalid) {
                <small class="field-error">≥ 1</small>
              }
            </div>

            <div class="field item-price">
              <label class="field-label" for="order-item-price-{{ $index }}">Precio unit.</label>
              <input
                class="input"
                id="order-item-price-{{ $index }}"
                formControlName="unitPrice"
                type="number"
                min="0"
                step="0.01"
              />
              @if (item.controls['unitPrice'].invalid) {
                <small class="field-error">≥ 0</small>
              }
            </div>

            <div class="item-totals">
              <span class="item-commission" title="Comisión de esta línea">
                Comisión: {{ money(lineCommission(item)) }}
              </span>
              <span class="item-line-total">
                Línea: {{ money(lineTotal(item)) }}
              </span>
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
          <div><span>Subtotal</span><strong>{{ money(subtotal()) }}</strong></div>
          <div><span>Comisión total</span><strong>{{ money(commissionTotal()) }}</strong></div>
          <div class="grand"><span>Total</span><strong>{{ money(total()) }}</strong></div>
        </div>
      </div>
    </form>

    <div class="dialog-actions">
      <button type="button" class="btn btn-text" (click)="dialogRef.close()">Cancelar</button>
      <button
        type="submit"
        class="btn btn-primary"
        form="order-form"
        [disabled]="form.invalid || submitting()"
        (click)="submit()"
      >
        Crear pedido
      </button>
    </div>
  `,
  styles: `
    .order-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: min(560px, 100%);
      max-width: 720px;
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
    /* Grid + subgrid: labels, controles y errores comparten filas entre columnas,
       así los inputs no se desplazan cuando aparece un error de validación. */
    .item-row {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 1fr) minmax(0, 1fr) 1.4fr auto;
      grid-template-rows: auto auto auto;
      column-gap: var(--space-xs);
      row-gap: var(--space-2xs);
      align-items: start;
    }
    .item-row > .field {
      display: grid;
      grid-row: 1 / span 3;
      /* Fallback sin subgrid: cada campo conserva sus propias filas. */
      grid-template-rows: auto auto auto;
      grid-template-rows: subgrid;
    }
    .item-product { grid-column: 1; }
    .item-qty { grid-column: 2; }
    .item-price { grid-column: 3; }
    .item-totals {
      grid-column: 4;
      grid-row: 2;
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
    .item-line-total { font-weight: 500; color: var(--color-ink); }
    .item-remove {
      grid-column: 5;
      grid-row: 2;
      align-self: center;
    }
    .order-totals {
      margin-top: var(--space-md);
      margin-left: auto;
      width: 280px;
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
    .order-totals .grand {
      border-top: 1px solid var(--color-rule-2);
      padding-top: var(--space-2xs);
      font-weight: 500;
    }
  `,
})
export class OrderFormDialogComponent implements OnInit {
  protected readonly dialogRef = inject<ModalRef<OrderInput>>(ModalRef);
  private readonly fb = inject(FormBuilder);
  private readonly productService = inject(ProductService);
  private readonly customerService = inject(CustomerService);
  private readonly channelsService = inject(ChannelsService);
  private readonly scammerAlert = inject(ScammerAlertService);

  protected readonly freeCustomer = FREE_CUSTOMER;

  readonly products = signal<Product[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly channels = signal<Channel[]>([]);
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

  readonly productOptions = computed(() =>
    this.products().map((p) => ({ id: p.id, label: `${p.name} — ${this.money(p.price)}` })),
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
      const [products, customers, channels] = await Promise.all([
        this.productService.list(),
        this.customerService.list(),
        this.channelsService.list(),
      ]);
      this.products.set(products);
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
    this.items.push(this.newItemGroup());
  }

  protected removeItem(index: number): void {
    this.items.removeAt(index);
  }

  private newItemGroup(): FormGroup {
    return this.fb.group({
      productId: ['', Validators.required],
      productName: [''],
      unitPrice: [null as number | string | null, [Validators.required, Validators.min(0)]],
      quantity: [1, [Validators.required, Validators.min(1), positiveInt]],
      commissionType: ['percent' as CommissionType],
      commissionValue: [0, Validators.min(0)],
    });
  }

  /** Al elegir producto se autocompletan los snapshots y la comisión. */
  protected onProductSelect(item: FormGroup, productId: string): void {
    const product = this.products().find((p) => p.id === productId);
    if (!product) return;
    item.patchValue({
      productName: product.name,
      unitPrice: product.price,
      commissionType: product.commissionType,
      commissionValue: product.commissionValue,
    });
  }

  private itemNumbers(item: AbstractControl): {
    unitPrice: number;
    quantity: number;
    commissionType: CommissionType;
    commissionValue: number;
  } {
    const v = item.getRawValue() as {
      unitPrice: number | string | null;
      quantity: number | string | null;
      commissionType: CommissionType;
      commissionValue: number | string | null;
    };
    return {
      unitPrice: Number(v.unitPrice ?? 0),
      quantity: Number(v.quantity ?? 0),
      commissionType: v.commissionType ?? 'percent',
      commissionValue: Number(v.commissionValue ?? 0),
    };
  }

  protected lineCommission(item: AbstractControl): number {
    const n = this.itemNumbers(item);
    if (!n.quantity || !n.unitPrice) return 0;
    return calculateLineCommission(n, n.unitPrice, n.quantity);
  }

  protected lineTotal(item: AbstractControl): number {
    const n = this.itemNumbers(item);
    return roundMoney(n.unitPrice * n.quantity);
  }

  protected subtotal(): number {
    return roundMoney(
      this.items.controls.reduce((sum, i) => sum + this.lineTotal(i), 0),
    );
  }

  protected commissionTotal(): number {
    return roundMoney(
      this.items.controls.reduce((sum, i) => sum + this.lineCommission(i), 0),
    );
  }

  protected total(): number {
    // total = subtotal: el cliente paga el precio público.
    return this.subtotal();
  }

  protected money(value: number): string {
    return `$${value.toFixed(2)}`;
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.submitting()) return;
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

      const items: OrderItemInput[] = this.items.controls.map((g) => {
        const iv = g.getRawValue();
        return {
          productId: iv.productId || undefined,
          productName: iv.productName,
          unitPrice: Number(iv.unitPrice),
          quantity: Number(iv.quantity),
          commissionType: (iv.commissionType ?? 'percent') as CommissionType,
          commissionValue: Number(iv.commissionValue ?? 0),
        };
      });

      const input: OrderInput = {
        customerId: isFree ? undefined : customerId,
        customerName: isFree
          ? (v.customerName ?? '').trim()
          : (selectedCustomer?.name ?? ''),
        customerPhone: isFree ? freePhone || undefined : undefined,
        channelId: v.channelId || undefined,
        notes: v.notes?.trim() || undefined,
        items,
      };
      this.dialogRef.close(input);
    } finally {
      this.submitting.set(false);
    }
  }
}
