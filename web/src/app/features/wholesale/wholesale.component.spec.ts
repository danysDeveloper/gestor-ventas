import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { WholesaleComponent } from './wholesale.component';
import { WholesaleOfferService } from './wholesale-offer.service';
import { WholesaleOrderService } from './wholesale-order.service';
import { ImportReservationService } from './import-reservation.service';
import { ChannelsService } from '../catalog/channels.service';
import { SupplierService } from '../suppliers/supplier.service';

describe('WholesaleComponent', () => {
  let fixture: ComponentFixture<WholesaleComponent>;

  beforeEach(async () => {
    // Los hijos de cada pestaña los llaman en ngOnInit.
    vi.spyOn(WholesaleOfferService.prototype, 'list').mockResolvedValue([]);
    vi.spyOn(SupplierService.prototype, 'list').mockResolvedValue([]);
    vi.spyOn(WholesaleOrderService.prototype, 'list').mockResolvedValue([]);
    vi.spyOn(ImportReservationService.prototype, 'list').mockResolvedValue([]);
    vi.spyOn(ChannelsService.prototype, 'list').mockResolvedValue([]);

    await TestBed.configureTestingModule({
      imports: [WholesaleComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WholesaleComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('arranca en la pestaña Catálogo y renderiza las tres pestañas', () => {
    expect(fixture.componentInstance.tab()).toBe('catalog');
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.tabs button'),
    );
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Catálogo',
      'Ventas mayoristas',
      'Importaciones',
    ]);
  });

  it('cambia de pestaña al hacer clic', () => {
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.tabs button'),
    );
    buttons[1].click();
    expect(fixture.componentInstance.tab()).toBe('sales');

    buttons[2].click();
    expect(fixture.componentInstance.tab()).toBe('imports');
  });

  it('monta solo el componente de la pestaña activa', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-wholesale-offers')).toBeTruthy();
    expect(el.querySelector('app-wholesale-sales')).toBeNull();
    expect(el.querySelector('app-import-reservations')).toBeNull();

    fixture.componentInstance.tab.set('sales');
    fixture.detectChanges();
    expect(el.querySelector('app-wholesale-offers')).toBeNull();
    expect(el.querySelector('app-wholesale-sales')).toBeTruthy();
    expect(el.querySelector('app-import-reservations')).toBeNull();

    fixture.componentInstance.tab.set('imports');
    fixture.detectChanges();
    expect(el.querySelector('app-wholesale-offers')).toBeNull();
    expect(el.querySelector('app-wholesale-sales')).toBeNull();
    expect(el.querySelector('app-import-reservations')).toBeTruthy();
  });
});
