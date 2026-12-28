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

  it('incluye Mayoristas (/wholesale) con icono warehouse', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();

    const nav = fixture.componentInstance.navItems.find((n) => n.path === '/wholesale');
    expect(nav?.label).toBe('Mayoristas');
    expect(nav?.icon).toBe('warehouse');

    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.shell-sidenav nav.shell-nav a'));
    const link = links.find((l) => l.textContent?.trim() === 'Mayoristas');
    expect(link, 'falta el enlace Mayoristas en el sidebar').toBeTruthy();
    expect(link!.querySelector('svg[data-p-icon="warehouse"]')?.children.length).toBeGreaterThan(0);
  });

  it('incluye Estafadores (/scammers) después de Mayoristas con icono shield', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();

    const items = fixture.componentInstance.navItems;
    const nav = items.find((n) => n.path === '/scammers');
    expect(nav?.label).toBe('Estafadores');
    expect(nav?.icon).toBe('shield');
    expect(items.findIndex((n) => n.path === '/scammers')).toBe(
      items.findIndex((n) => n.path === '/wholesale') + 1,
    );

    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.shell-sidenav nav.shell-nav a'));
    const link = links.find((l) => l.textContent?.trim() === 'Estafadores');
    expect(link, 'falta el enlace Estafadores en el sidebar').toBeTruthy();
    expect(link!.querySelector('svg[data-p-icon="shield"]')?.children.length).toBeGreaterThan(0);
  });

  it('incluye Dashboard (/reports) primero con icono chart-bar', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();

    const items = fixture.componentInstance.navItems;
    const nav = items.find((n) => n.path === '/reports');
    expect(nav?.label).toBe('Dashboard');
    expect(nav?.icon).toBe('chart-bar');
    expect(items.findIndex((n) => n.path === '/reports')).toBe(0);

    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.shell-sidenav nav.shell-nav a'));
    expect(links[0]?.textContent?.trim()).toBe('Dashboard');
    const link = links.find((l) => l.textContent?.trim() === 'Dashboard');
    expect(link, 'falta el enlace Dashboard en el sidebar').toBeTruthy();
    expect(link!.querySelector('svg[data-p-icon="chart-bar"]')?.children.length).toBeGreaterThan(0);
  });
});
