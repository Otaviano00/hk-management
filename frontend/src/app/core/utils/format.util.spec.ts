import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import {
  calculateQuotePreview,
  extractErrorMessage,
  formatCurrencyBRL,
  formatDateBR,
  formatNumberBR,
  quoteStatusBadgeClass,
  quoteStatusLabel,
} from './format.util';

describe('format.util', () => {
  it('formats BRL currency, numbers and dates correctly', () => {
    expect(formatCurrencyBRL(45)).toContain('45,00');
    expect(formatNumberBR(1.5)).toBe('1,5');
    expect(formatDateBR('2026-12-20T00:00:00.000Z')).toBe('20/12/2026');
    expect(formatDateBR(null)).toBe('—');
  });

  it('calculates quote preview totals with FIXED and PERCENT discounts', () => {
    expect(calculateQuotePreview(45, 2, 'FIXED', 2)).toEqual({
      grossTotal: 47,
      discountAmount: 2,
      totalAmount: 45,
    });

    expect(calculateQuotePreview(80, 20, 'PERCENT', 10)).toEqual({
      grossTotal: 100,
      discountAmount: 10,
      totalAmount: 90,
    });

    expect(calculateQuotePreview(10, 0, 'FIXED', 50)).toEqual({
      grossTotal: 10,
      discountAmount: 10,
      totalAmount: 0,
    });
  });

  it('returns status labels, badge classes and extracts HTTP error messages', () => {
    expect(quoteStatusLabel('APPROVED')).toBe('Aprovado');
    expect(quoteStatusLabel('DRAFT')).toBe('Rascunho');
    expect(quoteStatusBadgeClass('CANCELLED')).toContain('rose');

    const arrayErr = new HttpErrorResponse({
      status: 400,
      error: { message: ['Erro A', 'Erro B'] },
    });
    expect(extractErrorMessage(arrayErr)).toBe('Erro A • Erro B');

    const stringErr = new HttpErrorResponse({
      status: 409,
      error: { message: 'Registro duplicado' },
    });
    expect(extractErrorMessage(stringErr)).toBe('Registro duplicado');
    expect(extractErrorMessage(new Error('x'), 'Fallback')).toBe('Fallback');
  });
});
