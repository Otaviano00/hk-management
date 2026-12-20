import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { extractErrorMessage } from '../../core/utils/format.util';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  template: `
    <div
      class="min-h-screen bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 flex items-center justify-center p-4"
    >
      <div
        class="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden"
      >
        <div class="bg-navy-900 px-8 py-8 text-center border-b-4 border-gold-500">
          <div
            class="mx-auto w-14 h-14 rounded-2xl bg-gold-500/20 border border-gold-400/50 flex items-center justify-center text-gold-400 font-serif text-2xl font-bold mb-3"
          >
            HK
          </div>
          <h1 class="text-xl font-semibold text-white tracking-tight">HK Management</h1>
          <p class="text-sm text-gold-400 mt-1">Gestão de Produtos Religiosos</p>
        </div>

        <form [formGroup]="form" (ngSubmit)="submit()" class="p-8 space-y-5">
          <div>
            <h2 class="text-lg font-semibold text-navy-900">Acesso Interno</h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Entre com seu e-mail corporativo e senha cadastrada.
            </p>
          </div>

          @if (errorMessage()) {
            <div
              role="alert"
              class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm"
            >
              {{ errorMessage() }}
            </div>
          }

          <div>
            <label for="email" class="block text-sm font-medium text-slate-700 mb-1.5">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              formControlName="email"
              autocomplete="email"
              placeholder="nome@empresa.com"
              class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500 focus:border-gold-500"
            />
          </div>

          <div>
            <label for="password" class="block text-sm font-medium text-slate-700 mb-1.5">
              Senha
            </label>
            <input
              id="password"
              type="password"
              formControlName="password"
              autocomplete="current-password"
              placeholder="••••••••"
              class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500 focus:border-gold-500"
            />
          </div>

          <button
            type="submit"
            [disabled]="loading() || form.invalid"
            class="w-full py-2.5 px-4 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white font-medium text-sm transition-colors cursor-pointer"
          >
            {{ loading() ? 'Entrando...' : 'Entrar no sistema' }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  submit(): void {
    if (this.form.invalid || this.loading()) return;

    this.loading.set(true);
    this.errorMessage.set(null);

    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: () => {
        this.loading.set(false);
        void this.router.navigate(['/orcamentos']);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(extractErrorMessage(err, 'E-mail ou senha inválidos.'));
      },
    });
  }
}
