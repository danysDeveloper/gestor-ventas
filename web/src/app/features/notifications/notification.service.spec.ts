import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { FollowUp } from '../../core/follow-up';
import { FollowUpService } from '../follow-ups/follow-up.service';
import { NotificationService } from './notification.service';

const aFollowUp = (over: Partial<FollowUp> = {}): FollowUp => ({
  id: 'f1',
  customerName: 'María López',
  kind: 'postventa',
  status: 'pendiente',
  nextContactDate: '2027-01-05',
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
  ...over,
});

describe('NotificationService', () => {
  const list = vi.fn();

  beforeEach(() => {
    list.mockReset();
    TestBed.configureTestingModule({
      providers: [
        NotificationService,
        { provide: FollowUpService, useValue: { list } },
      ],
    });
  });

  it('convierte los seguimientos que tocan hoy o están vencidos', async () => {
    list.mockResolvedValue([
      aFollowUp({ id: 'hoy', nextContactDate: '2027-01-05' }),
      aFollowUp({ id: 'futuro', nextContactDate: '2027-01-06' }),
    ]);

    const result = await TestBed.inject(NotificationService).listDue('2027-01-05');

    expect(list).toHaveBeenCalledOnce();
    expect(result.map((n) => n.id)).toEqual(['follow-up:hoy']);
  });
});
