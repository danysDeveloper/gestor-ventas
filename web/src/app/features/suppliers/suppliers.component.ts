import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Ban } from '@primeicons/angular/ban';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import type { Supplier, SupplierInput } from '../../core/models/supplier.model';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
import { SupplierService } from './supplier.service';
import { SupplierFormDialogComponent } from './supplier-form-dialog.component';

@Component({
  selector: 'app-suppliers',
  imports: [Ban, Pencil, Plus, Search],
  templateUrl: './suppliers.component.html',
  styleUrl: './suppliers.component.scss',
})
export class SuppliersComponent implements OnInit {
  private readonly supplierService = inject(SupplierService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly search = signal('');
  private readonly suppliers = signal<Supplier[]>([]);

  readonly displayedColumns = ['name', 'contactName', 'phone', 'email', 'actions'];
  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const all = this.suppliers();
    if (!q) return all;
    return all.filter((s) =>
      [s.name, s.contactName, s.phone, s.email]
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
      this.suppliers.set(await this.supplierService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar los proveedores.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.openDialog(null);
  }

  openEdit(supplier: Supplier): void {
    this.openDialog(supplier);
  }

  private openDialog(supplier: Supplier | null): void {
    const ref = this.modal.open<Supplier | null, SupplierInput>(SupplierFormDialogComponent, {
      data: supplier,
      header: supplier ? 'Editar proveedor' : 'Nuevo proveedor',
      width: '560px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      await this.globalLoading.run(async () => {
        try {
          if (supplier) {
            await this.supplierService.update(supplier.id, input);
            showToast('success', 'Proveedor actualizado', 3000);
          } else {
            await this.supplierService.create(input);
            showToast('success', 'Proveedor creado', 3000);
          }
          await this.load();
        } catch {
          showToast('error', 'No se pudo guardar el proveedor', 4000);
        }
      });
    });
  }

  async deactivate(supplier: Supplier): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Desactivar proveedor',
      text: `¿Desactivar al proveedor "${supplier.name}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Desactivar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.supplierService.remove(supplier.id);
      showToast('success', 'Proveedor desactivado', 3000);
      await this.load();
    } catch {
      showToast('error', 'No se pudo desactivar al proveedor', 4000);
    }
  }
}
