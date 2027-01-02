import { roundMoney } from './commission';

/**
 * Dominio puro de los vales de venta que se envían al proveedor por WhatsApp.
 * El proveedor guarda sus plantillas (título + texto con variables `{{clave}}`);
 * al crear un pedido se rellenan con los datos del gestor, del cliente y del
 * pedido y se abre WhatsApp con el texto listo para enviar.
 */

export interface SupplierVale {
  title: string;
  template: string;
}

/** Vale ya llenado y guardado en un pedido (`orders.vales`). */
export interface OrderVale {
  supplierId?: string;
  supplierName?: string;
  title: string;
  text: string;
}

/** Campos que se pueden usar como `{{clave}}` en la plantilla de un vale. */
export const VALE_FIELDS = [
  { key: 'gestor_nombre', label: 'Nombre completo', group: 'gestor' },
  { key: 'gestor_telefono', label: 'Número de teléfono', group: 'gestor' },
  { key: 'cliente_nombre', label: 'Nombre del cliente', group: 'cliente' },
  { key: 'cliente_ci', label: 'Carnet de identidad', group: 'cliente' },
  { key: 'cliente_telefono', label: 'Número del cliente', group: 'cliente' },
  { key: 'cliente_direccion', label: 'Dirección', group: 'cliente' },
  { key: 'cliente_referencia', label: 'Punto de referencia', group: 'cliente' },
  { key: 'producto', label: 'Producto', group: 'pedido' },
  { key: 'garantia', label: 'Garantía', group: 'pedido' },
  { key: 'precio_proveedor', label: 'Precio nuestro', group: 'pedido' },
  { key: 'precio_gestor', label: 'Precio del Gest@r', group: 'pedido' },
  { key: 'tipo_pago', label: 'Tipo de pago', group: 'pedido' },
  { key: 'vuelto', label: 'Vuelto', group: 'pedido' },
  { key: 'hora', label: 'Hora aproximada', group: 'pedido' },
  { key: 'mensajeria', label: 'Precio de mensajería', group: 'pedido' },
  { key: 'comision', label: 'Comisión del gestor', group: 'pedido' },
  { key: 'total', label: 'Total a pagar', group: 'pedido' },
] as const;

export type ValeFieldKey = (typeof VALE_FIELDS)[number]['key'];
export type ValeFieldGroup = (typeof VALE_FIELDS)[number]['group'];
export type ValeFieldValues = Record<ValeFieldKey, string>;

export function isValeFieldKey(key: string): key is ValeFieldKey {
  return VALE_FIELDS.some((f) => f.key === key);
}

export function emptyValeValues(): ValeFieldValues {
  const values = {} as ValeFieldValues;
  for (const field of VALE_FIELDS) values[field.key] = '';
  return values;
}

const PLACEHOLDER_RE = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;

/**
 * Sustituye `{{clave}}` por su valor. Las claves desconocidas se dejan tal cual
 * para no perder texto escrito por el proveedor. Recorta el resultado.
 */
export function renderValeTemplate(
  template: string,
  values: Partial<ValeFieldValues>,
): string {
  return template
    .replace(PLACEHOLDER_RE, (match, key: string) =>
      isValeFieldKey(key) && values[key] !== undefined ? (values[key] as string) : match,
    )
    .trim();
}

/**
 * Normaliza la lista de vales de un proveedor: acepta cualquier valor,
 * descarta entradas inválidas o incompletas y recorta título y texto.
 */
export function normalizeSupplierVales(raw: unknown): SupplierVale[] {
  if (!Array.isArray(raw)) return [];
  const out: SupplierVale[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { title?: unknown; template?: unknown };
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const template = typeof rec.template === 'string' ? rec.template.trim() : '';
    if (title !== '' && template !== '') out.push({ title, template });
  }
  return out;
}

/**
 * Normaliza los vales guardados en un pedido: acepta cualquier valor y
 * descarta entradas sin texto.
 */
export function normalizeOrderVales(raw: unknown): OrderVale[] {
  if (!Array.isArray(raw)) return [];
  const out: OrderVale[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as {
      supplierId?: unknown;
      supplierName?: unknown;
      title?: unknown;
      text?: unknown;
    };
    const text = typeof rec.text === 'string' ? rec.text.trim() : '';
    if (text === '') continue;
    const vale: OrderVale = {
      title: typeof rec.title === 'string' ? rec.title.trim() : '',
      text,
    };
    if (typeof rec.supplierId === 'string' && rec.supplierId.trim() !== '') {
      vale.supplierId = rec.supplierId.trim();
    }
    if (typeof rec.supplierName === 'string' && rec.supplierName.trim() !== '') {
      vale.supplierName = rec.supplierName.trim();
    }
    out.push(vale);
  }
  return out;
}

/** Importe para los campos del vale: «350 USD» o «10.50 USD». */
export function formatValeMoney(value: number): string {
  const rounded = roundMoney(value);
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${text} USD`;
}

/**
 * Textos finales de los vales seleccionados, en orden y sin duplicados.
 * Descarta los que queden vacíos tras sustituir las variables.
 */
export function buildValeTexts(
  vales: readonly SupplierVale[],
  selectedIndexes: readonly number[],
  values: Partial<ValeFieldValues>,
): string[] {
  const seen = new Set<number>();
  const texts: string[] = [];
  for (const index of selectedIndexes) {
    if (seen.has(index)) continue;
    seen.add(index);
    const vale = vales[index];
    if (!vale) continue;
    const text = renderValeTemplate(vale.template, values);
    if (text !== '') texts.push(text);
  }
  return texts;
}

/** Teléfono listo para `wa.me`: solo dígitos. */
export function normalizeWhatsappPhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** URL de WhatsApp con el texto cargado; null si falta teléfono o texto. */
export function buildWhatsappUrl(phone: string, text: string): string | null {
  const digits = normalizeWhatsappPhone(phone);
  const body = text.trim();
  if (digits === '' || body === '') return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(body)}`;
}

/** URL de WhatsApp para uno o varios vales (separados por una línea en blanco). */
export function buildValesWhatsappUrl(
  phone: string,
  messages: readonly string[],
): string | null {
  const texts = messages.map((m) => m.trim()).filter((t) => t !== '');
  if (texts.length === 0) return null;
  return buildWhatsappUrl(phone, texts.join('\n\n'));
}
