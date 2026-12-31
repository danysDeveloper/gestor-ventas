import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import type { AppNotification } from '../../core/notification';
import { NotificationService } from '../notifications/notification.service';
import { ShellComponent } from './shell.component';

const dueNotification: AppNotification = {
  id: 'follow-up:f1',
  type: 'follow-up',
  title: 'María López',
  detail: 'Postventa · Camiseta',
  dateLabel: 'Hoy',
  overdue: false,
  link: '/follow-ups',
};

describe('ShellComponent', () => {
  const listDue = vi.fn();

  beforeEach(async () => {
    listDue.mockReset();
    listDue.mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of(null), signOut: vi.fn() } },
        { provide: NotificationService, useValue: { listDue } },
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

  it('incluye Seguimiento (/follow-ups) justo después de Finanzas con icono calendar-clock', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();

    const items = fixture.componentInstance.navItems;
    const nav = items.find((n) => n.path === '/follow-ups');
    expect(nav?.label).toBe('Seguimiento');
    expect(nav?.icon).toBe('calendar-clock');
    expect(items.findIndex((n) => n.path === '/follow-ups')).toBe(
      items.findIndex((n) => n.path === '/finance') + 1,
    );

    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.shell-sidenav nav.shell-nav a'));
    const link = links.find((l) => l.textContent?.trim() === 'Seguimiento');
    expect(link, 'falta el enlace Seguimiento en el sidebar').toBeTruthy();
    expect(
      link!.querySelector('svg[data-p-icon="calendar-clock"]')?.children.length,
    ).toBeGreaterThan(0);
  });

  it('incluye Configuración (/settings) en el sidebar', () => {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
    const items = fixture.componentInstance.navItems;
    expect(items.find((n) => n.path === '/settings')?.label).toBe('Configuración');
  });

  it('abre las notificaciones y el menú de usuario con su menú', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of({ email: 'ana@mail.com' }), signOut: vi.fn() } },
        { provide: NotificationService, useValue: { listDue } },
      ],
    });
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const bell = el.querySelector<HTMLButtonElement>('button[aria-label="Notificaciones"]')!;
    bell.click();
    fixture.detectChanges();
    expect(el.querySelector('.notifications-panel')?.textContent).toContain('No hay notificaciones');

    const avatar = el.querySelector<HTMLButtonElement>('.user-avatar-btn')!;
    expect(avatar.textContent?.trim()).toBe('A');
    avatar.click();
    fixture.detectChanges();
    expect(el.querySelector('.notifications-panel')).toBeNull();
    const menu = el.querySelector('.user-menu')!;
    expect(menu.textContent).toContain('ana@mail.com');
    expect(menu.textContent).toContain('Configuración');
    expect(menu.textContent).toContain('Cerrar sesión');
  });

  it('muestra en la campana los seguimientos del día y navega a Seguimiento', async () => {
    listDue.mockResolvedValue([dueNotification]);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user$: of({ email: 'ana@mail.com' }), signOut: vi.fn() } },
        { provide: NotificationService, useValue: { listDue } },
      ],
    });
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const bell = el.querySelector<HTMLButtonElement>('button[title="Notificaciones"]')!;
    expect(bell.getAttribute('aria-label')).toBe('Notificaciones (1)');
    expect(bell.querySelector('.notification-badge')?.textContent?.trim()).toBe('1');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    bell.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const panel = el.querySelector('.notifications-panel')!;
    expect(panel.textContent).toContain('María López');
    expect(panel.textContent).toContain('Postventa · Camiseta');
    expect(panel.textContent).toContain('Hoy');
    expect(panel.textContent).not.toContain('No hay notificaciones');

    panel.querySelector<HTMLButtonElement>('.notification-item')!.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith('/follow-ups');
    expect(el.querySelector('.notifications-panel')).toBeNull();
  });
});
