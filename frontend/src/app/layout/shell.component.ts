import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';

interface NavItem {
  path: string;
  label: string;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen flex bg-slate-50">
      <!-- Sidebar Desktop -->
      <aside
        class="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-navy-900 text-slate-100 border-r border-navy-800 shadow-lg"
      >
        <div class="px-6 py-6 border-b border-navy-800">
          <div class="flex items-center gap-3">
            <div
              class="w-10 h-10 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center text-gold-400 font-serif text-lg font-bold"
            >
              HK
            </div>
            <div>
              <h1 class="text-base font-semibold tracking-tight text-white">HK Management</h1>
              <p class="text-xs text-gold-400">Artigos Religiosos</p>
            </div>
          </div>
        </div>

        <nav class="flex-1 px-3 py-5 space-y-1" aria-label="Menu principal">
          @for (item of visibleNavItems(); track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="bg-navy-800 text-gold-400 border-l-4 border-gold-500 font-semibold"
              class="flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm text-slate-300 hover:bg-navy-800/70 hover:text-white transition-colors"
            >
              <span>{{ item.label }}</span>
            </a>
          }
        </nav>

        <div class="p-4 border-t border-navy-800 bg-navy-950/40">
          <div class="mb-3">
            <p class="text-sm font-medium text-white truncate">{{ auth.user()?.name }}</p>
            <p class="text-xs text-slate-400 truncate">{{ auth.user()?.email }}</p>
            <span
              class="mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
              [class]="
                auth.isAdmin()
                  ? 'bg-gold-500/20 text-gold-400 border border-gold-500/30'
                  : 'bg-slate-700 text-slate-200'
              "
            >
              {{ auth.isAdmin() ? 'Administrador' : 'Vendedor / Operador' }}
            </span>
          </div>
          <button
            type="button"
            (click)="logout()"
            class="w-full py-2 px-3 rounded-lg text-xs font-medium text-slate-200 bg-navy-800 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
          >
            Sair do sistema
          </button>
        </div>
      </aside>

      <!-- Mobile Header -->
      <div
        class="no-print lg:hidden fixed top-0 inset-x-0 z-30 bg-navy-900 text-white px-4 py-3 flex items-center justify-between shadow"
      >
        <div class="flex items-center gap-2">
          <span
            class="w-8 h-8 rounded-lg bg-gold-500/20 border border-gold-400/40 flex items-center justify-center text-gold-400 font-serif font-bold text-sm"
            >HK</span
          >
          <span class="font-semibold text-sm">HK Management</span>
        </div>
        <button
          type="button"
          (click)="mobileMenuOpen.set(!mobileMenuOpen())"
          class="px-3 py-1.5 rounded-lg bg-navy-800 text-xs font-medium"
        >
          {{ mobileMenuOpen() ? 'Fechar' : 'Menu' }}
        </button>
      </div>

      @if (mobileMenuOpen()) {
        <div
          class="no-print lg:hidden fixed inset-0 z-20 bg-slate-900/50"
          (click)="mobileMenuOpen.set(false)"
        >
          <div
            class="fixed top-14 inset-x-0 bg-navy-900 text-slate-100 p-4 space-y-1 shadow-xl"
            (click)="$event.stopPropagation()"
          >
            @for (item of visibleNavItems(); track item.path) {
              <a
                [routerLink]="item.path"
                routerLinkActive="bg-navy-800 text-gold-400 font-semibold"
                (click)="mobileMenuOpen.set(false)"
                class="block px-4 py-2.5 rounded-lg text-sm text-slate-200 hover:bg-navy-800"
              >
                {{ item.label }}
              </a>
            }
            <div class="pt-3 mt-3 border-t border-navy-800 flex items-center justify-between">
              <span class="text-xs text-slate-300">{{ auth.user()?.name }}</span>
              <button
                type="button"
                (click)="logout()"
                class="px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white"
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Main Content -->
      <main class="flex-1 lg:pl-64 pt-14 lg:pt-0 min-w-0">
        <div class="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
          <router-outlet />
        </div>
      </main>
    </div>
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly mobileMenuOpen = signal(false);

  private readonly navItems: NavItem[] = [
    { path: '/orcamentos', label: 'Orçamentos' },
    { path: '/produtos', label: 'Produtos' },
    { path: '/materiais', label: 'Materiais' },
    { path: '/clientes', label: 'Clientes' },
    { path: '/usuarios', label: 'Usuários', adminOnly: true },
  ];

  visibleNavItems(): NavItem[] {
    return this.navItems.filter((item) => !item.adminOnly || this.auth.isAdmin());
  }

  logout(): void {
    this.auth.logout(true);
  }
}
