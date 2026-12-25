import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { DateValueAccessorDirective } from './date-value-accessor.directive';

@Component({
  selector: 'ui-test-date-host',
  imports: [FormsModule, DateValueAccessorDirective],
  template: '<input type="date" [(ngModel)]="value" />',
})
class TestDateHostComponent {
  value: Date | string | null = null;
}

describe('DateValueAccessorDirective', () => {
  let fixture: ComponentFixture<TestDateHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestDateHostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(TestDateHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => TestBed.resetTestingModule());

  function input(): HTMLInputElement {
    return fixture.nativeElement.querySelector('input');
  }

  it('escribe un Date como yyyy-MM-dd local en el input', async () => {
    fixture.componentInstance.value = new Date(2026, 11, 24); // 24/12/2026, hora local
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input().value).toBe('2026-12-24');
  });

  it('escribe un string yyyy-MM-dd tal cual (formato de la base de datos)', async () => {
    fixture.componentInstance.value = '2026-12-19';
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input().value).toBe('2026-12-19');
  });

  it('escribe null como valor vacío', async () => {
    fixture.componentInstance.value = new Date(2026, 11, 24);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.value = null;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input().value).toBe('');
  });

  it('un cambio del input actualiza el modelo con un Date local', async () => {
    input().value = '2026-12-24';
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    const value = fixture.componentInstance.value as Date;
    expect(value instanceof Date).toBe(true);
    expect(value.getFullYear()).toBe(2026);
    expect(value.getMonth()).toBe(11);
    expect(value.getDate()).toBe(24);
  });
});
