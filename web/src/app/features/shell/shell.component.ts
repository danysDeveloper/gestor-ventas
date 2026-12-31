import { Component, DestroyRef, HostListener, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Bars } from '@primeicons/angular/bars';
import { Bell } from '@primeicons/angular/bell';
import { Box } from '@primeicons/angular/box';
import { CalendarClock } from '@primeicons/angular/calendar-clock';
import { ChartBar } from '@primeicons/angular/chart-bar';
import { Cog } from '@primeicons/angular/cog';
import { MoneyBill } from '@primeicons/angular/money-bill';
import { Receipt } from '@primeicons/angular/receipt';
import { Shield } from '@primeicons/angular/shield';
import { Shop } from '@primeicons/angular/shop';
import { SignOut } from '@primeicons/angular/sign-out';
import { Tag } from '@primeicons/angular/tag';
import { Truck } from '@primeicons/angular/truck';
import { Users } from '@primeicons/angular/users';
import { Wallet } from '@primeicons/angular/wallet';
import { Warehouse } from '@primeicons/angular/warehouse';
import { AuthService } from '../../core/auth.service';
import type { AppNotification } from '../../core/notification';
import { toIsoDate } from '../../shared/ui/date-value-accessor.directive';
import { NotificationService } from '../notifications/notification.service';

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

/** Bajo este ancho el sidebar se oculta y el menú se abre como drawer. */
const MOBILE_QUERY = '(max-width: 959px)';

@Component({
  selector: 'app-shell',
  imports: [
    AsyncPipe,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    Bars,
    Bell,
    Box,
    CalendarClock,
    ChartBar,
    Cog,
    MoneyBill,
    Receipt,
    Shield,
    Shop,
    SignOut,
    Tag,
    Truck,
    Users,
    Wallet,
    Warehouse,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notificationService = inject(NotificationService);

  readonly mobileMenuOpen = signal(false);
  readonly userMenuOpen = signal(false);
  readonly notificationsOpen = signal(false);
  readonly notifications = signal<AppNotification[]>([]);

  readonly navItems: NavItem[] = [
    { path: '/reports', label: 'Dashboard', icon: 'chart-bar' },
    { path: '/products', label: 'Productos', icon: 'box' },
    { path: '/suppliers', label: 'Proveedores', icon: 'truck' },
    { path: '/channels', label: 'Canales', icon: 'tag' },
    { path: '/customers', label: 'Clientes', icon: 'users' },
    { path: '/orders', label: 'Pedidos', icon: 'receipt' },
    { path: '/wholesale', label: 'Mayoristas', icon: 'warehouse' },
    { path: '/scammers', label: 'Estafadores', icon: 'shield' },
    { path: '/commissions', label: 'Comisiones', icon: 'money-bill' },
    { path: '/finance', label: 'Finanzas', icon: 'wallet' },
    { path: '/follow-ups', label: 'Seguimiento', icon: 'calendar-clock' },
    { path: '/settings', label: 'Configuración', icon: 'cog' },
    // { path: '/expenses', label: 'Gastos', icon: 'receipt' },
  ];

  ngOnInit(): void {
    void this.loadNotifications();

    // En móvil el drawer se cierra solo tras cada navegación.
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (!window.matchMedia(MOBILE_QUERY).matches) return;
        this.mobileMenuOpen.set(false);
      });
  }

  toggleSidenav(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  /** Cierra el drawer móvil (no-op en escritorio, donde está oculto por CSS). */
  onNavClick(): void {
    if (window.matchMedia(MOBILE_QUERY).matches) this.mobileMenuOpen.set(false);
  }

  toggleUserMenu(): void {
    this.notificationsOpen.set(false);
    this.userMenuOpen.update((open) => !open);
  }

  toggleNotifications(): void {
    this.userMenuOpen.set(false);
    const open = !this.notificationsOpen();
    this.notificationsOpen.set(open);
    if (open) void this.loadNotifications();
  }

  /** Carga las notificaciones; si falla, la campana queda sin elementos. */
  async loadNotifications(): Promise<void> {
    try {
      this.notifications.set(
        await this.notificationService.listDue(toIsoDate(new Date())),
      );
    } catch {
      // Sin conexión o error temporal: no romper la barra superior.
    }
  }

  openNotification(notification: AppNotification): void {
    this.notificationsOpen.set(false);
    void this.router.navigateByUrl(notification.link);
  }

  /** Al volver a la pestaña se refrescan las notificaciones del día. */
  @HostListener('window:focus')
  onWindowFocus(): void {
    void this.loadNotifications();
  }

  /** Inicial del email para el avatar circular. */
  userInitial(email: string | undefined): string {
    return (email?.trim().charAt(0) ?? '?').toUpperCase();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.mobileMenuOpen.set(false);
    this.userMenuOpen.set(false);
    this.notificationsOpen.set(false);
  }

  /** Cierra los menús de la barra al hacer clic fuera de ellos. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    const target = event.target as Element | null;
    if (target?.closest?.('.toolbar-menu')) return;
    this.userMenuOpen.set(false);
    this.notificationsOpen.set(false);
  }

  async onLogout(): Promise<void> {
    this.userMenuOpen.set(false);
    await this.auth.signOut();
  }
}
