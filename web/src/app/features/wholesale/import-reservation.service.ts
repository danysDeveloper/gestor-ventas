import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase.client';
import {
  canTransitionReservation,
  computeImportReservation,
  isCustomerImportEligible,
} from '../../core/wholesale';
import { CustomerService } from '../customers/customer.service';
import { WholesaleOfferService } from './wholesale-offer.service';
import { mapImportReservation } from '../../core/models/wholesale.model';
import type {
  ImportReservation,
  ImportReservationInput,
  ImportReservationRow,
} from '../../core/models/wholesale.model';
import type { ImportReservationStatus } from '../../core/models/wholesale.model';

/**
 * Capa de datos de reservas de importación (MIPYME con permiso de importación,
 * de un cliente con una oferta de importación activa).
 */
@Injectable({ providedIn: 'root' })
export class ImportReservationService {
  constructor(
    private readonly customers: CustomerService,
    private readonly offers: WholesaleOfferService,
  ) {}

  private readonly table = () => supabase.from('import_reservations');
  private readonly commissions = () => supabase.from('commissions');

  /** Reservas ordenadas por fecha desc. */
  async list(): Promise<ImportReservation[]> {
    const { data, error } = await this.table()
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return ((data ?? []) as ImportReservationRow[]).map(mapImportReservation);
  }

  /** Reserva por id. */
  async get(id: string): Promise<ImportReservation | null> {
    const { data, error } = await this.table()
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return mapImportReservation(data as ImportReservationRow);
  }

  /**
   * Crea una reserva (`reserved`) con sus montos calculados y una
   * comisión `pending` por la reserva (origen `import`).
   */
  async create(input: ImportReservationInput): Promise<ImportReservation> {
    const customer = await this.customers.get(input.customerId);
    if (!customer || !isCustomerImportEligible(customer)) {
      throw new Error('El cliente debe ser MIPYME y tener permiso de importación');
    }
    const offer = await this.offers.get(input.offerId);
    if (!offer || offer.kind !== 'import' || offer.status !== 'active' || offer.deletedAt) {
      throw new Error('Oferta de importación no disponible');
    }
    const calc = computeImportReservation(offer, input.containers, input.currency);

    const payload: Record<string, unknown> = {
      customer_id: input.customerId,
      customer_name: customer.name,
      offer_id: input.offerId,
      offer_name: offer.name,
      status: 'reserved',
      currency: input.currency,
      containers: input.containers,
      unit_price: calc.unitPrice,
      total: calc.total,
      reserve_amount: calc.reserveAmount,
      balance_amount: calc.balanceAmount,
      reserve_paid_at: null,
      balance_paid_at: null,
    };
    const { data: row, error } = await this.table()
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;
    if (!row) throw new Error('No se pudo crear la reserva');
    const reservation = mapImportReservation(row as ImportReservationRow);

    const { error: commError } = await this.commissions().insert([
      {
        source: 'import',
        import_reservation_id: reservation.id,
        amount: calc.commissionAmount,
        currency: calc.commissionCurrency,
        status: 'pending',
      },
    ]);
    if (commError) {
      console.error('Reserva creada sin comisión (fallo parcial):', reservation.id, commError);
      throw commError;
    }

    return reservation;
  }

  /**
   * Transiciona el estado de la reserva validando
   * IMPORT_RESERVATION_TRANSITIONS; al cancelar, la comisión debe estar
   * sin liquidar.
   */
  async updateStatus(
    id: string,
    status: ImportReservationStatus,
  ): Promise<ImportReservation> {
    const current = await this.get(id);
    if (!current) throw new Error('Reserva no encontrada');
    if (!canTransitionReservation(current.status, status)) {
      throw new Error(`Transición inválida: ${current.status} → ${status}`);
    }
    if (status === 'cancelled') {
      const { data, error } = await this.commissions()
        .select('*')
        .eq('import_reservation_id', id);
      if (error) throw error;
      if ((data ?? []).some((row) => row.status === 'settled')) {
        throw new Error(
          'No se puede cancelar: la comisión ya está cobrada. Desmárcala primero.',
        );
      }
    }
    const { data, error } = await this.table()
      .update({ status })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    if (!data) throw new Error('Reserva no encontrada');
    return mapImportReservation(data as ImportReservationRow);
  }

  /** Marca `reserve_paid_at` (fecha 'YYYY-MM-DD' o `null`). */
  async setReservePaidDate(id: string, date: string | null): Promise<ImportReservation> {
    this.assertIsoDate(date);
    const { data, error } = await this.table()
      .update({ reserve_paid_at: date, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    if (!data) throw new Error('Reserva no encontrada');
    return mapImportReservation(data as ImportReservationRow);
  }

  /** Marca `balance_paid_at` (fecha 'YYYY-MM-DD' o `null`). */
  async setBalancePaidDate(id: string, date: string | null): Promise<ImportReservation> {
    this.assertIsoDate(date);
    const { data, error } = await this.table()
      .update({ balance_paid_at: date, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    if (!data) throw new Error('Reserva no encontrada');
    return mapImportReservation(data as ImportReservationRow);
  }

  private assertIsoDate(date: string | null): void {
    if (date === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('La fecha debe estar en formato YYYY-MM-DD');
    }
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      throw new Error('La fecha no es válida');
    }
  }
}
