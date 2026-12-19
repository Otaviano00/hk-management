import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { installMemoryStorage } from '../../testing/storage.mock';
import { AuthService } from '../services/auth.service';
import { adminGuard, authGuard, guestGuard } from './auth.guard';

describe('Route Guards', () => {
  let router: Router;

  beforeEach(() => {
    installMemoryStorage();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    router = TestBed.inject(Router);
  });

  it('redirects unauthenticated users to /login and allows guestGuard', () => {
    const authRes = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(authRes).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(authRes as UrlTree)).toBe('/login');

    const guestRes = TestBed.runInInjectionContext(() => guestGuard({} as never, {} as never));
    expect(guestRes).toBe(true);

    const adminRes = TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never));
    expect(router.serializeUrl(adminRes as UrlTree)).toBe('/login');
  });

  it('blocks OPERATOR from adminGuard and redirects to /orcamentos', () => {
    localStorage.setItem('hk_management_token', 'tok');
    localStorage.setItem(
      'hk_management_user',
      JSON.stringify({
        id: 'u-2',
        name: 'Op',
        email: 'op@hk.com',
        phone: '11988887777',
        role: 'OPERATOR',
      }),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    router = TestBed.inject(Router);
    TestBed.inject(AuthService);

    const authRes = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(authRes).toBe(true);

    const adminRes = TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never));
    expect(router.serializeUrl(adminRes as UrlTree)).toBe('/orcamentos');
  });
});
