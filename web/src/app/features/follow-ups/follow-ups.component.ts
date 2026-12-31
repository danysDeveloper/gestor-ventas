import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import { Trash } from '@primeicons/angular/trash';
import {
  FOLLOW_UP_KIND_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  FOLLOW_UP_STATUSES,
  formatFollowUpDate,
  isFollowUpStatus,
  isOverdue,
  matchesFollowUpQuery,
  sortFollowUps,
  type FollowUp,
  type FollowUpInput,
  type FollowUpStatus,
} from '../../core/follow-up';
import { toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import { LoadingService } from '../../shared/ui/loading';
import { ModalService } from '../../shared/ui/modal';
import { confirmAction, showToast } from '../../shared/ui/swal';
import {
  FollowUpFormDialogComponent,
  type FollowUpFormData,
} from './follow-up-form-dialog.component';
import { FollowUpService } from './follow-up.service';

type StatusFilter = 'todos' | FollowUpStatus;

/**
 * Sección «Seguimiento»: clientes a los que hay que volver a contactar
 * (postventa o encargo), con búsqueda, filtro por estado y CRUD.
 */
@Component({
  selector: 'app-follow-ups',
  imports: [NgClass, Pencil, Plus, Search, Trash],
  templateUrl: './follow-ups.component.html',
  styleUrl: './follow-ups.component.scss',
})
export class FollowUpsComponent implements OnInit {
  private readonly followUpService = inject(FollowUpService);
  private readonly modal = inject(ModalService);
  private readonly globalLoading = inject(LoadingService);
  private readonly route = inject(ActivatedRoute);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly followUps = signal<FollowUp[]>([]);
  readonly query = signal('');
  readonly statusFilter = signal<StatusFilter>('todos');
  /** Seguimiento cuyo estado se está guardando (null si no hay actualización activa). */
  readonly savingStatusId = signal<string | null>(null);
  /** Ids de encargos a mostrar cuando se entra desde el aviso de producto nuevo. */
  readonly idsFilter = signal<Set<string>>(new Set());

  readonly today = toIsoDate(new Date());
  readonly displayedColumns = [
    'customer',
    'phone',
    'kind',
    'subject',
    'note',
    'status',
    'nextContact',
    'actions',
  ];
  readonly statusOptions: { key: StatusFilter; label: string }[] = [
    { key: 'todos', label: 'Todos' },
    ...FOLLOW_UP_STATUSES.map((status) => ({
      key: status,
      label: FOLLOW_UP_STATUS_LABELS[status],
    })),
  ];
  readonly statuses = FOLLOW_UP_STATUSES;
  readonly kindLabels = FOLLOW_UP_KIND_LABELS;
  readonly statusLabels = FOLLOW_UP_STATUS_LABELS;
  readonly formatDate = formatFollowUpDate;
  readonly isOverdue = isOverdue;

  readonly filtered = computed(() => {
    const filter = this.statusFilter();
    const ids = this.idsFilter();
    return sortFollowUps(
      this.followUps().filter(
        (f) =>
            (ids.size === 0 || ids.has(f.id)) &&
          (filter === 'todos' || f.status === filter) &&
          matchesFollowUpQuery(f, this.query()),
      ),
    );
  });

  ngOnInit(): void {
    const ids = (this.route.snapshot.queryParamMap.get('ids') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (ids.length > 0) this.idsFilter.set(new Set(ids));
    void this.cargar();
  }

  clearIdsFilter(): void {
    this.idsFilter.set(new Set());
  }

  async cargar(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.followUps.set(await this.followUpService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar los seguimientos.');
    } finally {
      this.loading.set(false);
    }
  }

  nuevoSeguimiento(): void {
    this.openDialog(null);
  }

  editar(followUp: FollowUp): void {
    this.openDialog(followUp);
  }

  private openDialog(followUp: FollowUp | null): void {
    const ref = this.modal.open<FollowUpFormData, FollowUpInput>(FollowUpFormDialogComponent, {
      data: { followUp },
      header: followUp ? 'Editar seguimiento' : 'Nuevo seguimiento',
      width: '560px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      await this.globalLoading.run(async () => {
        try {
          if (followUp) {
            await this.followUpService.update(followUp.id, input);
            showToast('success', 'Seguimiento actualizado', 3000);
          } else {
            await this.followUpService.create(input);
            showToast('success', 'Seguimiento creado', 3000);
          }
          await this.cargar();
        } catch {
          showToast('error', 'No se pudo guardar el seguimiento', 4000);
        }
      });
    });
  }

  /** Guarda el estado elegido y actualiza la fila sin recargar toda la tabla. */
  async changeStatus(followUp: FollowUp, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const next = select.value;
    if (next === followUp.status) return;
    if (this.savingStatusId() !== null || !isFollowUpStatus(next)) {
      select.value = followUp.status;
      return;
    }

    this.savingStatusId.set(followUp.id);
    try {
      await this.followUpService.updateStatus(followUp.id, next);
      this.followUps.update((list) =>
        list.map((item) => (item.id === followUp.id ? { ...item, status: next } : item)),
      );
      showToast('success', 'Estado actualizado', 3000);
    } catch {
      select.value = followUp.status;
      showToast('error', 'No se pudo actualizar el estado', 4000);
    } finally {
      this.savingStatusId.set(null);
    }
  }

  async eliminar(followUp: FollowUp): Promise<void> {
    const confirmed = await confirmAction({
      title: '¿Eliminar seguimiento?',
      text: `¿Eliminar el seguimiento de "${followUp.customerName}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmed) return;
    try {
      await this.followUpService.remove(followUp.id);
      showToast('success', 'Seguimiento eliminado', 3000);
      await this.cargar();
    } catch {
      showToast('error', 'No se pudo eliminar el seguimiento', 4000);
    }
  }
}
