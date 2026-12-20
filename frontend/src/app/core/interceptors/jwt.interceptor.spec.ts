import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../testing/storage.mock';
import { AuthService } from '../services/auth.service';
import { jwtInterceptor } from './jwt.interceptor';

describe('jwtInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(() => {
    installMemoryStorage();
    localStorage.setItem('hk_management_token', 'my-jwt');
    localStorage.setItem(
      'hk_management_user',
      JSON.stringify({ id: 'u-1', name: 'Admin', email: 'a@b.com', phone: '11999', role: 'ADMIN' }),
    );

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('attaches Authorization header and logs out on 401 response', () => {
    const logoutSpy = vi.spyOn(authService, 'logout').mockImplementation(() => undefined);

    http.get('/api/v1/materials').subscribe({
      error: (err) => expect(err.status).toBe(401),
    });

    const req = httpMock.expectOne('/api/v1/materials');
    expect(req.request.headers.get('Authorization')).toBe('Bearer my-jwt');
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(logoutSpy).toHaveBeenCalledWith(true);
  });
});
