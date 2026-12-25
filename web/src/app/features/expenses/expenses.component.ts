import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Trash } from '@primeicons/angular/trash';
import type { Expense, ExpenseInput } from '../../core/models/expense.model';
import { ModalService } from '../../shared/ui/modal';
import { ToastService } from '../../shared/ui/toast';
import { ExpenseService } from './expense.service';
import { ExpenseFormDialogComponent } from './expense-form-dialog.component';

@Component({
  selector: 'app-expenses',
  imports: [DatePipe, Pencil, Plus, Trash],
  templateUrl: './expenses.component.html',
  styleUrl: './expenses.component.scss',
})
export class ExpensesComponent implements OnInit {
  private readonly expenseService = inject(ExpenseService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  protected readonly expenses = signal<Expense[]>([]);

  readonly displayedColumns = ['date', 'category', 'description', 'amount', 'actions'];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.expenses.set(await this.expenseService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar los gastos.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.openDialog(null);
  }

  openEdit(expense: Expense): void {
    this.openDialog(expense);
  }

  private openDialog(expense: Expense | null): void {
    const ref = this.modal.open<Expense | null, ExpenseInput>(ExpenseFormDialogComponent, {
      data: expense,
      header: expense ? 'Editar gasto' : 'Nuevo gasto',
      width: '480px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      try {
        if (expense) {
          await this.expenseService.update(expense.id, input);
          this.toast.add({
            severity: 'success',
            summary: 'Gasto actualizado',
            life: 3000,
          });
        } else {
          await this.expenseService.create(input);
          this.toast.add({
            severity: 'success',
            summary: 'Gasto creado',
            life: 3000,
          });
        }
        await this.load();
      } catch {
        this.toast.add({
          severity: 'error',
          summary: 'No se pudo guardar el gasto',
          life: 4000,
        });
      }
    });
  }

  async deactivate(expense: Expense): Promise<void> {
    if (!confirm(`¿Eliminar el gasto "${expense.category}" por $${expense.amount.toFixed(2)}?`)) {
      return;
    }
    try {
      await this.expenseService.remove(expense.id);
      this.toast.add({
        severity: 'success',
        summary: 'Gasto eliminado',
        life: 3000,
      });
      await this.load();
    } catch {
      this.toast.add({
        severity: 'error',
        summary: 'No se pudo eliminar el gasto',
        life: 4000,
      });
    }
  }

  money(value: number): string {
    return `$${value.toFixed(2)}`;
  }
}
