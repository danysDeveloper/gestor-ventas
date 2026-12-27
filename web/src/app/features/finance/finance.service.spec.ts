import { describe, expect, it, vi } from 'vitest';
import { FinanceService } from './finance.service';
import type { CommissionEntry } from '../../core/models/commission.model';
import type { Expense } from '../../core/models/expense.model';

const settledEntry = (over: Partial<CommissionEntry> = {}): CommissionEntry => ({
  id: 'c1',
  source: 'order',
  referenceId: 'order-1',
  amount: 150.5,
  status: 'settled',
  currency: 'USD',
  createdAt: '2025-01-02T00:00:00Z',
  settledAt: '2025-01-05T10:00:00Z',
  customerName: 'Ana',
  productName: 'Widget',
  ...over,
});

const pendingEntry = (over: Partial<CommissionEntry> = {}): CommissionEntry => ({
  id: 'p1',
  source: 'order',
  referenceId: 'order-2',
  amount: 80,
  status: 'pending',
  currency: 'USD',
  createdAt: '2025-01-10T00:00:00Z',
  customerName: 'Luis',
  productName: 'Gadget',
  ...over,
});

const expense = (over: Partial<Expense> = {}): Expense => ({
  id: 'e1',
  category: 'Compra',
  amount: 25,
  description: 'Mercadería',
  expenseDate: '2025-01-15',
  currency: 'USD',
  createdAt: '2025-01-15T00:00:00Z',
  updatedAt: 't',
  ...over,
});

describe('FinanceService', () => {
  const commissionService = {
    list: vi.fn(),
  };
  const expenseService = {
    list: vi.fn(),
  };

  beforeEach(() => {
    commissionService.list.mockReset();
    expenseService.list.mockReset();
  });

  it('consulta cobradas (settled) y pendientes, y filtra por rango de settled_at/created_at', async () => {
    commissionService.list.mockImplementation(async (filter: { status?: string }) =>
      filter.status === 'settled'
        ? [
            settledEntry(),
            settledEntry({
              id: 'c-out',
              settledAt: '2024-12-01T00:00:00Z',
            }),
          ]
        : [pendingEntry(), pendingEntry({ id: 'p-out', createdAt: '2024-12-01T00:00:00Z' })],
    );
    expenseService.list.mockResolvedValue([expense()]);

    const service = new FinanceService(
      commissionService as never,
      expenseService as never,
    );
    const from = new Date(2025, 0, 1);
    const to = new Date(2025, 0, 31);

    const summary = await service.summary(from, to);

    expect(commissionService.list).toHaveBeenCalledWith({ status: 'settled' });
    expect(commissionService.list).toHaveBeenCalledWith({ status: 'pending' });
    expect(expenseService.list).toHaveBeenCalledWith({
      from: '2025-01-01',
      to: '2025-01-31',
    });
    expect(summary.USD).toEqual({
      commissionsCollected: 150.5,
      commissionsPending: 80,
      expenses: 25,
      net: 125.5,
    });
    expect(summary.CUP).toEqual({
      commissionsCollected: 0,
      commissionsPending: 0,
      expenses: 0,
      net: 0,
    });
  });

  it('filtra gastos por expense_date (rango inclusivo), no por createdAt', async () => {
    commissionService.list.mockResolvedValue([]);
    // Simula ExpenseService.list({from,to}) filtrando por expense_date.
    expenseService.list.mockImplementation(
      async (filter: { from?: string; to?: string } = {}) =>
        [
          // Creado en marzo, pero con expense_date dentro de enero: cuenta.
          expense({
            id: 'e-date-in',
            amount: 25,
            expenseDate: '2025-01-15',
            createdAt: '2025-03-01T00:00:00Z',
          }),
          // Creado en enero, pero con expense_date en diciembre: no cuenta.
          expense({
            id: 'e-date-out',
            amount: 99,
            expenseDate: '2024-12-31',
            createdAt: '2025-01-10T00:00:00Z',
          }),
        ].filter(
          (e) =>
            (!filter.from || e.expenseDate >= filter.from) &&
            (!filter.to || e.expenseDate <= filter.to),
        ),
    );

    const service = new FinanceService(commissionService as never, expenseService as never);
    const from = new Date(2025, 0, 1);
    const to = new Date(2025, 0, 31);

    const summary = await service.summary(from, to);
    const movements = await service.movements(from, to);

    expect(summary.USD.expenses).toBe(25);
    expect(movements.filter((m) => m.kind === 'expense').map((m) => m.id)).toEqual([
      'expense-e-date-in',
    ]);
  });

  it('excluye comisiones cuya settled_at está fuera del rango', async () => {
    commissionService.list.mockResolvedValue([
      settledEntry({ settledAt: '2024-12-01T00:00:00Z' }),
    ]);
    expenseService.list.mockResolvedValue([]);
    const service = new FinanceService(commissionService as never, expenseService as never);
    const from = new Date(2025, 0, 1);
    const to = new Date(2025, 0, 31);
    const summary = await service.summary(from, to);
    expect(summary.USD.commissionsCollected).toBe(0);
    expect(summary.USD.net).toBe(0);
  });

  it('movimientos incluyen moneda y origen del detalle', async () => {
    commissionService.list.mockImplementation(async (filter: { status?: string }) =>
      filter.status === 'settled'
        ? [settledEntry()]
        : [pendingEntry()],
    );
    expenseService.list.mockResolvedValue([expense()]);

    const service = new FinanceService(commissionService as never, expenseService as never);
    const from = new Date(2025, 0, 1);
    const to = new Date(2025, 0, 31);

    const movements = await service.movements(from, to);

    expect(movements).toHaveLength(3);
    const collected = movements.find((m) => m.kind === 'commission_collected');
    expect(collected).toMatchObject({
      id: 'commission_collected-c1',
      amount: 150.5,
      currency: 'USD',
      label: 'Widget',
      detail: 'Ana · origen #order-1',
    });
    const pending = movements.find((m) => m.kind === 'commission_pending');
    expect(pending).toMatchObject({
      id: 'commission_pending-p1',
      amount: 80,
      currency: 'USD',
      label: 'Gadget',
      detail: 'Luis · origen #order-2',
    });
    const expenseMovement = movements.find((m) => m.kind === 'expense');
    expect(expenseMovement).toMatchObject({
      id: 'expense-e1',
      amount: 25,
      currency: 'USD',
      label: 'Mercadería',
      date: '2025-01-15T12:00:00.000Z',
    });
  });
});
