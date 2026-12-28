import { routes } from './app.routes';
import { WholesaleComponent } from './features/wholesale/wholesale.component';
import { WholesaleOrderDetailComponent } from './features/wholesale/sales/wholesale-order-detail.component';
import { ImportReservationDetailComponent } from './features/wholesale/imports/import-reservation-detail.component';

describe('app.routes', () => {
  it('redirige la raíz a reports (Dashboard) y titula la ruta como Dashboard', () => {
    const shell = routes.find((r) => r.path === '');
    const root = shell!.children!.find((child) => child.path === '');
    expect(root!.redirectTo).toBe('reports');

    const reports = shell!.children!.find((child) => child.path === 'reports');
    expect(reports!.title).toBe('Dashboard — Gestor de Ventas');
  });

  it('registra la ruta hija wholesale con el título Productos mayoristas', () => {
    const shell = routes.find((r) => r.path === '');
    expect(shell?.children).toBeDefined();

    const wholesale = shell!.children!.find((child) => child.path === 'wholesale');
    expect(wholesale).toBeDefined();
    expect(wholesale!.component).toBe(WholesaleComponent);
    expect(wholesale!.title).toBe('Productos mayoristas — Gestor de Ventas');
  });

  it('registra la ruta hija wholesale/sales/:id con el detalle de venta mayorista', () => {
    const shell = routes.find((r) => r.path === '');
    const detail = shell!.children!.find((child) => child.path === 'wholesale/sales/:id');
    expect(detail).toBeDefined();
    expect(detail!.component).toBe(WholesaleOrderDetailComponent);
    expect(detail!.title).toBe('Detalle de venta mayorista — Gestor de Ventas');
  });

  it('registra la ruta hija wholesale/imports/:id con el detalle de reserva de importación', () => {
    const shell = routes.find((r) => r.path === '');
    const detail = shell!.children!.find((child) => child.path === 'wholesale/imports/:id');
    expect(detail).toBeDefined();
    expect(detail!.component).toBe(ImportReservationDetailComponent);
    expect(detail!.title).toBe('Detalle de reserva de importación — Gestor de Ventas');
  });
});
