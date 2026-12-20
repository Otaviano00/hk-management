import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { CustomerItem, QuoteStatus } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import {
  extractErrorMessage,
  formatCurrencyBRL,
  formatDateBR,
  quoteStatusBadgeClass,
  quoteStatusLabel,
} from '../../core/utils/format.util';

interface CustomerQuoteSummary {
  id: string;
  code: number;
  name: string;
  status: QuoteStatus;
  validUntil: string | null;
  totalAmount: number;
  createdAt: string;
}

@Component({
  selector: 'app-customers',
  imports: [ReactiveFormsModule, FormsModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 class="text-2xl font-bold text-navy-900">Gerenciamento de Clientes</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            Cadastre os clientes antes de criar orçamentos e consulte o histórico de cada um.
          </p>
        </div>
        <button
          type="button"
          (click)="openCreateModal()"
          class="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium shadow-sm cursor-pointer"
        >
          + Novo Cliente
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

      <!-- Search -->
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <input
          type="search"
          [ngModel]="search()"
          (ngModelChange)="search.set($event); loadCustomers()"
          placeholder="Buscar cliente por nome ou telefone..."
          class="w-full sm:max-w-sm px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500"
        />
      </div>

      <!-- Table -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
              <tr>
                <th class="px-4 py-3 text-left font-semibold">Nome</th>
                <th class="px-4 py-3 text-left font-semibold">Telefone</th>
                <th class="px-4 py-3 text-center font-semibold">Orçamentos</th>
                <th class="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @if (loading()) {
                <tr>
                  <td colspan="4" class="px-4 py-8 text-center text-slate-400">
                    Carregando clientes...
                  </td>
                </tr>
              } @else if (customers().length === 0) {
                <tr>
                  <td colspan="4" class="px-4 py-8 text-center text-slate-400">
                    Nenhum cliente cadastrado.
                  </td>
                </tr>
              } @else {
                @for (item of customers(); track item.id) {
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3 font-medium text-navy-900">{{ item.name }}</td>
                    <td class="px-4 py-3 text-slate-600 tabular-nums">{{ item.phone }}</td>
                    <td class="px-4 py-3 text-center">
                      <span
                        class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700"
                      >
                        {{ item.quotesCount }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        (click)="openHistoryModal(item)"
                        class="px-2.5 py-1 rounded-md text-xs font-medium bg-gold-100 text-navy-900 hover:bg-gold-400/40 cursor-pointer"
                      >
                        Histórico
                      </button>
                      <button
                        type="button"
                        (click)="openEditModal(item)"
                        class="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        (click)="deleteCustomer(item)"
                        class="px-2.5 py-1 rounded-md text-xs font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Excluir
                      </button>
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
                {{ editingId() ? 'Editar Cliente' : 'Novo Cliente' }}
              </h3>
              <button
                type="button"
                (click)="showFormModal.set(false)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <form [formGroup]="form" (ngSubmit)="saveCustomer()" class="p-6 space-y-4">
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Nome *</label>
                <input
                  type="text"
                  formControlName="name"
                  placeholder="Ex.: João Pereira"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Telefone *</label>
                <input
                  type="text"
                  formControlName="phone"
                  placeholder="Ex.: (11) 97777-4321"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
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
                  {{ saving() ? 'Salvando...' : 'Salvar Cliente' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- History Modal -->
      @if (historyCustomer()) {
        <div class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-2xl border border-slate-200">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 class="text-lg font-semibold text-navy-900">
                  Histórico — {{ historyCustomer()!.name }}
                </h3>
                <p class="text-xs text-slate-500">{{ historyCustomer()!.phone }}</p>
              </div>
              <button
                type="button"
                (click)="historyCustomer.set(null)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <div class="p-6 max-h-[65vh] overflow-y-auto">
              @if (loadingHistory()) {
                <p class="text-center text-sm text-slate-400 py-6">Carregando histórico...</p>
              } @else if (historyQuotes().length === 0) {
                <p class="text-center text-sm text-slate-400 py-6">
                  Nenhum orçamento vinculado a este cliente ainda.
                </p>
              } @else {
                <div class="space-y-3">
                  @for (q of historyQuotes(); track q.id) {
                    <div
                      class="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p class="text-sm font-semibold text-navy-900">
                          #{{ q.code.toString().padStart(4, '0') }} — {{ q.name }}
                        </p>
                        <p class="text-xs text-slate-500 mt-0.5">
                          Criado em {{ formatDate(q.createdAt) }}
                          @if (q.validUntil) {
                            • Validade: {{ formatDate(q.validUntil) }}
                          }
                        </p>
                      </div>
                      <div class="text-right">
                        <span
                          class="inline-flex px-2 py-0.5 rounded-full text-xs font-medium border"
                          [class]="statusBadge(q.status)"
                        >
                          {{ statusLabel(q.status) }}
                        </span>
                        <p class="text-sm font-bold text-navy-900 mt-1 tabular-nums">
                          {{ formatBRL(q.totalAmount) }}
                        </p>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class CustomersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly customers = signal<CustomerItem[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly search = signal('');
  readonly feedbackMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly showFormModal = signal(false);
  readonly editingId = signal<string | null>(null);

  readonly historyCustomer = signal<CustomerItem | null>(null);
  readonly historyQuotes = signal<CustomerQuoteSummary[]>([]);
  readonly loadingHistory = signal(false);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.minLength(8)]],
  });

  readonly formatBRL = formatCurrencyBRL;
  readonly formatDate = formatDateBR;
  readonly statusLabel = quoteStatusLabel;
  readonly statusBadge = quoteStatusBadgeClass;

  ngOnInit(): void {
    this.loadCustomers();
  }

  loadCustomers(): void {
    this.loading.set(true);
    this.api.getCustomers({ search: this.search().trim() || undefined, limit: 100 }).subscribe({
      next: (res) => {
        this.customers.set(res.data);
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
    this.form.reset({ name: '', phone: '' });
    this.showFormModal.set(true);
  }

  openEditModal(item: CustomerItem): void {
    this.editingId.set(item.id);
    this.form.reset({ name: item.name, phone: item.phone });
    this.showFormModal.set(true);
  }

  saveCustomer(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.errorMessage.set(null);

    const payload = {
      name: this.form.controls.name.value.trim(),
      phone: this.form.controls.phone.value.trim(),
    };
    const id = this.editingId();
    const req$ = id ? this.api.updateCustomer(id, payload) : this.api.createCustomer(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.showFormModal.set(false);
        this.feedbackMessage.set(
          id ? 'Cliente atualizado com sucesso.' : 'Cliente cadastrado com sucesso.',
        );
        this.loadCustomers();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }

  openHistoryModal(item: CustomerItem): void {
    this.historyCustomer.set(item);
    this.loadingHistory.set(true);
    this.historyQuotes.set([]);
    this.api.getCustomerQuotes(item.id).subscribe({
      next: (res) => {
        this.historyQuotes.set(res.data);
        this.loadingHistory.set(false);
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
        this.loadingHistory.set(false);
      },
    });
  }

  deleteCustomer(item: CustomerItem): void {
    if (!confirm(`Deseja realmente excluir o cliente "${item.name}"?`)) return;
    this.api.deleteCustomer(item.id).subscribe({
      next: (res) => {
        this.feedbackMessage.set(res.message);
        this.loadCustomers();
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }
}
