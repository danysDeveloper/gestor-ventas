import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { FollowUpInput } from '../../core/follow-up';
import type { Customer } from '../../core/models/customer.model';
import { ModalService } from '../../shared/ui/modal';
import { FollowUpFormDialogComponent } from '../follow-ups/follow-up-form-dialog.component';
import { FollowUpService } from '../follow-ups/follow-up.service';
import { CustomerService } from './customer.service';
import { CustomersComponent } from './customers.component';

const { fireMock } = vi.hoisted(() => ({ fireMock: vi.fn() }));

vi.mock('sweetalert2/dist/sweetalert2.esm.all.js', () => ({
  default: { fire: fireMock },
}));

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const ana: Customer = {
  id: 'c-1',
  name: 'Ana Torres',
  phone: '+53 7777-1111',
  isMipyme: false,
  hasImportPermit: false,
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
};

describe('CustomersComponent — crear seguimiento', () => {
  let fixture: ComponentFixture<CustomersComponent>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  let createSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    fireMock.mockReset();
    vi.spyOn(CustomerService.prototype, 'list').mockResolvedValue([ana]);
    createSpy = vi.spyOn(FollowUpService.prototype, 'create').mockResolvedValue({
      id: 'f-1',
      customerName: 'Ana Torres',
      kind: 'encargo',
      status: 'pendiente',
      createdAt: 'c',
      updatedAt: 'u',
    });
    openSpy = vi
      .spyOn(ModalService.prototype, 'open')
      .mockReturnValue({ onClose: of(undefined) } as never);

    await TestBed.configureTestingModule({
      imports: [CustomersComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(CustomersComponent);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('la acción por cliente abre el diálogo precargado con cliente, teléfono y tipo Encargo', async () => {
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const button = el.querySelector(
      'button[aria-label="Crear seguimiento para Ana Torres"]',
    ) as HTMLButtonElement;
    expect(button).toBeTruthy();

    const input: FollowUpInput = {
      customerId: 'c-1',
      customerName: 'Ana Torres',
      phone: '+53 7777-1111',
      kind: 'encargo',
      status: 'pendiente',
    };
    openSpy.mockReturnValue({ onClose: of(input) } as never);

    button.click();

    expect(openSpy).toHaveBeenCalledWith(
      FollowUpFormDialogComponent,
      expect.objectContaining({
        header: 'Nuevo seguimiento',
        data: {
          followUp: null,
          prefill: {
            customerId: 'c-1',
            customerName: 'Ana Torres',
            phone: '+53 7777-1111',
            kind: 'encargo',
          },
        },
      }),
    );

    await flush();
    expect(createSpy).toHaveBeenCalledWith(input);
    expect(fireMock).toHaveBeenCalledWith(expect.objectContaining({ toast: true, icon: 'success' }));
  });
});
