import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { LoginComponent } from './features/auth/login/login.component';
import { ShellComponent } from './features/shell/shell.component';
import { SuppliersComponent } from './features/suppliers/suppliers.component';
import { ProductsComponent } from './features/products/products.component';
import { ProductDetailComponent } from './features/products/product-detail.component';
import { ChannelsComponent } from './features/catalog/channels.component';
import { CustomersComponent } from './features/customers/customers.component';
import { OrdersComponent } from './features/orders/orders.component';
import { OrderDetailComponent } from './features/orders/order-detail.component';
import { CommissionsComponent } from './features/commissions/commissions.component';
// import { ExpensesComponent } from './features/expenses/expenses.component';
import { FinanceComponent } from './features/finance/finance.component';
import { ReportsComponent } from './features/reports/reports.component';
import { WholesaleComponent } from './features/wholesale/wholesale.component';
import { WholesaleOrderDetailComponent } from './features/wholesale/sales/wholesale-order-detail.component';
import { ImportReservationDetailComponent } from './features/wholesale/imports/import-reservation-detail.component';
import { ScammersComponent } from './features/scammers/scammers.component';
import { SettingsComponent } from './features/settings/settings.component';
import { FollowUpsComponent } from './features/follow-ups/follow-ups.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'reports' },
      {
        path: 'products',
        component: ProductsComponent,
        title: 'Productos — Gestor de Ventas',
      },
      {
        path: 'products/:id',
        component: ProductDetailComponent,
        title: 'Detalle de producto — Gestor de Ventas',
      },
      {
        path: 'channels',
        component: ChannelsComponent,
        title: 'Canales — Gestor de Ventas',
      },
      {
        path: 'suppliers',
        component: SuppliersComponent,
        title: 'Proveedores — Gestor de Ventas',
      },
      {
        path: 'customers',
        component: CustomersComponent,
        title: 'Clientes — Gestor de Ventas',
      },
      {
        path: 'orders',
        component: OrdersComponent,
        title: 'Pedidos — Gestor de Ventas',
      },
      {
        path: 'orders/:id',
        component: OrderDetailComponent,
        title: 'Detalle de pedido — Gestor de Ventas',
      },
      {
        path: 'wholesale',
        component: WholesaleComponent,
        title: 'Productos mayoristas — Gestor de Ventas',
      },
      {
        path: 'wholesale/sales/:id',
        component: WholesaleOrderDetailComponent,
        title: 'Detalle de venta mayorista — Gestor de Ventas',
      },
      {
        path: 'wholesale/imports/:id',
        component: ImportReservationDetailComponent,
        title: 'Detalle de reserva de importación — Gestor de Ventas',
      },
      {
        path: 'scammers',
        component: ScammersComponent,
        title: 'Estafadores — Gestor de Ventas',
      },
      {
        path: 'commissions',
        component: CommissionsComponent,
        title: 'Comisiones — Gestor de Ventas',
      },
      // {
      //   path: 'expenses',
      //   component: ExpensesComponent,
      //   title: 'Gastos — Gestor de Ventas',
      // },
      {
        path: 'reports',
        component: ReportsComponent,
        title: 'Dashboard — Gestor de Ventas',
      },
      {
        path: 'finance',
        component: FinanceComponent,
        title: 'Finanzas — Gestor de Ventas',
      },
      {
        path: 'follow-ups',
        component: FollowUpsComponent,
        title: 'Seguimiento — Gestor de Ventas',
      },
      {
        path: 'settings',
        component: SettingsComponent,
        title: 'Configuración — Gestor de Ventas',
      },
      { path: '**', redirectTo: 'reports' },
    ],
  },
  { path: '**', redirectTo: '' },
];
