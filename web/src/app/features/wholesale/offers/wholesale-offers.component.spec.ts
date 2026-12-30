import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { Supplier } from '../../../core/models/supplier.model';
import type { WholesaleOffer } from '../../../core/models/wholesale.model';
import { ModalService } from '../../../shared/ui/modal';
import { SupplierService } from '../../suppliers/supplier.service';
import { WholesaleOfferService } from '../wholesale-offer.service';
import { WholesaleOfferFormDialogComponent } from './wholesale-offer-form-dialog.component';
import { WholesaleOffersComponent } from './wholesale-offers.component';

// El builder de Angular solo permite vi.mock con especificadores de paquete:
// se mockea sweetalert2 (mismo patrón que shared/ui/swal.spec.ts).
const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const aSupplier = (over: Partial<Supplier> = {}): Supplier => ({
  id: 'sup-1',
  name: 'Proveedor 1',
  vales: [],
  createdAt: 't',
  updatedAt: 't',
  ...over,
});

const anOffer = (over: Partial<WholesaleOffer> = {}): WholesaleOffer => ({
  id: 'o1',
  supplierId: 'sup-1',
  supplierName: 'Proveedor 1',
  kind: 'normal',
  name: 'Arroz 5 libras',
  images: [],
  status: 'active',
  priceTiers: [],
  commissionTiers: [],
  commissionType: 'percent',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

describe('WholesaleOffersComponent', () => {
  let fixture: ComponentFixture<WholesaleOffersComponent>;
  let setStatusSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;
  let imageEntriesSpy: ReturnType<typeof vi.spyOn>;
  let openSpy: ReturnType<typeof vi.spyOn>;

  const activeNormal = anOffer({ id: 'o1', name: 'Arroz' });
  const pausedImport = anOffer({
    id: 'o2',
    name: 'Contenedor misceláneo',
    kind: 'import',
    status: 'paused',
  });

  const rows = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'));

  beforeEach(async () => {
    fireMock.mockReset();
    vi.spyOn(WholesaleOfferService.prototype, 'list').mockResolvedValue([activeNormal, pausedImport]);
    vi.spyOn(SupplierService.prototype, 'list').mockResolvedValue([aSupplier()]);
    setStatusSpy = vi
      .spyOn(WholesaleOfferService.prototype, 'setStatus')
      .mockResolvedValue(undefined);
    removeSpy = vi.spyOn(WholesaleOfferService.prototype, 'remove').mockResolvedValue(undefined);
    imageEntriesSpy = vi
      .spyOn(WholesaleOfferService.prototype, 'imageEntries')
      .mockResolvedValue([]);
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);

    await TestBed.configureTestingModule({
      imports: [WholesaleOffersComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WholesaleOffersComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('lista las ofertas y filtra por tipo y estado', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load();
    fixture.detectChanges();

    expect(rows().length).toBe(2);

    component.kindFilter.set('normal');
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Arroz');

    component.kindFilter.set('all');
    component.statusFilter.set('paused');
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Contenedor');
  });

  it('pausar una oferta activa llama setStatus con paused', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await component.load();

    await component.toggleStatus(activeNormal);

    expect(setStatusSpy).toHaveBeenCalledWith('o1', 'paused');
  });

  it('eliminar pide confirmación y respeta la cancelación', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();

    fireMock.mockResolvedValue({ isConfirmed: false });
    await component.remove(activeNormal);
    expect(removeSpy).not.toHaveBeenCalled();

    fireMock.mockResolvedValue({ isConfirmed: true });
    await component.remove(activeNormal);
    expect(removeSpy).toHaveBeenCalledWith('o1');
  });

  it('abrir la edición carga imageEntries y abre el diálogo con la oferta', async () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const entries = [{ path: 'wholesale/o1/a.png', url: 'https://signed.example/a.png' }];
    imageEntriesSpy.mockResolvedValue(entries);

    await component.openEdit(activeNormal);

    expect(imageEntriesSpy).toHaveBeenCalledWith(activeNormal);
    expect(openSpy).toHaveBeenCalledWith(
      WholesaleOfferFormDialogComponent,
      expect.objectContaining({
        data: { offer: activeNormal, imageEntries: entries },
        header: 'Editar oferta',
      }),
    );
  });

  it('muestra los precios y las comisiones reales en la tabla', () => {
    const component = fixture.componentInstance;
    const offer = anOffer({
      priceTiers: [
        { id: 't1', offerId: 'o1', minQuantity: 50, maxQuantity: 100, priceUsd: 0.8 },
        { id: 't2', offerId: 'o1', minQuantity: 101, priceUsd: 0.75 },
      ],
      commissionType: 'percent',
      commissionPercent: 10,
    });

    expect(component.priceLines(offer)).toEqual([
      '0.80 USD - De 50 a 100',
      '0.75 USD - De 101 en adelante',
    ]);
    expect(component.commissionText(offer)).toBe('Comisión 10%');

    const withCup = anOffer({
      priceTiers: [
        { id: 't1', offerId: 'o1', minQuantity: 50, maxQuantity: 100, priceUsd: 0.85, priceCup: 10000 },
        { id: 't2', offerId: 'o1', minQuantity: 101, priceUsd: 0.75, priceCup: 20000 },
      ],
    });
    expect(component.priceLines(withCup)).toEqual([
      '0.85 USD / 10 000 CUP - De 50 a 100',
      '0.75 USD / 20 000 CUP - De 101 en adelante',
    ]);

    const withBlocks = anOffer({
      priceTiers: [
        { id: 't1', offerId: 'o1', minQuantity: 50, maxQuantity: 100, priceUsd: 0.85 },
        { id: 't2', offerId: 'o1', minQuantity: 101, priceUsd: 0.75 },
      ],
      commissionType: 'fixed_min_purchase',
      commissionCurrency: 'CUP',
      commissionTiers: [
        { id: 'c1', offerId: 'o1', minQuantity: 50, maxQuantity: 100, blockSize: 1, amount: 10000 },
        { id: 'c2', offerId: 'o1', minQuantity: 101, blockSize: 1, amount: 20000 },
      ],
    });
    expect(component.priceLines(withBlocks)).toEqual([
      '0.85 USD / 10 000 CUP - De 50 a 100',
      '0.75 USD / 20 000 CUP - De 101 en adelante',
    ]);
    expect(component.commissionText(withBlocks)).toBe('');
  });

  it('Nueva oferta abre el diálogo sin oferta ni imágenes', () => {
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.openCreate();

    expect(imageEntriesSpy).not.toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith(
      WholesaleOfferFormDialogComponent,
      expect.objectContaining({
        data: { offer: null, imageEntries: [] },
        header: 'Nueva oferta',
      }),
    );
  });
});
