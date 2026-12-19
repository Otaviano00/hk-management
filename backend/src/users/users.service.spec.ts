import { BadRequestException, ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        count: vi.fn(),
      },
    };
    service = new UsersService(prisma as unknown as PrismaService);
  });

  it('prevents creating user with duplicate email', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'u-1' });
    await expect(
      service.create({
        name: 'Maria',
        email: 'maria@hk.com',
        phone: '(11) 98888-1111',
        password: 'Password@123',
        role: Role.OPERATOR,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents admin from deleting own account', async () => {
    await expect(service.remove('admin-1', 'admin-1')).rejects.toThrow(BadRequestException);
  });

  it('deactivates user with history instead of hard deleting', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'op-1',
      role: Role.OPERATOR,
      isActive: true,
      _count: { quotes: 3, stockMovements: 0 },
    });
    prisma.user.update.mockResolvedValueOnce({ id: 'op-1', isActive: false });

    const res = await service.remove('op-1', 'admin-1');
    expect(res.deleted).toBe(false);
    expect(res.deactivated).toBe(true);
  });
});
