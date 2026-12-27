import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FinanceComponent } from './finance.component';
import { FinanceService } from './finance.service';
import type { FinanceSummary, FinanceMovement } from '../../core/finance';

const summary = {
  USD: { commissionsCollected: 150.5, commissionsPending: 80, expenses: 40.25, net: 110.25 },
  CUP: { commissionsCollected: 200, commissionsPending: 0, expenses: 500, net: -300 },
} as unknown as FinanceSummary;

const movements = [
  {
    id: 'm1',
    kind: 'expense',
    date: '2025-01-15T12:00:00.000Z',
    label: 'Mercadería',
    amount: 250,
    currency: 'CUP',
  },
] as unknown as FinanceMovement[];

describe('FinanceComponent', () => {
  let fixture: ComponentFixture<FinanceComponent>;
  let component: FinanceComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FinanceComponent],
      providers: [
        {
          provide: FinanceService,
          useValue: {
            summary: vi.fn(async () => summary),
            movements: vi.fn(async () => movements),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FinanceComponent);
    component = fixture.componentInstance;
  });

  it('expone el resumen por moneda (USD/CUP) tras cargar', async () => {
    fixture.detectChanges();
    await component.load();

    expect(component.summary()).toEqual(summary);
    expect(component.summary()['USD'].net).toBe(110.25);
    expect(component.summary()['CUP'].net).toBe(-300);
  });

  it('formatea el movimiento con su moneda y signo', () => {
    expect(component.signedAmount(movements[0])).toBe('-CUP 250.00');
    expect(component.money(250, 'CUP')).toBe('CUP 250.00');
  });

  it('renderiza tarjetas separadas USD y CUP con sus métricas y Neto destacado', async () => {
    fixture.detectChanges();
    await component.load();
    fixture.detectChanges();

    const cards = Array.from(
      fixture.nativeElement.querySelectorAll('.ledger') as NodeListOf<HTMLElement>,
    );
    expect(cards).toHaveLength(2);
    expect(getComputedStyle(cards[0]).display).toBe('grid');

    const expected = [
      {
        currency: 'USD',
        values: ['USD 150.50', 'USD 80.00', 'USD 40.25', 'USD 110.25'],
        netClass: 'net-positive',
      },
      {
        currency: 'CUP',
        values: ['CUP 200.00', 'CUP 0.00', 'CUP 500.00', '-CUP 300.00'],
        netClass: 'net-negative',
      },
    ];

    cards.forEach((card, index) => {
      expect(card.querySelector('.ledger-currency')?.textContent?.trim()).toBe(
        expected[index].currency,
      );
      const labels = Array.from(card.querySelectorAll('.ledger-label')).map((el) =>
        el.textContent?.trim(),
      );
      expect(labels).toEqual(['Cobradas', 'Pendientes', 'Gastos', 'Neto']);
      const values = Array.from(card.querySelectorAll('.ledger-value')).map((el) =>
        el.textContent?.trim(),
      );
      expect(values).toEqual(expected[index].values);
      const net = card.querySelector('.ledger-net .ledger-value');
      expect(net?.classList.contains(expected[index].netClass)).toBe(true);
    });
  });
});
