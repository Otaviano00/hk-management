import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { roundMoney, roundQty, toNumber } from './number.util';

describe('number.util', () => {
  it('converts Decimal, number, string and nullish values safely', () => {
    expect(toNumber(null)).toBe(0);
    expect(toNumber(undefined)).toBe(0);
    expect(toNumber(12.5)).toBe(12.5);
    expect(toNumber('7.25')).toBe(7.25);
    expect(toNumber(new Prisma.Decimal('3.141'))).toBe(3.141);
  });

  it('rounds money to 2 decimals and quantities to 3 decimals', () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundQty(1.2346)).toBe(1.235);
  });
});
