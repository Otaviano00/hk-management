import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DiscountType, Prisma, QuoteStatus, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { QuotesService } from './quotes.service';

const makeQuoteWithRelations = () => ({
  id: 'quote-1',
  code: 1,
  name: 'Terço personalizado - João',
  customerId: 'cust-1',
  createdByUserId: 'user-1',
  status: QuoteStatus.DRAFT,
  validUntil: new Date('2026-12-20T00:00:00Z'),
  notes: 'Mais 2 pérolas extras.',
  productsSubtotal: new Prisma.Decimal(45),
  materialsSubtotal: new Prisma.Decimal(2),
  discountType: DiscountType.FIXED,
  discountValue: new Prisma.Decimal(2),
  discountAmount: new Prisma.Decimal(2),
  totalAmount: new Prisma.Decimal(45),
  approvedAt: null,
  cancelledAt: null,
  createdAt: new Date('2026-12-13T23:15:00Z'),
  updatedAt: new Date('2026-12-13T23:15:00Z'),
  customer: {
    id: 'cust-1',
    name: 'João Pereira',
    phone: '(11) 97777-4321',
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  createdByUser: {
    id: 'user-1',
    name: 'Maria Silva',
  },
  products: [
    {
      id: 'qp-1',
      quoteId: 'quote-1',
      productId: 'prod-1',
      productNameSnapshot: 'Terço Tradicional',
      quantity: 1,
      unitPrice: new Prisma.Decimal(45),
      materialsCostSnapshot: new Prisma.Decimal(37),
      totalPrice: new Prisma.Decimal(45),
    },
  ],
  materials: [
    {
      id: 'qm-1',
      quoteId: 'quote-1',
      materialId: 'mat-1',
      materialNameSnapshot: 'Pérola 6mm',
      unitMeasureSnapshot: 'un',
      quantity: new Prisma.Decimal(2),
      unitPrice: new Prisma.Decimal(1),
      unitCostSnapshot: new Prisma.Decimal(0.5),
      expenseSnapshot: new Prisma.Decimal(0.15),
      profitSnapshot: new Prisma.Decimal(0.35),
      totalPrice: new Prisma.Decimal(2),
    },
  ],
});

describe('QuotesService', () => {
  let service: QuotesService;
  let prisma: {
    quote: {
      findUnique: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    prisma = {
      quote: {
        findUnique: vi.fn(),
        delete: vi.fn(),
      },
    };
    service = new QuotesService(prisma as unknown as PrismaService);
  });

  it('calculates FIXED and PERCENT discounts correctly and caps appropriately', () => {
    expect(service.calculateDiscountAndTotal(45, 2, DiscountType.FIXED, 2)).toEqual({
      discountAmount: 2,
      totalAmount: 45,
    });

    expect(service.calculateDiscountAndTotal(45, 2, DiscountType.FIXED, 100)).toEqual({
      discountAmount: 47,
      totalAmount: 0,
    });

    expect(service.calculateDiscountAndTotal(80, 20, DiscountType.PERCENT, 15)).toEqual({
      discountAmount: 15,
      totalAmount: 85,
    });

    expect(() => service.calculateDiscountAndTotal(80, 20, DiscountType.PERCENT, 105)).toThrow(
      BadRequestException,
    );
  });

  it('enforces valid quote status state machine transitions', () => {
    expect(() =>
      service.validateStatusTransition(QuoteStatus.DRAFT, QuoteStatus.SENT),
    ).not.toThrow();
    expect(() =>
      service.validateStatusTransition(QuoteStatus.DRAFT, QuoteStatus.APPROVED),
    ).not.toThrow();
    expect(() =>
      service.validateStatusTransition(QuoteStatus.APPROVED, QuoteStatus.CANCELLED),
    ).not.toThrow();

    expect(() => service.validateStatusTransition(QuoteStatus.DRAFT, QuoteStatus.DRAFT)).toThrow(
      BadRequestException,
    );
    expect(() => service.validateStatusTransition(QuoteStatus.APPROVED, QuoteStatus.DRAFT)).toThrow(
      BadRequestException,
    );
    expect(() =>
      service.validateStatusTransition(QuoteStatus.CANCELLED, QuoteStatus.APPROVED),
    ).toThrow(BadRequestException);
  });

  it('hides internal cost snapshots from OPERATOR while exposing to ADMIN', () => {
    const raw = makeQuoteWithRelations();
    const adminQuote = service.serializeQuote(raw, Role.ADMIN);
    const operatorQuote = service.serializeQuote(raw, Role.OPERATOR);

    expect(adminQuote.products[0]).toHaveProperty('materialsCostSnapshot', 37);
    expect(adminQuote.materials[0]).toHaveProperty('unitCostSnapshot', 0.5);
    expect(adminQuote.materials[0]).toHaveProperty('profitSnapshot', 0.35);

    expect('materialsCostSnapshot' in operatorQuote.products[0]).toBe(false);
    expect('unitCostSnapshot' in operatorQuote.materials[0]).toBe(false);
    expect('expenseSnapshot' in operatorQuote.materials[0]).toBe(false);
    expect('profitSnapshot' in operatorQuote.materials[0]).toBe(false);
  });

  it('normalizes Brazilian phone numbers and generates sanitized WhatsApp share payload', async () => {
    expect(service.normalizeBrazilPhone('(11) 97777-4321')).toBe('5511977774321');
    expect(service.normalizeBrazilPhone('+55 11 97777-4321')).toBe('5511977774321');
    expect(service.formatQuoteCode(1)).toBe('#0001');

    prisma.quote.findUnique.mockResolvedValueOnce(makeQuoteWithRelations());
    const share = await service.getSharePayload('quote-1');

    expect(share.quoteCode).toBe('#0001');
    expect(share.whatsappUrl).toContain('https://wa.me/5511977774321?text=');
    expect(share.whatsappText).toContain('1x Terço Tradicional');
    expect(share.whatsappText).toContain('2 un Pérola 6mm');
    expect(share.whatsappText).toContain('Validade: 20/12/2026');
    expect('unitCostSnapshot' in share.materials[0]).toBe(false);
  });

  it('only allows deleting quotes in DRAFT status', async () => {
    prisma.quote.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);

    prisma.quote.findUnique.mockResolvedValueOnce({
      id: 'quote-1',
      status: QuoteStatus.APPROVED,
    });
    await expect(service.remove('quote-1')).rejects.toThrow(BadRequestException);

    prisma.quote.findUnique.mockResolvedValueOnce({
      id: 'quote-1',
      status: QuoteStatus.DRAFT,
    });
    prisma.quote.delete.mockResolvedValueOnce({ id: 'quote-1' });
    const res = await service.remove('quote-1');
    expect(res.deleted).toBe(true);
  });
});
