/**
 * Monedas soportadas por el sistema. Nunca se convierten entre sí:
 * los totales se muestran y agregan separados por moneda.
 */
export type Currency = 'USD' | 'CUP';

export const CURRENCIES: readonly Currency[] = ['USD', 'CUP'];

const moneyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formatea un monto con su código de moneda:
 * `formatMoney(1234.5, 'USD') === 'USD 1,234.50'`;
 * `formatMoney(-50, 'USD') === '-USD 50.00'`.
 */
export function formatMoney(amount: number, currency: Currency): string {
  const sign = amount < 0 ? '-' : '';
  const abs = moneyFormatter.format(Math.abs(amount));
  return `${sign}${currency} ${abs}`;
}
