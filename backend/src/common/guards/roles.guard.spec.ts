import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from './roles.guard';

const mockContext = (role?: Role): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({
        user: role ? { id: 'u-1', role } : undefined,
      }),
    }),
  }) as unknown as ExecutionContext;

describe('RolesGuard', () => {
  it('allows access when no roles metadata is defined', () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue(undefined) };
    const guard = new RolesGuard(reflector as unknown as Reflector);
    expect(guard.canActivate(mockContext(Role.OPERATOR))).toBe(true);
  });

  it('allows matching role and forbids non-matching role', () => {
    const reflector = { getAllAndOverride: vi.fn().mockReturnValue([Role.ADMIN]) };
    const guard = new RolesGuard(reflector as unknown as Reflector);

    expect(guard.canActivate(mockContext(Role.ADMIN))).toBe(true);
    expect(() => guard.canActivate(mockContext(Role.OPERATOR))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(mockContext(undefined))).toThrow(ForbiddenException);
  });
});
