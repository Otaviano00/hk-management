import { HttpErrorResponse } from '@angular/common/http';
import { DiscountType, QuoteStatus } from '../models/api.models';

export function formatCurrencyBRL(value: number | null | undefined): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value ?? 0);
}

export function formatNumberBR(value: number | null | undefined, maxDecimals = 3): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(value ?? 0);
}

export function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const datePart = isoDate.slice(0, 10);
  const [year, month, day] = datePart.split('-');
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

export function formatDateTimeBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

export function quoteStatusLabel(status: QuoteStatus): string {
  const labels: Record<QuoteStatus, string> = {
    DRAFT: 'Rascunho',
    SENT: 'Enviado',
    APPROVED: 'Aprovado',
    CANCELLED: 'Cancelado',
  };
  return labels[status];
}

export function quoteStatusBadgeClass(status: QuoteStatus): string {
  const classes: Record<QuoteStatus, string> = {
    DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
    SENT: 'bg-blue-50 text-blue-700 border-blue-200',
    APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return classes[status];
}

export function calculateQuotePreview(
  productsSubtotal: number,
  materialsSubtotal: number,
  discountType: DiscountType,
  discountValue: number,
): { grossTotal: number; discountAmount: number; totalAmount: number } {
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const grossTotal = round2(productsSubtotal + materialsSubtotal);
  const safeDiscount = Math.max(0, discountValue || 0);
  const discountAmount =
    discountType === 'PERCENT'
      ? round2(grossTotal * (Math.min(100, safeDiscount) / 100))
      : round2(Math.min(safeDiscount, grossTotal));
  const totalAmount = round2(Math.max(0, grossTotal - discountAmount));
  return { grossTotal, discountAmount, totalAmount };
}

export function extractErrorMessage(
  error: unknown,
  fallback = 'Ocorreu um erro inesperado. Tente novamente.',
): string {
  if (error instanceof HttpErrorResponse) {
    const msg = error.error?.message;
    if (Array.isArray(msg) && msg.length > 0) {
      return msg.join(' • ');
    }
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg;
    }
  }
  return fallback;
}
