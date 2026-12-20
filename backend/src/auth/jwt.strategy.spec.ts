import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  it('returns active user and rejects inactive or missing user', async () => {
    const config = { get: vi.fn().mockReturnValue('secret-test') };
    const prisma = { user: { findUnique: vi.fn() } };
    const strategy = new JwtStrategy(
      config as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );

    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'u-1',
      name: 'Admin',
      email: 'admin@hk.com',
      phone: '11999990000',
      role: Role.ADMIN,
      isActive: true,
    });

    const user = await strategy.validate({ sub: 'u-1', email: 'admin@hk.com', role: 'ADMIN' });
    expect(user.id).toBe('u-1');
    expect(user.role).toBe(Role.ADMIN);

    prisma.user.findUnique.mockResolvedValueOnce({ id: 'u-2', isActive: false });
    await expect(
      strategy.validate({ sub: 'u-2', email: 'off@hk.com', role: 'OPERATOR' }),
    ).rejects.toThrow(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(
      strategy.validate({ sub: 'u-3', email: 'missing@hk.com', role: 'OPERATOR' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
