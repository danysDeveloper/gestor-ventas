import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CommissionsComponent } from './commissions.component';
import { CommissionService } from './commission.service';
import type { CommissionEntry } from '../../core/models/commission.model';
import { ToastService } from '../../shared/ui/toast';

const entry = (over: Partial<CommissionEntry> = {}): CommissionEntry => ({
  id: 'comm-1',
  orderId: 'order-12345678-aaaa',
  orderItemId: 'item-1',
  amount: 15.5,
  status: 'pending',
  createdAt: '2024-01-01T00:00:00Z',
  productName: 'Widget',
  orderCustomerName: 'Ana',
  orderStatus: 'delivered',
  orderCreatedAt: '2024-01-01T00:00:00Z',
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
        { provide: ToastService, useValue: { add: () => {} } },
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
});
