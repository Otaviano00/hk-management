import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Role, UserItem } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { extractErrorMessage } from '../../core/utils/format.util';

@Component({
  selector: 'app-users',
  imports: [ReactiveFormsModule, FormsModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 class="text-2xl font-bold text-navy-900">Gerenciamento de Usuários</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            Cadastre usuários internos e defina a hierarquia de acesso ao sistema.
          </p>
        </div>
        <button
          type="button"
          (click)="openCreateModal()"
          class="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium shadow-sm cursor-pointer"
        >
          + Novo Usuário
        </button>
      </div>

      @if (feedbackMessage()) {
        <div
          class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between"
        >
          <span>{{ feedbackMessage() }}</span>
          <button type="button" (click)="feedbackMessage.set(null)" class="text-xs underline">
            Fechar
          </button>
        </div>
      }

      @if (errorMessage()) {
        <div
          role="alert"
          class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center justify-between"
        >
          <span>{{ errorMessage() }}</span>
          <button type="button" (click)="errorMessage.set(null)" class="text-xs underline">
            Fechar
          </button>
        </div>
      }

      <!-- Filters -->
      <div
        class="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3"
      >
        <input
          type="search"
          [ngModel]="search()"
          (ngModelChange)="search.set($event); loadUsers()"
          placeholder="Buscar por nome, e-mail ou telefone..."
          class="w-full sm:max-w-sm px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
        />
        <select
          [ngModel]="roleFilter()"
          (ngModelChange)="roleFilter.set($event); loadUsers()"
          class="px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">Todas as hierarquias</option>
          <option value="ADMIN">Administrador</option>
          <option value="OPERATOR">Vendedor / Operador</option>
        </select>
      </div>

      <!-- Table -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
              <tr>
                <th class="px-4 py-3 text-left font-semibold">Nome</th>
                <th class="px-4 py-3 text-left font-semibold">E-mail</th>
                <th class="px-4 py-3 text-left font-semibold">Telefone</th>
                <th class="px-4 py-3 text-left font-semibold">Hierarquia</th>
                <th class="px-4 py-3 text-left font-semibold">Status</th>
                <th class="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @if (loading()) {
                <tr>
                  <td colspan="6" class="px-4 py-8 text-center text-slate-400">
                    Carregando usuários...
                  </td>
                </tr>
              } @else if (users().length === 0) {
                <tr>
                  <td colspan="6" class="px-4 py-8 text-center text-slate-400">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              } @else {
                @for (item of users(); track item.id) {
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3 font-medium text-navy-900">{{ item.name }}</td>
                    <td class="px-4 py-3 text-slate-600">{{ item.email }}</td>
                    <td class="px-4 py-3 text-slate-600 tabular-nums">{{ item.phone }}</td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium"
                        [class]="
                          item.role === 'ADMIN'
                            ? 'bg-gold-100 text-navy-900 border border-gold-400/50'
                            : 'bg-slate-100 text-slate-700'
                        "
                      >
                        {{ item.role === 'ADMIN' ? 'Administrador' : 'Vendedor / Operador' }}
                      </span>
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex px-2 py-0.5 rounded-full text-xs font-medium"
                        [class]="
                          item.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        "
                      >
                        {{ item.isActive ? 'Ativo' : 'Inativo' }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        (click)="openEditModal(item)"
                        class="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Editar
                      </button>
                      @if (item.id !== auth.user()?.id) {
                        <button
                          type="button"
                          (click)="deleteUser(item)"
                          class="px-2.5 py-1 rounded-md text-xs font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          Remover
                        </button>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Create / Edit Modal -->
      @if (showFormModal()) {
        <div class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-lg font-semibold text-navy-900">
                {{ editingId() ? 'Editar Usuário' : 'Novo Usuário' }}
              </h3>
              <button
                type="button"
                (click)="showFormModal.set(false)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <form [formGroup]="form" (ngSubmit)="saveUser()" class="p-6 space-y-4">
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Nome *</label>
                <input
                  type="text"
                  formControlName="name"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">E-mail *</label>
                <input
                  type="email"
                  formControlName="email"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Telefone *</label>
                <input
                  type="text"
                  formControlName="phone"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Hierarquia *</label>
                  <select
                    formControlName="role"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="OPERATOR">Vendedor / Operador</option>
                    <option value="ADMIN">Administrador</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">
                    Senha {{ editingId() ? '(opcional)' : '*' }}
                  </label>
                  <input
                    type="password"
                    formControlName="password"
                    placeholder="Mín. 6 caracteres"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              @if (editingId()) {
                <label class="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" formControlName="isActive" />
                  <span>Usuário ativo</span>
                </label>
              }
              <div class="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  (click)="showFormModal.set(false)"
                  class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  [disabled]="saving() || form.invalid"
                  class="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {{ saving() ? 'Salvando...' : 'Salvar Usuário' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class UsersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly users = signal<UserItem[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly search = signal('');
  readonly roleFilter = signal<Role | ''>('');
  readonly feedbackMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly showFormModal = signal(false);
  readonly editingId = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.minLength(8)]],
    role: ['OPERATOR' as Role, [Validators.required]],
    password: [''],
    isActive: [true],
  });

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.loading.set(true);
    this.api
      .getUsers({
        search: this.search().trim() || undefined,
        role: this.roleFilter(),
        limit: 100,
      })
      .subscribe({
        next: (res) => {
          this.users.set(res.data);
          this.loading.set(false);
        },
        error: (err) => {
          this.errorMessage.set(extractErrorMessage(err));
          this.loading.set(false);
        },
      });
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form.controls.password.setValidators([Validators.required, Validators.minLength(6)]);
    this.form.controls.password.updateValueAndValidity();
    this.form.reset({
      name: '',
      email: '',
      phone: '',
      role: 'OPERATOR',
      password: '',
      isActive: true,
    });
    this.showFormModal.set(true);
  }

  openEditModal(item: UserItem): void {
    this.editingId.set(item.id);
    this.form.controls.password.setValidators([Validators.minLength(6)]);
    this.form.controls.password.updateValueAndValidity();
    this.form.reset({
      name: item.name,
      email: item.email,
      phone: item.phone,
      role: item.role,
      password: '',
      isActive: item.isActive,
    });
    this.showFormModal.set(true);
  }

  saveUser(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.errorMessage.set(null);

    const raw = this.form.getRawValue();
    const id = this.editingId();

    const req$ = id
      ? this.api.updateUser(id, {
          name: raw.name.trim(),
          email: raw.email.trim(),
          phone: raw.phone.trim(),
          role: raw.role,
          isActive: raw.isActive,
          ...(raw.password ? { password: raw.password } : {}),
        })
      : this.api.createUser({
          name: raw.name.trim(),
          email: raw.email.trim(),
          phone: raw.phone.trim(),
          role: raw.role,
          password: raw.password,
        });

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.showFormModal.set(false);
        this.feedbackMessage.set(
          id ? 'Usuário atualizado com sucesso.' : 'Usuário cadastrado com sucesso.',
        );
        this.loadUsers();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }

  deleteUser(item: UserItem): void {
    if (!confirm(`Deseja realmente remover/desativar o usuário "${item.name}"?`)) return;
    this.api.deleteUser(item.id).subscribe({
      next: (res) => {
        this.feedbackMessage.set(res.message);
        this.loadUsers();
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }
}
