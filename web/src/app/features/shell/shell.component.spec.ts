import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { ShellComponent } from './shell.component';

describe('ShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of(null), signOut: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('renderiza el icono de todos los elementos del sidebar, incluido Pedidos', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.shell-sidenav nav.shell-nav a'));
    expect(links.length).toBeGreaterThan(0);

    for (const link of links) {
      const label = link.textContent?.trim();
      const icon = link.querySelector('svg.nav-icon');
      expect(icon, `falta el icono de "${label}"`).toBeTruthy();
      expect(icon!.children.length, `el icono de "${label}" está vacío`).toBeGreaterThan(0);
    }

    const pedidos = links.find((link) => link.textContent?.includes('Pedidos'));
    expect(pedidos?.querySelector('svg[data-p-icon="receipt"]')?.children.length).toBeGreaterThan(0);
  });
});
