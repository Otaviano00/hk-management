import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../testing/storage.mock';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    installMemoryStorage();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('validates login form, navigates on success, and displays error on failure', () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.form.invalid).toBe(true);
    component.submit();
    httpMock.expectNone('/api/v1/auth/login');

    component.form.setValue({ email: 'admin@hkmanagement.com', password: 'WrongPassword' });
    component.submit();
    const failReq = httpMock.expectOne('/api/v1/auth/login');
    failReq.flush(
      { message: 'E-mail ou senha inválidos.' },
      { status: 401, statusText: 'Unauthorized' },
    );
    expect(component.errorMessage()).toBe('E-mail ou senha inválidos.');

    component.form.setValue({ email: 'admin@hkmanagement.com', password: 'Admin@123' });
    component.submit();
    const okReq = httpMock.expectOne('/api/v1/auth/login');
    okReq.flush({
      accessToken: 'jwt-ok',
      user: {
        id: 'u-1',
        name: 'Admin',
        email: 'admin@hkmanagement.com',
        phone: '11999990000',
        role: 'ADMIN',
      },
    });

    expect(navSpy).toHaveBeenCalledWith(['/orcamentos']);
  });
});
