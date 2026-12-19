import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CustomerItem,
  DiscountType,
  MaterialItem,
  ProductItem,
  QuoteItem,
  QuoteStatus,
  StockAlert,
} from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import {
  calculateQuotePreview,
  extractErrorMessage,
  formatCurrencyBRL,
  formatDateBR,
  formatNumberBR,
  quoteStatusBadgeClass,
  quoteStatusLabel,
} from '../../core/utils/format.util';

interface QuoteProductRow {
  productId: string;
  quantity: number;
  unitPrice: number;
}

interface QuoteMaterialRow {
  materialId: string;
  quantity: number;
  unitPrice: number;
}

@Component({
  selector: 'app-quotes',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 class="text-2xl font-bold text-navy-900">Gerenciamento de Orçamentos</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            Combine produtos prontos e materiais avulsos (ex.: 1 Terço + 2 Pérolas), aprove com
            baixa automática de estoque e compartilhe com o cliente.
          </p>
        </div>
        <button
          type="button"
          (click)="openCreateModal()"
          class="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium shadow-sm cursor-pointer"
        >
          + Novo Orçamento
        </button>
      </div>

      <!-- Stock Alerts after Approval -->
      @if (stockAlerts().length > 0) {
        <div class="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-amber-900">Alertas de Estoque após Aprovação</h3>
            <button
              type="button"
              (click)="stockAlerts.set([])"
              class="text-xs text-amber-800 underline cursor-pointer"
            >
              Dispensar
            </button>
          </div>
          <ul class="space-y-1 text-sm">
            @for (alert of stockAlerts(); track alert.targetId) {
              <li
                [class]="
                  alert.severity === 'NEGATIVE_STOCK'
                    ? 'text-rose-700 font-medium'
                    : 'text-amber-900'
                "
              >
                • {{ alert.message }}
              </li>
            }
          </ul>
        </div>
      }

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
          (ngModelChange)="search.set($event); loadQuotes()"
          placeholder="Buscar por nome do orçamento ou cliente..."
          class="w-full sm:max-w-sm px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
        />
        <select
          [ngModel]="statusFilter()"
          (ngModelChange)="statusFilter.set($event); loadQuotes()"
          class="px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">Todos os status</option>
          <option value="DRAFT">Rascunho</option>
          <option value="SENT">Enviado</option>
          <option value="APPROVED">Aprovado</option>
          <option value="CANCELLED">Cancelado</option>
        </select>
      </div>

      <!-- Table -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
              <tr>
                <th class="px-4 py-3 text-left font-semibold">Código / Orçamento</th>
                <th class="px-4 py-3 text-left font-semibold">Cliente</th>
                <th class="px-4 py-3 text-left font-semibold">Data</th>
                <th class="px-4 py-3 text-right font-semibold">Produtos</th>
                <th class="px-4 py-3 text-right font-semibold">Materiais</th>
                <th class="px-4 py-3 text-right font-semibold">Desconto</th>
                <th class="px-4 py-3 text-right font-semibold">Total</th>
                <th class="px-4 py-3 text-center font-semibold">Status</th>
                <th class="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @if (loading()) {
                <tr>
                  <td colspan="9" class="px-4 py-8 text-center text-slate-400">
                    Carregando orçamentos...
                  </td>
                </tr>
              } @else if (quotes().length === 0) {
                <tr>
                  <td colspan="9" class="px-4 py-8 text-center text-slate-400">
                    Nenhum orçamento encontrado.
                  </td>
                </tr>
              } @else {
                @for (item of quotes(); track item.id) {
                  <tr class="hover:bg-slate-50/70 align-top">
                    <td class="px-4 py-3">
                      <p class="font-semibold text-navy-900">
                        {{ item.formattedCode }} — {{ item.name }}
                      </p>
                      <p class="text-xs text-slate-500 mt-0.5">
                        {{ item.products.length }} produto(s) • {{ item.materials.length }} item(ns)
                        avulso(s)
                      </p>
                    </td>
                    <td class="px-4 py-3">
                      <p class="font-medium text-slate-800">{{ item.customer.name }}</p>
                      <p class="text-xs text-slate-500">{{ item.customer.phone }}</p>
                    </td>
                    <td class="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {{ formatDate(item.createdAt) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {{ formatBRL(item.productsSubtotal) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {{ formatBRL(item.materialsSubtotal) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums text-rose-600 whitespace-nowrap">
                      -{{ formatBRL(item.discountAmount) }}
                    </td>
                    <td
                      class="px-4 py-3 text-right tabular-nums font-bold text-navy-900 whitespace-nowrap"
                    >
                      {{ formatBRL(item.totalAmount) }}
                    </td>
                    <td class="px-4 py-3 text-center whitespace-nowrap">
                      <span
                        class="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border"
                        [class]="statusBadge(item.status)"
                      >
                        {{ statusLabel(item.status) }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right whitespace-nowrap">
                      <div class="flex flex-wrap justify-end gap-1.5">
                        <a
                          [routerLink]="['/orcamentos', item.id, 'imprimir']"
                          class="px-2 py-1 rounded-md text-xs font-medium bg-gold-100 text-navy-900 hover:bg-gold-400/40"
                        >
                          PDF / WhatsApp
                        </a>
                        @if (item.status === 'DRAFT' || item.status === 'SENT') {
                          <button
                            type="button"
                            (click)="openEditModal(item)"
                            class="px-2 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                          >
                            Editar
                          </button>
                          @if (item.status === 'DRAFT') {
                            <button
                              type="button"
                              (click)="changeStatus(item, 'SENT')"
                              class="px-2 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                            >
                              Enviar
                            </button>
                          }
                          <button
                            type="button"
                            (click)="changeStatus(item, 'APPROVED')"
                            class="px-2 py-1 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Aprovar
                          </button>
                        }
                        @if (item.status !== 'CANCELLED') {
                          <button
                            type="button"
                            (click)="changeStatus(item, 'CANCELLED')"
                            class="px-2 py-1 rounded-md text-xs font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        }
                        @if (item.status === 'DRAFT') {
                          <button
                            type="button"
                            (click)="deleteQuote(item)"
                            class="px-2 py-1 rounded-md text-xs font-medium text-rose-600 hover:underline cursor-pointer"
                          >
                            Excluir
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Create / Edit Quote Modal -->
      @if (showFormModal()) {
        <div
          class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-3xl border border-slate-200 my-8">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-lg font-semibold text-navy-900">
                {{ editingId() ? 'Editar Orçamento' : 'Novo Orçamento' }}
              </h3>
              <button
                type="button"
                (click)="showFormModal.set(false)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div class="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              @if (customers().length === 0) {
                <div
                  class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm"
                >
                  Nenhum cliente cadastrado. Cadastre o cliente primeiro na aba
                  <a routerLink="/clientes" class="underline font-semibold">Clientes</a>.
                </div>
              }

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div class="sm:col-span-2">
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Nome do Orçamento *</label
                  >
                  <input
                    type="text"
                    [ngModel]="quoteName()"
                    (ngModelChange)="quoteName.set($event)"
                    placeholder="Ex.: Terço personalizado - João (7 pérolas)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Cliente *</label>
                  <select
                    [ngModel]="selectedCustomerId()"
                    (ngModelChange)="selectedCustomerId.set($event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Selecione um cliente cadastrado...</option>
                    @for (c of customers(); track c.id) {
                      <option [value]="c.id">{{ c.name }} ({{ c.phone }})</option>
                    }
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Validade (opcional)</label
                  >
                  <input
                    type="date"
                    [ngModel]="validUntil()"
                    (ngModelChange)="validUntil.set($event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <!-- Products Section -->
              <div class="space-y-2.5 border-t border-slate-100 pt-4">
                <div class="flex items-center justify-between">
                  <h4 class="text-sm font-semibold text-navy-900">Produtos</h4>
                  <button
                    type="button"
                    (click)="addProductRow()"
                    class="px-3 py-1 rounded-lg bg-gold-100 text-navy-900 text-xs font-medium hover:bg-gold-400/40 cursor-pointer"
                  >
                    + Adicionar Produto
                  </button>
                </div>
                @for (row of productRows(); track $index) {
                  <div class="grid grid-cols-12 gap-2 items-center">
                    <select
                      class="col-span-5 px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                      [ngModel]="row.productId"
                      (ngModelChange)="onSelectProduct($index, $event)"
                    >
                      <option value="">Selecione um produto...</option>
                      @for (p of products(); track p.id) {
                        <option [value]="p.id">{{ p.name }} ({{ formatBRL(p.salePrice) }})</option>
                      }
                    </select>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Qtd"
                      class="col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      [ngModel]="row.quantity"
                      (ngModelChange)="updateProductRow($index, { quantity: +$event })"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Unit R$"
                      class="col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      [ngModel]="row.unitPrice"
                      (ngModelChange)="updateProductRow($index, { unitPrice: +$event })"
                    />
                    <span class="col-span-2 text-right text-xs font-semibold tabular-nums">
                      {{ formatBRL(row.quantity * row.unitPrice) }}
                    </span>
                    <button
                      type="button"
                      (click)="removeProductRow($index)"
                      class="col-span-1 text-rose-600 font-bold text-sm cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                }
              </div>

              <!-- Loose Materials Section -->
              <div class="space-y-2.5 border-t border-slate-100 pt-4">
                <div class="flex items-center justify-between">
                  <div>
                    <h4 class="text-sm font-semibold text-navy-900">
                      Materiais Avulsos / Adicionais
                    </h4>
                    <p class="text-xs text-slate-500">
                      Ex.: adicionar +2 pérolas extras além da receita padrão do terço.
                    </p>
                  </div>
                  <button
                    type="button"
                    (click)="addMaterialRow()"
                    class="px-3 py-1 rounded-lg bg-gold-100 text-navy-900 text-xs font-medium hover:bg-gold-400/40 cursor-pointer"
                  >
                    + Adicionar Material
                  </button>
                </div>
                @for (row of materialRows(); track $index) {
                  <div class="grid grid-cols-12 gap-2 items-center">
                    <select
                      class="col-span-5 px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                      [ngModel]="row.materialId"
                      (ngModelChange)="onSelectMaterial($index, $event)"
                    >
                      <option value="">Selecione um material...</option>
                      @for (m of materials(); track m.id) {
                        <option [value]="m.id">
                          {{ m.name }} ({{ formatBRL(m.totalValue) }}/{{ m.unitMeasure }})
                        </option>
                      }
                    </select>
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      placeholder="Qtd"
                      class="col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      [ngModel]="row.quantity"
                      (ngModelChange)="updateMaterialRow($index, { quantity: +$event })"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Unit R$"
                      class="col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      [ngModel]="row.unitPrice"
                      (ngModelChange)="updateMaterialRow($index, { unitPrice: +$event })"
                    />
                    <span class="col-span-2 text-right text-xs font-semibold tabular-nums">
                      {{ formatBRL(row.quantity * row.unitPrice) }}
                    </span>
                    <button
                      type="button"
                      (click)="removeMaterialRow($index)"
                      class="col-span-1 text-rose-600 font-bold text-sm cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                }
              </div>

              <!-- Discount & Notes -->
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Tipo de Desconto</label
                  >
                  <select
                    [ngModel]="discountType()"
                    (ngModelChange)="discountType.set($event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="FIXED">Valor Fixo (R$)</option>
                    <option value="PERCENT">Percentual (%)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">
                    Valor do Desconto ({{ discountType() === 'PERCENT' ? '%' : 'R$' }})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    [ngModel]="discountValue()"
                    (ngModelChange)="discountValue.set(+$event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div class="sm:col-span-3">
                  <label class="block text-xs font-medium text-slate-700 mb-1">Observações</label>
                  <textarea
                    rows="2"
                    [ngModel]="notes()"
                    (ngModelChange)="notes.set($event)"
                    placeholder="Detalhes da personalização, prazo de entrega..."
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  ></textarea>
                </div>
              </div>

              <!-- Financial Summary -->
              <div
                class="p-4 rounded-xl bg-navy-900 text-white grid grid-cols-2 sm:grid-cols-4 gap-3"
              >
                <div>
                  <p class="text-[11px] text-slate-300">Produtos</p>
                  <p class="text-sm font-semibold tabular-nums">
                    {{ formatBRL(productsSubtotal()) }}
                  </p>
                </div>
                <div>
                  <p class="text-[11px] text-slate-300">Materiais Avulsos</p>
                  <p class="text-sm font-semibold tabular-nums">
                    {{ formatBRL(materialsSubtotal()) }}
                  </p>
                </div>
                <div>
                  <p class="text-[11px] text-slate-300">Desconto</p>
                  <p class="text-sm font-semibold text-gold-400 tabular-nums">
                    -{{ formatBRL(previewTotals().discountAmount) }}
                  </p>
                </div>
                <div>
                  <p class="text-[11px] text-gold-400">Valor Final</p>
                  <p class="text-lg font-bold tabular-nums">
                    {{ formatBRL(previewTotals().totalAmount) }}
                  </p>
                </div>
              </div>

              <div class="flex justify-end gap-3">
                <button
                  type="button"
                  (click)="showFormModal.set(false)"
                  class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  (click)="saveQuote()"
                  [disabled]="saving()"
                  class="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {{ saving() ? 'Salvando...' : 'Salvar Orçamento' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class QuotesComponent implements OnInit {
  private readonly api = inject(ApiService);

  readonly quotes = signal<QuoteItem[]>([]);
  readonly customers = signal<CustomerItem[]>([]);
  readonly products = signal<ProductItem[]>([]);
  readonly materials = signal<MaterialItem[]>([]);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly search = signal('');
  readonly statusFilter = signal<QuoteStatus | ''>('');
  readonly feedbackMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly stockAlerts = signal<StockAlert[]>([]);

  readonly showFormModal = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly quoteName = signal('');
  readonly selectedCustomerId = signal('');
  readonly validUntil = signal('');
  readonly notes = signal('');
  readonly discountType = signal<DiscountType>('FIXED');
  readonly discountValue = signal(0);
  readonly productRows = signal<QuoteProductRow[]>([]);
  readonly materialRows = signal<QuoteMaterialRow[]>([]);

  readonly formatBRL = formatCurrencyBRL;
  readonly formatDate = formatDateBR;
  readonly formatQty = formatNumberBR;
  readonly statusLabel = quoteStatusLabel;
  readonly statusBadge = quoteStatusBadgeClass;

  ngOnInit(): void {
    this.loadQuotes();
    this.loadCatalogs();
  }

  loadCatalogs(): void {
    this.api
      .getCustomers({ limit: 100 })
      .subscribe({ next: (res) => this.customers.set(res.data) });
    this.api.getProducts({ limit: 100 }).subscribe({ next: (res) => this.products.set(res.data) });
    this.api
      .getMaterials({ limit: 100 })
      .subscribe({ next: (res) => this.materials.set(res.data) });
  }

  loadQuotes(): void {
    this.loading.set(true);
    this.api
      .getQuotes({
        search: this.search().trim() || undefined,
        status: this.statusFilter(),
        limit: 100,
      })
      .subscribe({
        next: (res) => {
          this.quotes.set(res.data);
          this.loading.set(false);
        },
        error: (err) => {
          this.errorMessage.set(extractErrorMessage(err));
          this.loading.set(false);
        },
      });
  }

  openCreateModal(): void {
    this.loadCatalogs();
    this.editingId.set(null);
    this.quoteName.set('');
    this.selectedCustomerId.set('');
    this.validUntil.set('');
    this.notes.set('');
    this.discountType.set('FIXED');
    this.discountValue.set(0);
    this.productRows.set([{ productId: '', quantity: 1, unitPrice: 0 }]);
    this.materialRows.set([]);
    this.showFormModal.set(true);
  }

  openEditModal(item: QuoteItem): void {
    this.loadCatalogs();
    this.editingId.set(item.id);
    this.quoteName.set(item.name);
    this.selectedCustomerId.set(item.customer.id);
    this.validUntil.set(item.validUntil ?? '');
    this.notes.set(item.notes ?? '');
    this.discountType.set(item.discountType);
    this.discountValue.set(item.discountValue);
    this.productRows.set(
      item.products.map((p) => ({
        productId: p.productId,
        quantity: p.quantity,
        unitPrice: p.unitPrice,
      })),
    );
    this.materialRows.set(
      item.materials.map((m) => ({
        materialId: m.materialId,
        quantity: m.quantity,
        unitPrice: m.unitPrice,
      })),
    );
    this.showFormModal.set(true);
  }

  addProductRow(): void {
    this.productRows.update((rows) => [...rows, { productId: '', quantity: 1, unitPrice: 0 }]);
  }

  removeProductRow(index: number): void {
    this.productRows.update((rows) => rows.filter((_, i) => i !== index));
  }

  onSelectProduct(index: number, productId: string): void {
    const product = this.products().find((p) => p.id === productId);
    this.updateProductRow(index, {
      productId,
      unitPrice: product ? product.salePrice : 0,
    });
  }

  updateProductRow(index: number, patch: Partial<QuoteProductRow>): void {
    this.productRows.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  addMaterialRow(): void {
    this.materialRows.update((rows) => [...rows, { materialId: '', quantity: 1, unitPrice: 0 }]);
  }

  removeMaterialRow(index: number): void {
    this.materialRows.update((rows) => rows.filter((_, i) => i !== index));
  }

  onSelectMaterial(index: number, materialId: string): void {
    const material = this.materials().find((m) => m.id === materialId);
    this.updateMaterialRow(index, {
      materialId,
      unitPrice: material ? material.totalValue : 0,
    });
  }

  updateMaterialRow(index: number, patch: Partial<QuoteMaterialRow>): void {
    this.materialRows.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  productsSubtotal(): number {
    return this.productRows()
      .filter((r) => r.productId)
      .reduce((acc, r) => acc + Number(r.quantity || 0) * Number(r.unitPrice || 0), 0);
  }

  materialsSubtotal(): number {
    return this.materialRows()
      .filter((r) => r.materialId)
      .reduce((acc, r) => acc + Number(r.quantity || 0) * Number(r.unitPrice || 0), 0);
  }

  previewTotals() {
    return calculateQuotePreview(
      this.productsSubtotal(),
      this.materialsSubtotal(),
      this.discountType(),
      this.discountValue(),
    );
  }

  saveQuote(): void {
    const validProducts = this.productRows().filter((r) => r.productId && r.quantity > 0);
    const validMaterials = this.materialRows().filter((r) => r.materialId && r.quantity > 0);

    if (!this.quoteName().trim() || !this.selectedCustomerId()) {
      this.errorMessage.set('Informe o nome do orçamento e selecione um cliente cadastrado.');
      return;
    }

    if (validProducts.length === 0 && validMaterials.length === 0) {
      this.errorMessage.set('Adicione ao menos um produto ou um material avulso.');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);

    const payload = {
      name: this.quoteName().trim(),
      customerId: this.selectedCustomerId(),
      validUntil: this.validUntil() || undefined,
      notes: this.notes().trim() || undefined,
      discountType: this.discountType(),
      discountValue: Number(this.discountValue() || 0),
      products: validProducts.map((p) => ({
        productId: p.productId,
        quantity: Math.trunc(Number(p.quantity)),
        unitPrice: Number(p.unitPrice),
      })),
      materials: validMaterials.map((m) => ({
        materialId: m.materialId,
        quantity: Number(m.quantity),
        unitPrice: Number(m.unitPrice),
      })),
    };

    const id = this.editingId();
    const req$ = id ? this.api.updateQuote(id, payload) : this.api.createQuote(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.showFormModal.set(false);
        this.feedbackMessage.set(
          id ? 'Orçamento atualizado com sucesso.' : 'Orçamento criado com sucesso.',
        );
        this.loadQuotes();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }

  changeStatus(item: QuoteItem, nextStatus: QuoteStatus): void {
    if (nextStatus === 'CANCELLED' && item.status === 'APPROVED') {
      if (
        !confirm(
          `Cancelar o orçamento ${item.formattedCode} irá estornar automaticamente os produtos e materiais baixados na aprovação. Confirmar?`,
        )
      ) {
        return;
      }
    }

    this.api.updateQuoteStatus(item.id, nextStatus).subscribe({
      next: (res) => {
        this.stockAlerts.set(res.stockAlerts);
        this.feedbackMessage.set(
          `Orçamento ${item.formattedCode} atualizado para ${quoteStatusLabel(nextStatus)}.`,
        );
        this.loadQuotes();
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }

  deleteQuote(item: QuoteItem): void {
    if (!confirm(`Deseja excluir o rascunho ${item.formattedCode}?`)) return;
    this.api.deleteQuote(item.id).subscribe({
      next: (res) => {
        this.feedbackMessage.set(res.message);
        this.loadQuotes();
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }
}
