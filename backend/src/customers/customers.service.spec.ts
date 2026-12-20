import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  let service: CustomersService;
  let prisma: {
    customer: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    prisma = {
      customer: {
        findUnique: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
      },
    };
    service = new CustomersService(prisma as unknown as PrismaService);
  });

  it('blocks deletion when customer has linked quotes', async () => {
    prisma.customer.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);

    prisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-1',
      _count: { quotes: 2 },
    });
    await expect(service.remove('cust-1')).rejects.toThrow(ConflictException);

    prisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-1',
      _count: { quotes: 0 },
    });
    prisma.customer.delete.mockResolvedValueOnce({ id: 'cust-1' });
    const res = await service.remove('cust-1');
    expect(res.deleted).toBe(true);
  });
});
