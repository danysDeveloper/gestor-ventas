import { Component, signal } from '@angular/core';
import { WholesaleOffersComponent } from './offers/wholesale-offers.component';
import { WholesaleSalesComponent } from './sales/wholesale-sales.component';
import { ImportReservationsComponent } from './imports/import-reservations.component';

export type WholesaleTab = 'catalog' | 'sales' | 'imports';

interface TabDef {
  id: WholesaleTab;
  label: string;
}

/**
 * Sección Mayoristas: catálogo de ofertas, ventas mayoristas normales y
 * reservas de importación (T10–T12).
 */
@Component({
  selector: 'app-wholesale',
  imports: [WholesaleOffersComponent, WholesaleSalesComponent, ImportReservationsComponent],
  templateUrl: './wholesale.component.html',
  styleUrl: './wholesale.component.scss',
})
export class WholesaleComponent {
  readonly tab = signal<WholesaleTab>('catalog');

  protected readonly tabs: TabDef[] = [
    { id: 'catalog', label: 'Catálogo' },
    { id: 'sales', label: 'Ventas mayoristas' },
    { id: 'imports', label: 'Importaciones' },
  ];
}
