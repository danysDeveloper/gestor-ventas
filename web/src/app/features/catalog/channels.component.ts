import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Pencil } from '@primeicons/angular/pencil';
import { Plus } from '@primeicons/angular/plus';
import { Search } from '@primeicons/angular/search';
import { Trash } from '@primeicons/angular/trash';
import type { Channel, ChannelInput } from '../../core/models/channel.model';
import { isUniqueViolation } from '../../core/db-errors';
import { ModalService } from '../../shared/ui/modal';
import { ToastService } from '../../shared/ui/toast';
import { ChannelsService } from './channels.service';
import { ChannelsFormDialogComponent } from './channels-form-dialog.component';

@Component({
  selector: 'app-channels',
  imports: [Pencil, Plus, Search, Trash],
  templateUrl: './channels.component.html',
  styleUrl: './channels.component.scss',
})
export class ChannelsComponent implements OnInit {
  private readonly channelsService = inject(ChannelsService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly search = signal('');
  private readonly channels = signal<Channel[]>([]);

  readonly displayedColumns = ['name', 'notes', 'active', 'actions'];
  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const all = this.channels();
    if (!q) return all;
    return all.filter((c) =>
      [c.name, c.notes].filter(Boolean).some((v) => v!.toLowerCase().includes(q)),
    );
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      this.channels.set(await this.channelsService.list());
    } catch {
      this.errorMessage.set('No se pudieron cargar los canales.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.openDialog(null);
  }

  openEdit(channel: Channel): void {
    this.openDialog(channel);
  }

  private openDialog(channel: Channel | null): void {
    const ref = this.modal.open<Channel | null, ChannelInput>(ChannelsFormDialogComponent, {
      data: channel,
      header: channel ? 'Editar canal' : 'Nuevo canal',
      width: '480px',
    });
    ref.onClose.subscribe(async (input) => {
      if (!input) return;
      try {
        if (channel) {
          await this.channelsService.update(channel.id, input);
          this.toast.add({
            severity: 'success',
            summary: 'Canal actualizado',
            life: 3000,
          });
        } else {
          await this.channelsService.create(input);
          this.toast.add({
            severity: 'success',
            summary: 'Canal creado',
            life: 3000,
          });
        }
        await this.load();
      } catch (e) {
        const msg = isUniqueViolation(e)
          ? 'Ya existe un canal con ese nombre.'
          : 'No se pudo guardar el canal';
        this.toast.add({
          severity: 'error',
          summary: msg,
          life: 5000,
        });
      }
    });
  }

  async deactivate(channel: Channel): Promise<void> {
    if (!confirm(`¿Eliminar el canal "${channel.name}"?`)) return;
    try {
      await this.channelsService.remove(channel.id);
      this.toast.add({
        severity: 'success',
        summary: 'Canal eliminado',
        life: 3000,
      });
      await this.load();
    } catch {
      this.toast.add({
        severity: 'error',
        summary: 'No se pudo eliminar el canal',
        life: 4000,
      });
    }
  }
}
