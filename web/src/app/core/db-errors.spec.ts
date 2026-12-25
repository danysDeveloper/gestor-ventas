import { isUniqueViolation } from './db-errors';

describe('isUniqueViolation', () => {
  it('detecta error PostgREST con code 23505', () => {
    expect(isUniqueViolation({ code: '23505', message: 'duplicate key' })).toBe(true);
  });

  it('rechaza otros códigos y errores genéricos', () => {
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(new Error('fallo'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
    expect(isUniqueViolation('error')).toBe(false);
  });
});
