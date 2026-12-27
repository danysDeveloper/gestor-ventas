import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CommissionsComponent } from './commissions.component';
import { CommissionService } from './commission.service';
import type { CommissionEntry } from '../../core/models/commission.model';

const entry = (over: Partial<CommissionEntry> = {}): CommissionEntry => ({
  id: 'comm-1',
  orderId: 'order-12345678-aaaa',
  orderItemId: 'item-1',
  amount: 15.5,
  status: 'pending',
  createdAt: '2024-01-01T00:00:00Z',
  productName: 'Widget',
  customerName: 'Ana',
  businessStatus: 'delivered',
  businessCreatedAt: '2024-01-01T00:00:00Z',
  referenceId: 'order-12345678-aaaa',
  source: 'order',
  currency: 'USD',
  ...over,
});

describe('CommissionsComponent', () => {
  let fixture: ComponentFixture<CommissionsComponent>;
  let component: CommissionsComponent;
  const service = {
    list: vi.fn(() => Promise.resolve([entry()])),
    settle: vi.fn(() => Promise.resolve()),
    unsettle: vi.fn(() => Promise.resolve()),
  };

  beforeEach(async () => {
    service.list.mockClear();
    service.settle.mockClear();
    service.unsettle.mockClear();

    await TestBed.configureTestingModule({
      imports: [CommissionsComponent],
      providers: [
        provideRouter([]),
        { provide: CommissionService, useValue: service },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CommissionsComponent);
    component = fixture.componentInstance;
  });

  it('carga las comisiones al iniciar', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(service.list).toHaveBeenCalled();
    expect(component.entries()).toHaveLength(1);
    expect(component.loading()).toBe(false);
  });

  it('selección: toggle individual y toggleAll', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    component.toggle('comm-1', true);
    expect(component.isSelected('comm-1')).toBe(true);
    expect(component.pendingSelectedCount()).toBe(1);

    component.toggleAll(false);
    expect(component.isSelected('comm-1')).toBe(false);
    expect(component.pendingSelectedCount()).toBe(0);

    component.toggleAll(true);
    expect(component.allSelected()).toBe(true);
  });

  it('settleSelected solo envía ids de comisiones pending', async () => {
    service.list.mockResolvedValueOnce([
      entry({ id: 'p1', status: 'pending' }),
      entry({ id: 's1', status: 'settled' }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();

    component.toggleAll(true);
    component.settleSelected();
    await fixture.whenStable();

    expect(service.settle).toHaveBeenCalledWith(['p1']);
  });

  it('settle/unsettle por fila delegan en el servicio', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    await component.settle(['comm-1']);
    expect(service.settle).toHaveBeenCalledWith(['comm-1']);

    await component.unsettle(['comm-1']);
    expect(service.unsettle).toHaveBeenCalledWith(['comm-1']);
  });

  it('muestra los totales separados por moneda con Pendiente y Cobrada', async () => {
    service.list.mockResolvedValueOnce([
      entry({ id: 'p-usd', status: 'pending', amount: 15.5, currency: 'USD' }),
      entry({ id: 's-usd', status: 'settled', amount: 10, currency: 'USD' }),
      entry({ id: 's-cup', status: 'settled', amount: 200, currency: 'CUP' }),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cards = Array.from(
      fixture.nativeElement.querySelectorAll('.total-card') as NodeListOf<HTMLElement>,
    );
    expect(cards).toHaveLength(2);
    const totals = fixture.nativeElement.querySelector('.totals') as HTMLElement;
    expect(getComputedStyle(totals).display).toBe('grid');
    expect(getComputedStyle(cards[0]).display).toBe('grid');

    const expected = [
      { currency: 'USD', values: ['USD 15.50', 'USD 10.00'] },
      { currency: 'CUP', values: ['CUP 0.00', 'CUP 200.00'] },
    ];

    cards.forEach((card, index) => {
      expect(card.querySelector('.total-currency')?.textContent?.trim()).toBe(
        expected[index].currency,
      );
      const labels = Array.from(card.querySelectorAll('.total-label')).map((el) =>
        el.textContent?.trim(),
      );
      expect(labels).toEqual(['Pendiente', 'Cobrada']);
      const values = Array.from(card.querySelectorAll('.total-value')).map((el) =>
        el.textContent?.trim(),
      );
      expect(values).toEqual(expected[index].values);
    });
  });
});
