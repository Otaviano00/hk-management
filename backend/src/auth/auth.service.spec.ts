import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: { user: { findUnique: ReturnType<typeof vi.fn> } };
  let jwtService: { signAsync: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = { user: { findUnique: vi.fn() } };
    jwtService = { signAsync: vi.fn().mockResolvedValue('signed-jwt-token') };
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
    );
  });

  it('logs in active user with valid credentials', async () => {
    const hash = await bcrypt.hash('Admin@123', 4);
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'u-1',
      name: 'Admin',
      email: 'admin@hkmanagement.com',
      phone: '(11) 99999-0000',
      role: Role.ADMIN,
      isActive: true,
      passwordHash: hash,
    });

    const result = await service.login({
      email: 'ADMIN@hkmanagement.com',
      password: 'Admin@123',
    });

    expect(result.accessToken).toBe('signed-jwt-token');
    expect(result.user.role).toBe(Role.ADMIN);
  });

  it('rejects inactive user or invalid password', async () => {
    const hash = await bcrypt.hash('Admin@123', 4);
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'u-1',
      isActive: false,
      passwordHash: hash,
    });

    await expect(
      service.login({ email: 'admin@hkmanagement.com', password: 'Admin@123' }),
    ).rejects.toThrow(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'u-1',
      isActive: true,
      passwordHash: hash,
    });

    await expect(
      service.login({ email: 'admin@hkmanagement.com', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
