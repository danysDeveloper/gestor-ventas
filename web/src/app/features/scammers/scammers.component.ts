import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import { Trash } from '@primeicons/angular/trash';
import {
  formatReportedDate,
  matchesScammerQuery,
  type Scammer,
  type ScammerInput,
} from '../../core/scammer';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
import { ScammerFormDialogComponent } from './scammer-form-dialog.component';
import { ScammerService } from './scammer.service';

/**
 * Sección privada «Estafadores»: lista de personas reportadas por
 * proveedores con búsqueda en vivo (nombre, teléfono, dirección o quién
 * reportó), alta/edición mediante diálogo y borrado lógico confirmado.
 */
@Component({
  selector: 'app-scammers',
  imports: [Pencil, Plus, Search, Trash],
  templateUrl: './scammers.component.html',
  styleUrl: './scammers.component.scss',
})
export class ScammersComponent implements OnInit {
  private readonly scammerService = inject(ScammerService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly scammers = signal<Scammer[]>([]);
  readonly query = signal('');

  readonly displayedColumns = ['name', 'phones', 'address', 'reportedBy', 'details', 'reportedAt', 'actions'];
  readonly filtered = computed(() =>
    this.scammers().filter((s) => matchesScammerQuery(s, this.query())),
  );
  readonly formatDate = formatReportedDate;

  ngOnInit(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.scammers.set(await this.scammerService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar los reportes.');
    } finally {
      this.loading.set(false);
    }
  }

  nuevoReporte(): void {
    this.openDialog(null);
  }

  editar(scammer: Scammer): void {
    this.openDialog(scammer);
  }

  private openDialog(scammer: Scammer | null): void {
    const ref = this.modal.open<Scammer | null, ScammerInput>(ScammerFormDialogComponent, {
      data: scammer,
      header: scammer ? 'Editar reporte' : 'Nuevo reporte',
      width: '640px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      await this.globalLoading.run(async () => {
        try {
          if (scammer) {
            await this.scammerService.update(scammer.id, input);
            showToast('success', 'Reporte actualizado', 3000);
          } else {
            await this.scammerService.create(input);
            showToast('success', 'Reporte creado', 3000);
          }
          await this.cargar();
        } catch {
          showToast('error', 'No se pudo guardar el reporte', 4000);
        }
      });
    });
  }

  async eliminar(scammer: Scammer): Promise<void> {
    const confirmed = await confirmAction({
      title: '¿Eliminar reporte?',
      text: `¿Eliminar el reporte de "${scammer.name}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.scammerService.remove(scammer.id);
      showToast('success', 'Reporte eliminado', 3000);
      await this.cargar();
    } catch {
      showToast('error', 'No se pudo eliminar el reporte', 4000);
    }
  }
}
