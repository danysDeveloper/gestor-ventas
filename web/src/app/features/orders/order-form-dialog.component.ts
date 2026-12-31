import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Times } from '@primeicons/angular/times';
import { Trash } from '@primeicons/angular/trash';
import { Whatsapp } from '@primeicons/angular/whatsapp';
import type { Channel } from '../../core/models/channel.model';
import type { Customer } from '../../core/models/customer.model';
import type { CommissionType, Product } from '../../core/models/product.model';
import type { OrderInput, OrderItemInput } from '../../core/models/order.model';
import type { Supplier } from '../../core/models/supplier.model';
import {
  formatValeMoney,
  renderValeTemplate,
  type SupplierVale,
  type ValeFieldValues,
} from '../../core/vale';
import { calculateLineCommission, roundMoney } from '../../core/commission';
import { ModalRef } from '../../shared/ui/modal';
import { CustomerService } from '../customers/customer.service';
import { ChannelsService } from '../catalog/channels.service';
import { ProductService } from '../products/product.service';
import { ScammerAlertService } from '../scammers/scammer-alert.service';
import { SupplierService } from '../suppliers/supplier.service';

/** Valor especial del select de cliente: nombre libre sin ficha. */
const FREE_CUSTOMER = '__free__';

/** Cantidad entera > 0 (los inputs type=number llegan como string). */
function positiveInt(control: AbstractControl): ValidationErrors | null {
  const n = Number(control.value);
  return Number.isInteger(n) && n > 0 ? null : { notPositiveInt: true };
}

/** Borrador del vale guardado en el formulario del pedido (no se persiste). */
interface ValeDraft {
  supplierId: string;
  /** Índices de los vales marcados del proveedor con texto no vacío. */
  selected: number[];
  /** Textos editados a mano por índice de vale; el resto se recalcula desde el pedido. */
  texts: Record<number, string>;
}

/**
 * Diálogo de creación de pedido. Se abre con `ModalService` sin data.
 * Devuelve `OrderInput` al confirmar o `undefined` al cancelar.
 *
 * Cliente: select de clientes existentes o "nombre libre" (snapshot en
 * `customer_name`, `customer_id` queda null). Ítems: select de producto que
 * autocompleta snapshot (nombre, precio) y comisión del producto; precio y
 * cantidad editables, comisión por línea calculada en vivo.
 *
 * Vales: botón «Cargar vale» que abre un `<dialog>` nativo con el texto de la
 * plantilla del proveedor ya rellenado con los datos automáticos del pedido en
 * un textarea grande y editable. Al guardar se elige qué vales del proveedor
 * (de sus productos) se enviarán por WhatsApp al crear el pedido.
 */
@Component({
  selector: 'app-order-form-dialog',
  imports: [ReactiveFormsModule, Trash, Whatsapp, Times],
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
              (blur)="onPhoneBlur()"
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
              <span class="field-label">Producto</span>
              <span class="item-name">{{ item.controls['productName'].value }}</span>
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

        <div class="product-picker">
          <div class="field">
            <label class="field-label" for="order-picker-supplier">Proveedor</label>
            <select
              class="input"
              id="order-picker-supplier"
              [value]="pickerSupplierId()"
              (change)="pickerSupplierId.set($any($event.target).value)"
            >
              <option value="">Todos los proveedores</option>
              @for (s of pickerSupplierOptions(); track s.id) {
                <option [value]="s.id">{{ s.name }}</option>
              }
            </select>
          </div>
          <label class="field-label" for="order-product-search">Productos</label>
          <input
            class="input"
            id="order-product-search"
            type="search"
            placeholder="Buscar producto"
            autocomplete="off"
            [value]="pickerQuery()"
            (input)="pickerQuery.set($any($event.target).value)"
          />
          <div class="picker-list">
            @if (pickerProducts().length === 0) {
              <p class="vale-hint">No hay productos que coincidan.</p>
            }
            @for (p of pickerProducts(); track p.id) {
              <label class="checkbox-field picker-row" [class.disabled]="isProductInOrder(p.id)">
                <input
                  type="checkbox"
                  [checked]="isProductInOrder(p.id)"
                  [disabled]="isProductInOrder(p.id)"
                  (change)="pickProduct(p.id, $any($event.target).checked)"
                />
                <span>{{ productLabel(p) }}</span>
                @if (isProductInOrder(p.id)) {
                  <small class="vale-hint">Ya agregado</small>
                }
              </label>
            }
          </div>
        </div>

        <div class="order-totals">
          <div><span>Subtotal</span><strong>{{ money(subtotal()) }}</strong></div>
          <div><span>Comisión total</span><strong>{{ money(commissionTotal()) }}</strong></div>
          <div class="grand"><span>Total</span><strong>{{ money(total()) }}</strong></div>
        </div>
      </div>

      <div class="vale-section">
        <div class="vale-section-head">
          <button
            type="button"
            class="btn btn-outline btn-sm"
            (click)="openVale()"
            [disabled]="supplierOptions().length === 0"
          >
            <svg data-p-icon="whatsapp" aria-hidden="true"></svg>
            <span>Cargar vale</span>
          </button>
          @if (supplierOptions().length === 0) {
            <small class="vale-hint">
              Elige primero un producto con proveedor para cargar su vale.
            </small>
          }
        </div>
        @if (savedValeSummary(); as sv) {
          <div class="vale-ready">
            <span>
              Vale listo para <strong>{{ sv.phone }}</strong>: {{ sv.titles.join(', ') }}. Se abrirá
              WhatsApp al crear el pedido.
            </span>
            <button type="button" class="btn btn-text btn-sm" (click)="clearVale()">Quitar</button>
          </div>
        }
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

    <dialog
      #valeDialog
      class="vale-dialog"
      aria-labelledby="vale-dialog-title"
      (close)="onValeDialogClosed()"
    >
      <form [formGroup]="valeForm" (ngSubmit)="saveVale()">
        <header class="vale-dialog-header">
          <h2 id="vale-dialog-title">Vale para el proveedor</h2>
          <button type="button" class="btn btn-text btn-icon" (click)="closeVale()" aria-label="Cerrar">
            <svg data-p-icon="times" aria-hidden="true"></svg>
          </button>
        </header>

        <div class="vale-dialog-body">
          @if (supplierOptions().length > 1) {
            <div class="field">
              <label class="field-label" for="vale-supplier">Proveedor</label>
              <select
                class="input"
                id="vale-supplier"
                [value]="valeSupplierId()"
                (change)="onValeSupplierChange($any($event.target).value)"
              >
                @for (s of supplierOptions(); track s.id) {
                  <option [value]="s.id">{{ s.name }}</option>
                }
              </select>
            </div>
          }

          @if (selectedValeSupplier(); as s) {
            @if (supplierOptions().length === 1) {
              <p class="vale-supplier-name">
                Proveedor: <strong>{{ s.name }}</strong>
                @if (s.phone) {
                  · {{ s.phone }}
                }
              </p>
            }

            @if (!s.phone) {
              <p class="vale-warning" role="alert">
                El proveedor no tiene teléfono guardado. Añádelo en Proveedores para poder enviar
                el vale por WhatsApp.
              </p>
            } @else if (s.vales.length === 0) {
              <p class="vale-warning" role="alert">
                Este proveedor no tiene vales guardados. Añádelos editando el proveedor en
                Proveedores.
              </p>
            } @else {
              <fieldset class="vale-group">
                <legend>Vales a enviar</legend>
                @if (s.vales.length === 1) {
                  <p class="vale-single">Se enviará: <strong>{{ s.vales[0].title }}</strong></p>
                } @else {
                  <div class="vale-options">
                    @for (vale of s.vales; track $index; let i = $index) {
                      <label class="checkbox-field">
                        <input
                          type="checkbox"
                          [checked]="isValeSelected(i)"
                          (change)="toggleVale(i, $any($event.target).checked)"
                        />
                        <span>{{ vale.title }}</span>
                      </label>
                    }
                  </div>
                }
              </fieldset>

              <div formArrayName="texts" class="vale-texts">
                @for (ctrl of valeTexts.controls; track ctrl; let i = $index) {
                  @if (isValeSelected(i)) {
                    <div class="field">
                      <label class="field-label" [for]="'vale-text-' + i">
                        {{ s.vales[i].title }}
                      </label>
                      <textarea
                        class="input vale-textarea"
                        [id]="'vale-text-' + i"
                        [formControlName]="i"
                        rows="14"
                      ></textarea>
                    </div>
                  }
                }
              </div>

              <div class="dialog-actions">
                <button type="button" class="btn btn-text" (click)="closeVale()">Cancelar</button>
                <button type="submit" class="btn btn-primary">Guardar vale</button>
              </div>
            }

            @if (valeError(); as err) {
              <p class="field-error" role="alert">{{ err }}</p>
            }
          }
        </div>
      </form>
    </dialog>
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
    .item-name {
      padding: var(--space-xs) 0;
      font-size: var(--text-sm);
      color: var(--color-ink-2);
    }
    .product-picker {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-width: 0;
    }
    .picker-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      max-height: 220px;
      overflow-y: auto;
      padding: var(--space-xs) var(--space-sm);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-input);
      background: var(--color-cotton);
    }
    .picker-row {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .picker-row.disabled {
      opacity: 0.6;
    }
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
    .vale-section {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .vale-section-head {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      flex-wrap: wrap;
    }
    .vale-hint {
      color: var(--color-muted);
      font-size: var(--text-xs);
      line-height: 1.4;
    }
    .vale-ready {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      padding: var(--space-xs) var(--space-sm);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-input);
      background: var(--color-cotton);
      font-size: var(--text-sm);
    }
    dialog.vale-dialog {
      margin: auto;
      padding: 0;
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-dialog);
      background: var(--color-cotton);
      color: var(--color-ink);
      box-shadow: var(--shadow-dialog);
      width: min(680px, 94vw);
      max-height: 88vh;
      overflow-y: auto;
    }
    dialog.vale-dialog::backdrop {
      background: oklch(20% 0.01 35 / 0.45);
    }
    .vale-dialog-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      padding: var(--space-lg) var(--space-lg) var(--space-sm);
      border-bottom: 1px solid var(--color-rule);
    }
    .vale-dialog-header h2 {
      margin: 0;
      font-size: var(--text-lg);
      letter-spacing: -0.01em;
    }
    .vale-dialog-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      padding: var(--space-sm) var(--space-lg) var(--space-lg);
    }
    .vale-supplier-name {
      margin: 0;
      font-size: var(--text-sm);
      color: var(--color-ink-2);
    }
    .vale-warning {
      margin: 0;
      padding: var(--space-xs) var(--space-sm);
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-input);
      color: var(--color-error);
      font-size: var(--text-sm);
    }
    .vale-group {
      border: 0;
      margin: 0;
      padding: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .vale-group legend {
      padding: 0;
      margin-bottom: var(--space-2xs);
      font-size: var(--text-sm);
      font-weight: 500;
      color: var(--color-muted);
    }
    .vale-texts {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }
    .vale-textarea {
      width: 100%;
      min-height: 280px;
      font-family: var(--font-mono);
      font-size: var(--text-sm);
      line-height: 1.5;
      resize: vertical;
    }
    .vale-options {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .vale-single {
      margin: 0;
      font-size: var(--text-sm);
    }
  `,
})
export class OrderFormDialogComponent implements OnInit {
  protected readonly dialogRef = inject<ModalRef<OrderInput>>(ModalRef);
  private readonly fb = inject(FormBuilder);
  private readonly productService = inject(ProductService);
  private readonly customerService = inject(CustomerService);
  private readonly channelsService = inject(ChannelsService);
  private readonly supplierService = inject(SupplierService);
  private readonly scammerAlert = inject(ScammerAlertService);

  protected readonly freeCustomer = FREE_CUSTOMER;

  /** Último cliente elegido, para revertir si la alerta se cancela. */
  private previousCustomerId = '';
  /** Teléfono ya confirmado por el usuario (no se vuelve a preguntar). */
  private confirmedPhone: string | null = null;
  /** Comprobación en curso, para reutilizarla al pulsar «Crear pedido». */
  private pendingPhone: string | null = null;
  private pendingResult: Promise<boolean> | null = null;
  private checkSeq = 0;

  readonly products = signal<Product[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly channels = signal<Channel[]>([]);
  readonly suppliers = signal<Supplier[]>([]);
  readonly submitting = signal(false);

  /** Diálogo nativo del vale (encima del modal del pedido). */
  readonly valeOpen = signal(false);
  readonly valeError = signal<string | null>(null);
  readonly valeSelection = signal<number[]>([]);
  readonly valeSupplierId = signal('');
  readonly valeDraft = signal<ValeDraft | null>(null);

  private readonly valeDialog = viewChild<ElementRef<HTMLDialogElement>>('valeDialog');

  readonly customerOptions = computed(() => [
    { id: '', label: 'Seleccionar cliente…' },
    ...this.customers().map((c) => ({ id: c.id, label: c.name })),
    { id: FREE_CUSTOMER, label: 'Otro (nombre libre)' },
  ]);

  readonly channelOptions = computed(() => [
    { id: '', label: 'Sin canal' },
    ...this.channels().map((ch) => ({ id: ch.id, label: ch.name })),
  ]);

  /** Búsqueda y filtro por proveedor del selector múltiple de productos. */
  readonly pickerQuery = signal('');
  readonly pickerSupplierId = signal('');

  /** Proveedores que tienen al menos un producto en el catálogo. */
  protected readonly pickerSupplierOptions = computed(() => {
    const ids = new Set(this.products().map((p) => p.supplierId).filter((id): id is string => !!id));
    return this.suppliers().filter((s) => ids.has(s.id));
  });

  protected readonly pickerProducts = computed(() => {
    const supplierId = this.pickerSupplierId();
    const text = this.pickerQuery().trim().toLowerCase();
    let list = this.products();
    if (supplierId) list = list.filter((p) => p.supplierId === supplierId);
    if (!text) return list;
    return list.filter((p) => p.name.toLowerCase().includes(text));
  });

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

  /** Formulario del diálogo del vale: un textarea editable por vale. */
  protected readonly valeForm: FormGroup = this.fb.group({
    texts: this.fb.array<FormControl<string>>([]),
  });

  get valeTexts(): FormArray<FormControl<string>> {
    return this.valeForm.controls['texts'] as FormArray<FormControl<string>>;
  }

  protected get items(): FormArray<FormGroup> {
    return this.form.controls.items;
  }

  constructor() {
    effect(() => {
      this.syncDialog(this.valeOpen(), this.valeDialog()?.nativeElement);
    });
  }

  /** Abre o cierra un `<dialog>` nativo; en jsdom no existe `showModal`, usa `open`. */
  private syncDialog(open: boolean, dlg: HTMLDialogElement | undefined): void {
    if (!dlg) return;
    if (open) {
      if (typeof dlg.showModal === 'function') {
        if (!dlg.open) dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
      }
    } else if (typeof dlg.close === 'function') {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute('open');
    }
  }

  ngOnInit(): void {
    // "Nombre libre" exige customerName; cliente existente no lo necesita.
    this.form.controls.customerId.valueChanges.subscribe((val) => {
      const ctrl = this.form.controls.customerName;
      if (val === FREE_CUSTOMER) ctrl.setValidators(Validators.required);
      else ctrl.clearValidators();
      ctrl.updateValueAndValidity();

      const prev = this.previousCustomerId;
      this.previousCustomerId = val ?? '';
      if (val && val !== FREE_CUSTOMER) {
        const customer = this.customers().find((c) => c.id === val);
        void this.checkPhone(customer?.phone, () => {
          this.confirmedPhone = null;
          if (this.form.controls.customerId.value === val) {
            this.previousCustomerId = prev;
            this.form.controls.customerId.setValue(prev, { emitEvent: false });
          }
        });
      } else {
        this.confirmedPhone = null;
        this.pendingPhone = null;
        this.pendingResult = null;
        this.checkSeq++;
      }
    });
    void this.loadMeta();
  }

  /**
   * Comprueba un teléfono contra la lista de estafadores. Evita repetir la
   * consulta si ya se confirmó el mismo teléfono. Devuelve `true` si se puede
   * continuar.
   */
  private checkPhone(
    phone: string | undefined,
    onRejected?: () => void,
  ): Promise<boolean> {
    if (!phone) return Promise.resolve(true);
    if (this.confirmedPhone === phone) return Promise.resolve(true);
    const seq = ++this.checkSeq;
    const promise = this.scammerAlert.confirmIfReported(phone).then((ok) => {
      if (seq === this.checkSeq) {
        this.pendingPhone = null;
        this.pendingResult = null;
        if (ok) this.confirmedPhone = phone;
        else {
          this.confirmedPhone = null;
          onRejected?.();
        }
      }
      return ok;
    });
    this.pendingPhone = phone;
    this.pendingResult = promise;
    return promise;
  }

  /** Comprueba el teléfono del cliente libre al salir del campo. */
  protected onPhoneBlur(): void {
    if (this.form.controls.customerId.value !== FREE_CUSTOMER) return;
    const phone = (this.form.controls.customerPhone.value ?? '').trim();
    if (!phone) {
      this.confirmedPhone = null;
      return;
    }
    void this.checkPhone(phone, () => {
      if ((this.form.controls.customerPhone.value ?? '').trim() === phone) {
        this.form.controls.customerPhone.setValue('');
      }
    });
  }

  private async loadMeta(): Promise<void> {
    try {
      const [products, customers, channels, suppliers] = await Promise.all([
        this.productService.list(),
        this.customerService.list(),
        this.channelsService.list(),
        this.supplierService.list(),
      ]);
      this.products.set(products);
      this.customers.set(customers);
      this.channels.set(channels);
      this.suppliers.set(suppliers);
    } catch {
      // Selects vacíos; el usuario puede cerrar y reintentar.
    }
  }

  protected isFreeCustomer(): boolean {
    return this.form.controls.customerId.value === FREE_CUSTOMER;
  }

  protected removeItem(index: number): void {
    this.items.removeAt(index);
  }

  private newItemGroup(product: Product): FormGroup {
    return this.fb.group({
      productId: [product.id, Validators.required],
      productName: [product.name],
      unitPrice: [product.price, [Validators.required, Validators.min(0)]],
      quantity: [1, [Validators.required, Validators.min(1), positiveInt]],
      commissionType: [product.commissionType],
      commissionValue: [product.commissionValue, Validators.min(0)],
    });
  }

  /** Agrega como ítems los productos elegidos que no estén ya en el pedido. */
  addProducts(ids: readonly string[]): void {
    for (const id of ids) {
      const already = this.items.controls.some((g) => g.get('productId')?.value === id);
      if (already) continue;
      const product = this.products().find((p) => p.id === id);
      if (product) this.items.push(this.newItemGroup(product));
    }
  }

  protected productLabel(product: Product): string {
    return `${product.name} — ${this.money(product.price)}`;
  }

  isProductInOrder(id: string): boolean {
    return this.items.controls.some((g) => g.get('productId')?.value === id);
  }

  /** Marcar un producto en el selector lo agrega como ítem del pedido. */
  pickProduct(id: string, checked: boolean): void {
    if (checked) this.addProducts([id]);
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

  /** Proveedores distintos de los productos de los ítems actuales. */
  supplierOptions(): Supplier[] {
    const ids = new Set<string>();
    for (const group of this.items.controls) {
      const productId = group.get('productId')?.value as string;
      const product = this.products().find((p) => p.id === productId);
      if (product?.supplierId) ids.add(product.supplierId);
    }
    return this.suppliers().filter((s) => ids.has(s.id));
  }

  selectedValeSupplier(): Supplier | null {
    const id = this.valeSupplierId();
    return this.supplierOptions().find((s) => s.id === id) ?? null;
  }

  isValeSelected(index: number): boolean {
    return this.valeSelection().includes(index);
  }

  toggleVale(index: number, checked: boolean): void {
    this.valeSelection.update((list) =>
      checked
        ? [...new Set([...list, index])].sort((a, b) => a - b)
        : list.filter((i) => i !== index),
    );
    this.valeError.set(null);
  }

  /** Valores automáticos del vale a partir del estado actual del pedido. */
  defaultValeValues(): ValeFieldValues {
    const v = this.form.getRawValue();
    const rawCustomerId = v.customerId || '';
    const isFree = rawCustomerId === FREE_CUSTOMER;
    const selectedCustomer = this.customers().find((c) => c.id === rawCustomerId);

    const lines = this.items.controls.map((group) => {
      const iv = group.getRawValue() as {
        productId?: string;
        productName?: string;
        quantity?: number | string | null;
        unitPrice?: number | string | null;
      };
      const product = this.products().find((p) => p.id === iv.productId);
      const quantity = Number(iv.quantity ?? 0);
      return {
        productName: String(iv.productName ?? '').trim(),
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 0,
        supplierCost: product?.supplierCost,
      };
    });

    const namedLines = lines.filter((l) => l.productName !== '');
    const productText = namedLines
      .map((l) => (l.quantity > 1 ? `${l.productName} x${l.quantity}` : l.productName))
      .join(', ');

    const costedLines = lines.filter(
      (l) => l.supplierCost !== undefined && l.quantity > 0,
    );
    const supplierCostTotal = costedLines.reduce(
      (sum, l) => sum + (l.supplierCost ?? 0) * l.quantity,
      0,
    );
    const hasLines = namedLines.length > 0;

    return {
      gestor_nombre: '',
      gestor_telefono: '',
      cliente_nombre: isFree ? (v.customerName ?? '').trim() : (selectedCustomer?.name ?? ''),
      cliente_ci: '',
      cliente_telefono: isFree ? (v.customerPhone ?? '').trim() : (selectedCustomer?.phone ?? ''),
      cliente_direccion: isFree ? '' : (selectedCustomer?.address ?? ''),
      cliente_referencia: '',
      producto: productText,
      garantia: '',
      precio_proveedor: costedLines.length > 0 ? formatValeMoney(supplierCostTotal) : '',
      precio_gestor: hasLines ? formatValeMoney(this.subtotal()) : '',
      tipo_pago: 'USD',
      vuelto: '',
      hora: '',
      mensajeria: '',
      comision: hasLines ? formatValeMoney(this.commissionTotal()) : '',
      total: hasLines ? formatValeMoney(this.total()) : '',
    };
  }

  /** Texto automático de un vale: plantilla con las variables ya rellenadas. */
  private renderValeText(
    vale: SupplierVale | undefined,
    values: ValeFieldValues,
  ): string {
    return vale ? renderValeTemplate(vale.template, values) : '';
  }

  /** Rehace los textareas del diálogo (uno por vale) con sus textos iniciales. */
  private rebuildValeTexts(
    vales: readonly SupplierVale[],
    values: ValeFieldValues,
    overrides: Record<number, string>,
  ): void {
    const arr = this.valeTexts;
    arr.clear({ emitEvent: false });
    for (let i = 0; i < vales.length; i++) {
      const initial = overrides[i] ?? this.renderValeText(vales[i], values);
      arr.push(this.fb.nonNullable.control(initial), { emitEvent: false });
    }
  }

  openVale(): void {
    const options = this.supplierOptions();
    if (options.length === 0) return;
    const draft = this.valeDraft();
    const keepDraft = draft !== null && options.some((s) => s.id === draft.supplierId);
    const supplierId = keepDraft ? draft!.supplierId : options[0].id;
    const supplier = options.find((s) => s.id === supplierId)!;
    const overrides = keepDraft ? draft!.texts : {};

    this.valeSupplierId.set(supplierId);
    this.rebuildValeTexts(supplier.vales, this.defaultValeValues(), overrides);
    const selected = keepDraft
      ? draft!.selected.filter((i) => i >= 0 && i < supplier.vales.length)
      : supplier.vales.length === 1
        ? [0]
        : [];
    this.valeSelection.set(selected);
    this.valeError.set(null);
    this.valeOpen.set(true);
  }

  closeVale(): void {
    this.valeError.set(null);
    this.valeOpen.set(false);
  }

  onValeDialogClosed(): void {
    if (this.valeOpen()) this.valeOpen.set(false);
  }

  onValeSupplierChange(id: string): void {
    const supplier = this.supplierOptions().find((s) => s.id === id);
    this.valeSupplierId.set(id);
    this.valeSelection.set(supplier && supplier.vales.length === 1 ? [0] : []);
    this.valeError.set(null);
    const draft = this.valeDraft();
    const overrides = draft && draft.supplierId === id ? draft.texts : {};
    this.rebuildValeTexts(supplier?.vales ?? [], this.defaultValeValues(), overrides);
  }

  /** Guarda el borrador: vales marcados y textos editados respecto a los automáticos. */
  saveVale(): void {
    const supplier = this.selectedValeSupplier();
    if (!supplier) return;
    if (!supplier.phone || supplier.phone.trim() === '') {
      this.valeError.set(
        'El proveedor no tiene teléfono guardado. Añádelo en Proveedores para poder enviar el vale por WhatsApp.',
      );
      return;
    }
    const selected = this.valeSelection();
    if (selected.length === 0) {
      this.valeError.set('Selecciona al menos un vale.');
      return;
    }
    const defaults = this.defaultValeValues();
    const raw = this.valeTexts.getRawValue();
    const kept: number[] = [];
    const overrides: Record<number, string> = {};
    for (const i of selected) {
      const text = String(raw[i] ?? '').trim();
      if (text === '') continue;
      kept.push(i);
      if (text !== this.renderValeText(supplier.vales[i], defaults)) overrides[i] = text;
    }
    if (kept.length === 0) {
      this.valeError.set('El vale está vacío. Escribe el texto del vale para enviarlo.');
      return;
    }
    this.valeDraft.set({ supplierId: supplier.id, selected: kept, texts: overrides });
    this.closeVale();
  }

  clearVale(): void {
    this.valeDraft.set(null);
  }

  /** Resumen para el formulario del pedido; null si no hay vale aplicable. */
  savedValeSummary(): { phone: string; titles: string[] } | null {
    const draft = this.valeDraft();
    if (!draft) return null;
    const supplier = this.supplierOptions().find((s) => s.id === draft.supplierId);
    if (!supplier?.phone) return null;
    const titles = draft.selected
      .map((i) => supplier.vales[i]?.title)
      .filter((t): t is string => !!t);
    if (titles.length === 0) return null;
    return { phone: supplier.phone, titles };
  }

  private buildValeInput(): Pick<OrderInput, 'valePhone' | 'valeMessages'> {
    const draft = this.valeDraft();
    if (!draft) return {};
    const supplier = this.supplierOptions().find((s) => s.id === draft.supplierId);
    if (!supplier?.phone) return {};
    const values = this.defaultValeValues();
    const messages = draft.selected
      .map((i) => (draft.texts[i] ?? this.renderValeText(supplier.vales[i], values)).trim())
      .filter((t) => t !== '');
    if (messages.length === 0) return {};
    return { valePhone: supplier.phone, valeMessages: messages };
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

      if (phoneToCheck && this.confirmedPhone !== phoneToCheck) {
        const proceed =
          this.pendingPhone === phoneToCheck && this.pendingResult
            ? await this.pendingResult
            : await this.checkPhone(phoneToCheck);
        if (!proceed) return;
      }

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
        ...this.buildValeInput(),
      };
      this.dialogRef.close(input);
    } finally {
      this.submitting.set(false);
    }
  }
}
