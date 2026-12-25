import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ToastService } from './toast';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    service = TestBed.inject(ToastService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('add registra el aviso con id, severidad y life por defecto', () => {
    service.add({ severity: 'success', summary: 'Cliente creado' });
    const messages = service.messages();
    expect(messages.length).toBe(1);
    expect(messages[0].summary).toBe('Cliente creado');
    expect(messages[0].severity).toBe('success');
    expect(messages[0].life).toBe(3000);
    expect(messages[0].id).toBeGreaterThan(0);
  });

  it('el aviso desaparece al vencer su life', () => {
    service.add({ severity: 'error', summary: 'Error', life: 4000 });
    expect(service.messages().length).toBe(1);
    vi.advanceTimersByTime(4000);
    expect(service.messages().length).toBe(0);
  });

  it('dismiss quita solo el aviso indicado', () => {
    service.add({ severity: 'success', summary: 'uno' });
    service.add({ severity: 'error', summary: 'dos' });
    const id = service.messages()[0].id;
    service.dismiss(id);
    const rest = service.messages();
    expect(rest.length).toBe(1);
    expect(rest[0].summary).toBe('dos');
  });
});
