import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installMemoryStorage } from '../testing/storage.mock';
import { ShellComponent } from './shell.component';

describe('ShellComponent', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('shows 5 tabs for ADMIN and hides Usuários tab for OPERATOR', async () => {
    localStorage.setItem('hk_management_token', 'tok');
    localStorage.setItem(
      'hk_management_user',
      JSON.stringify({ id: '1', name: 'Admin', email: 'a@b.com', phone: '1199', role: 'ADMIN' }),
    );

    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    const adminFixture = TestBed.createComponent(ShellComponent);
    expect(adminFixture.componentInstance.visibleNavItems().map((i) => i.label)).toEqual([
      'Orçamentos',
      'Produtos',
      'Materiais',
      'Clientes',
      'Usuários',
    ]);

    localStorage.setItem(
      'hk_management_user',
      JSON.stringify({ id: '2', name: 'Op', email: 'o@b.com', phone: '1199', role: 'OPERATOR' }),
    );
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    const opFixture = TestBed.createComponent(ShellComponent);
    expect(opFixture.componentInstance.visibleNavItems().map((i) => i.label)).toEqual([
      'Orçamentos',
      'Produtos',
      'Materiais',
      'Clientes',
    ]);
  });
});
