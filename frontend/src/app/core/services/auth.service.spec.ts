import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../testing/storage.mock';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    installMemoryStorage();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('persists token and user on login and clears on logout', () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    service.login('admin@hkmanagement.com', 'Admin@123').subscribe((res) => {
      expect(res.user.role).toBe('ADMIN');
    });

    const req = httpMock.expectOne('/api/v1/auth/login');
    expect(req.request.method).toBe('POST');
    req.flush({
      accessToken: 'jwt-token-123',
      user: {
        id: 'u-1',
        name: 'Admin',
        email: 'admin@hkmanagement.com',
        phone: '(11) 99999-0000',
        role: 'ADMIN',
      },
    });

    expect(service.isAuthenticated()).toBe(true);
    expect(service.isAdmin()).toBe(true);
    expect(localStorage.getItem('hk_management_token')).toBe('jwt-token-123');

    service.logout(true);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.isAdmin()).toBe(false);
    expect(localStorage.getItem('hk_management_token')).toBeNull();
    expect(navSpy).toHaveBeenCalledWith(['/login']);
  });
});
