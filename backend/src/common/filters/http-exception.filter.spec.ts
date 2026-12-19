import { HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { GlobalExceptionFilter } from './http-exception.filter';

function createHost(url = '/api/v1/test') {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ url }),
    }),
  };
  return { host: host as never, status, json };
}

describe('GlobalExceptionFilter', () => {
  const filter = new GlobalExceptionFilter();

  it('handles HttpException with string and object payloads', () => {
    const h1 = createHost('/api/v1/auth/login');
    filter.catch(new HttpException('Credenciais inválidas', HttpStatus.UNAUTHORIZED), h1.host);
    expect(h1.status).toHaveBeenCalledWith(401);
    expect(h1.json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 401, message: 'Credenciais inválidas' }),
    );

    const h2 = createHost('/api/v1/products');
    filter.catch(
      new HttpException({ message: ['erro 1'], error: 'Bad Request' }, HttpStatus.BAD_REQUEST),
      h2.host,
    );
    expect(h2.status).toHaveBeenCalledWith(400);
    expect(h2.json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400, error: 'Bad Request', message: ['erro 1'] }),
    );
  });

  it('maps Prisma P2002, P2003, P2025 errors to 409/404 and unknown errors to 500', () => {
    const makePrismaErr = (code: string) =>
      new Prisma.PrismaClientKnownRequestError('err', { code, clientVersion: '6.12.0' });

    const h1 = createHost();
    filter.catch(makePrismaErr('P2002'), h1.host);
    expect(h1.status).toHaveBeenCalledWith(409);

    const h2 = createHost();
    filter.catch(makePrismaErr('P2003'), h2.host);
    expect(h2.status).toHaveBeenCalledWith(409);

    const h3 = createHost();
    filter.catch(makePrismaErr('P2025'), h3.host);
    expect(h3.status).toHaveBeenCalledWith(404);

    const h4 = createHost();
    filter.catch(new Error('unexpected'), h4.host);
    expect(h4.status).toHaveBeenCalledWith(500);
  });
});
