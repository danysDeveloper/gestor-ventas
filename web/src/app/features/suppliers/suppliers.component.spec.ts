import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { SuppliersComponent } from './suppliers.component';
import { SupplierService } from './supplier.service';
import { ModalService } from '../../shared/ui/modal';

describe('SuppliersComponent', () => {
  let fixture: ComponentFixture<SuppliersComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SuppliersComponent],
      providers: [
        { provide: SupplierService, useValue: { list: () => Promise.resolve([]) } },
        {
          provide: ModalService,
          useValue: { open: () => ({ onClose: () => of(undefined) }) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SuppliersComponent);
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });
});
