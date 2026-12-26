import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Ban } from '@primeicons/angular/ban';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import type { Customer, CustomerInput } from '../../core/models/customer.model';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
import { CustomerService } from './customer.service';
import { CustomerFormDialogComponent } from './customer-form-dialog.component';

@Component({
  selector: 'app-customers',
  imports: [Ban, Pencil, Plus, Search],
  templateUrl: './customers.component.html',
  styleUrl: './customers.component.scss',
})
export class CustomersComponent implements OnInit {
  private readonly customerService = inject(CustomerService);
  private readonly modal = inject(ModalService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly search = signal('');
  private readonly customers = signal<Customer[]>([]);

  readonly displayedColumns = ['name', 'phone', 'email', 'address', 'actions'];
  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const all = this.customers();
    if (!q) return all;
    return all.filter((c) =>
      [c.name, c.phone, c.email, c.address]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.customers.set(await this.customerService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar los clientes.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.openDialog(null);
  }

  openEdit(customer: Customer): void {
    this.openDialog(customer);
  }

  private openDialog(customer: Customer | null): void {
    const ref = this.modal.open<Customer | null, CustomerInput>(CustomerFormDialogComponent, {
      data: customer,
      header: customer ? 'Editar cliente' : 'Nuevo cliente',
      width: '480px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      try {
        if (customer) {
          await this.customerService.update(customer.id, input);
          showToast('success', 'Cliente actualizado', 3000);
        } else {
          await this.customerService.create(input);
          showToast('success', 'Cliente creado', 3000);
        }
        await this.load();
      } catch {
        showToast('error', 'No se pudo guardar el cliente', 4000);
      }
    });
  }

  async deactivate(customer: Customer): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Desactivar cliente',
      text: `¿Desactivar al cliente "${customer.name}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Desactivar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.customerService.remove(customer.id);
      showToast('success', 'Cliente desactivado', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudo desactivar el cliente', 4000);
    }
  }
}
