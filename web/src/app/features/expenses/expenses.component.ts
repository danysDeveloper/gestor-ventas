import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Trash } from '@primeicons/angular/trash';
import type { Expense, ExpenseInput } from '../../core/models/expense.model';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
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
  private readonly globalLoading = inject(LoadingService);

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
      await this.globalLoading.run(async () => {
        try {
          if (expense) {
            await this.expenseService.update(expense.id, input);
            showToast('success', 'Gasto actualizado', 3000);
          } else {
            await this.expenseService.create(input);
            showToast('success', 'Gasto creado', 3000);
          }
          await this.load();
        } catch {
          showToast('error', 'No se pudo guardar el gasto', 4000);
        }
      });
    });
  }

  async deactivate(expense: Expense): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Eliminar gasto',
      text: `¿Eliminar el gasto "${expense.category}" por $${expense.amount.toFixed(2)}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.expenseService.remove(expense.id);
      showToast('success', 'Gasto eliminado', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudo eliminar el gasto', 4000);
    }
  }

  money(value: number): string {
    return `$${value.toFixed(2)}`;
  }
}
