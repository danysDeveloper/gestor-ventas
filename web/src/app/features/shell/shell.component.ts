import { Component, DestroyRef, HostListener, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Bars } from '@primeicons/angular/bars';
import { Box } from '@primeicons/angular/box';
import { ChartBar } from '@primeicons/angular/chart-bar';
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
    Box,
    ChartBar,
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

  readonly mobileMenuOpen = signal(false);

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
    // { path: '/expenses', label: 'Gastos', icon: 'receipt' },
  ];

  ngOnInit(): void {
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

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.mobileMenuOpen.set(false);
  }

  async onLogout(): Promise<void> {
    await this.auth.signOut();
  }
}
