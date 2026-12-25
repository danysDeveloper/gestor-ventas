import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  canTransition,
} from './order-state';
import type { OrderStatus } from './models/order.model';

const ALL: OrderStatus[] = [
  'pending',
  'sent_to_supplier',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
];

describe('ORDER_TRANSITIONS / canTransition', () => {
  it('pending → sent_to_supplier y cancelled', () => {
    expect(canTransition('pending', 'sent_to_supplier')).toBe(true);
    expect(canTransition('pending', 'cancelled')).toBe(true);
    expect(canTransition('pending', 'shipped')).toBe(false);
    expect(canTransition('pending', 'delivered')).toBe(false);
    expect(canTransition('pending', 'returned')).toBe(false);
    expect(canTransition('pending', 'pending')).toBe(false);
  });

  it('sent_to_supplier → shipped y cancelled', () => {
    expect(canTransition('sent_to_supplier', 'shipped')).toBe(true);
    expect(canTransition('sent_to_supplier', 'cancelled')).toBe(true);
    expect(canTransition('sent_to_supplier', 'pending')).toBe(false);
    expect(canTransition('sent_to_supplier', 'delivered')).toBe(false);
    expect(canTransition('sent_to_supplier', 'returned')).toBe(false);
  });

  it('shipped → delivered, cancelled y returned', () => {
    expect(canTransition('shipped', 'delivered')).toBe(true);
    expect(canTransition('shipped', 'cancelled')).toBe(true);
    expect(canTransition('shipped', 'returned')).toBe(true);
    expect(canTransition('shipped', 'sent_to_supplier')).toBe(false);
    expect(canTransition('shipped', 'pending')).toBe(false);
  });

  it('delivered → returned solamente (review focus: delivered→pending, cancel tras delivered)', () => {
    expect(canTransition('delivered', 'returned')).toBe(true);
    expect(canTransition('delivered', 'pending')).toBe(false);
    expect(canTransition('delivered', 'cancelled')).toBe(false);
    expect(canTransition('delivered', 'shipped')).toBe(false);
    expect(canTransition('delivered', 'sent_to_supplier')).toBe(false);
    expect(canTransition('delivered', 'delivered')).toBe(false);
  });

  it('cancelled y returned son terminales', () => {
    for (const to of ALL) {
      expect(canTransition('cancelled', to)).toBe(false);
      expect(canTransition('returned', to)).toBe(false);
    }
  });

  it('en el flujo feliz solo se avanza al siguiente estado (sin saltos)', () => {
    const flow: OrderStatus[] = ['pending', 'sent_to_supplier', 'shipped', 'delivered'];
    for (let i = 0; i < flow.length; i++) {
      for (let j = 0; j < flow.length; j++) {
        const expected = j === i + 1;
        expect(canTransition(flow[i], flow[j])).toBe(expected);
      }
    }
  });

  it('ORDER_TRANSITIONS cubre los 6 estados', () => {
    for (const s of ALL) expect(ORDER_TRANSITIONS[s]).toBeDefined();
  });
});

describe('ORDER_STATUS_LABELS', () => {
  it('tiene etiqueta en español para cada estado', () => {
    expect(ORDER_STATUS_LABELS.pending).toBe('Pendiente');
    expect(ORDER_STATUS_LABELS.sent_to_supplier).toBe('Enviado a proveedor');
    expect(ORDER_STATUS_LABELS.shipped).toBe('Enviado');
    expect(ORDER_STATUS_LABELS.delivered).toBe('Entregado');
    expect(ORDER_STATUS_LABELS.cancelled).toBe('Cancelado');
    expect(ORDER_STATUS_LABELS.returned).toBe('Devuelto');
  });
});
