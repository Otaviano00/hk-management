import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MaterialItem, StockAdjustmentOperation } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import {
  extractErrorMessage,
  formatCurrencyBRL,
  formatNumberBR,
} from '../../core/utils/format.util';

@Component({
  selector: 'app-materials',
  imports: [ReactiveFormsModule, FormsModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 class="text-2xl font-bold text-navy-900">Gerenciamento de Materiais</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            Controle de insumos, unidades de medida, estoque e composição de preço.
          </p>
        </div>
        @if (auth.isAdmin()) {
          <button
            type="button"
            (click)="openCreateModal()"
            class="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium shadow-sm cursor-pointer"
          >
            + Novo Material
          </button>
        }
      </div>

      @if (!auth.isAdmin()) {
        <div class="p-3.5 rounded-xl bg-gold-50 border border-gold-400/40 text-navy-900 text-sm">
          Modo Operador: você pode consultar materiais, ajustar saldos de estoque e utilizá-los em
          produtos e orçamentos. Valores de custo unitário, despesas e lucro são visíveis apenas
          para Administradores.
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
        class="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between"
      >
        <input
          type="search"
          [ngModel]="search()"
          (ngModelChange)="onSearchChange($event)"
          placeholder="Buscar material por nome ou unidade..."
          class="w-full sm:max-w-sm px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500"
        />
        <label class="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            [ngModel]="lowStockOnly()"
            (ngModelChange)="lowStockOnly.set($event); loadMaterials()"
            class="rounded border-slate-300 text-navy-900 focus:ring-gold-500"
          />
          <span>Somente estoque baixo</span>
        </label>
      </div>

      <!-- Table -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-sm">
            <thead class="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
              <tr>
                <th class="px-4 py-3 text-left font-semibold">Material</th>
                <th class="px-4 py-3 text-left font-semibold">Unidade</th>
                <th class="px-4 py-3 text-right font-semibold">Estoque</th>
                @if (auth.isAdmin()) {
                  <th class="px-4 py-3 text-right font-semibold">V. Unitário</th>
                  <th class="px-4 py-3 text-right font-semibold">Despesas</th>
                  <th class="px-4 py-3 text-right font-semibold">Lucro</th>
                }
                <th class="px-4 py-3 text-right font-semibold">Valor Total</th>
                <th class="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @if (loading()) {
                <tr>
                  <td
                    [attr.colspan]="auth.isAdmin() ? 8 : 5"
                    class="px-4 py-8 text-center text-slate-400"
                  >
                    Carregando materiais...
                  </td>
                </tr>
              } @else if (materials().length === 0) {
                <tr>
                  <td
                    [attr.colspan]="auth.isAdmin() ? 8 : 5"
                    class="px-4 py-8 text-center text-slate-400"
                  >
                    Nenhum material encontrado.
                  </td>
                </tr>
              } @else {
                @for (item of materials(); track item.id) {
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3 font-medium text-navy-900">
                      {{ item.name }}
                      @if (!item.isActive) {
                        <span
                          class="ml-2 px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-500"
                        >
                          Inativo
                        </span>
                      }
                    </td>
                    <td class="px-4 py-3 text-slate-600">{{ item.unitMeasure }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">
                      <span
                        class="font-medium"
                        [class]="
                          item.stockQuantity < 0
                            ? 'text-rose-600'
                            : item.isLowStock
                              ? 'text-amber-700'
                              : 'text-slate-800'
                        "
                      >
                        {{ formatQty(item.stockQuantity) }}
                      </span>
                      <span class="text-xs text-slate-400">
                        / mín. {{ formatQty(item.minStock) }}</span
                      >
                      @if (item.stockQuantity < 0) {
                        <span
                          class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-700"
                        >
                          Negativo
                        </span>
                      } @else if (item.isLowStock) {
                        <span
                          class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800"
                        >
                          Baixo
                        </span>
                      }
                    </td>
                    @if (auth.isAdmin()) {
                      <td class="px-4 py-3 text-right tabular-nums text-slate-600">
                        {{ formatBRL(item.unitCost) }}
                      </td>
                      <td class="px-4 py-3 text-right tabular-nums text-slate-600">
                        {{ formatBRL(item.expenseValue) }}
                      </td>
                      <td class="px-4 py-3 text-right tabular-nums text-emerald-700">
                        {{ formatBRL(item.profitValue) }}
                      </td>
                    }
                    <td class="px-4 py-3 text-right tabular-nums font-semibold text-navy-900">
                      {{ formatBRL(item.totalValue) }}
                    </td>
                    <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        (click)="openStockModal(item)"
                        class="px-2.5 py-1 rounded-md text-xs font-medium bg-gold-100 text-navy-900 hover:bg-gold-400/40 cursor-pointer"
                      >
                        Estoque
                      </button>
                      @if (auth.isAdmin()) {
                        <button
                          type="button"
                          (click)="openEditModal(item)"
                          class="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          (click)="deleteMaterial(item)"
                          class="px-2.5 py-1 rounded-md text-xs font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          Excluir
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

      <!-- Create / Edit Material Modal (ADMIN only) -->
      @if (showFormModal()) {
        <div class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-lg font-semibold text-navy-900">
                {{ editingId() ? 'Editar Material' : 'Novo Material' }}
              </h3>
              <button
                type="button"
                (click)="showFormModal.set(false)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <form [formGroup]="materialForm" (ngSubmit)="saveMaterial()" class="p-6 space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div class="sm:col-span-2">
                  <label class="block text-xs font-medium text-slate-700 mb-1">Nome *</label>
                  <input
                    type="text"
                    formControlName="name"
                    placeholder="Ex.: Pérola 6mm"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Unidade *</label>
                  <select
                    formControlName="unitMeasure"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="un">un (Unidade)</option>
                    <option value="m">m (Metro)</option>
                    <option value="cm">cm (Centímetro)</option>
                    <option value="g">g (Grama)</option>
                    <option value="kg">kg (Quilo)</option>
                    <option value="pacote">pacote</option>
                  </select>
                </div>
              </div>

              <div class="grid grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Estoque Atual</label>
                  <input
                    type="number"
                    step="0.001"
                    formControlName="stockQuantity"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Estoque Mínimo</label
                  >
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    formControlName="minStock"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div class="grid grid-cols-3 gap-3">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Valor Unitário (R$)</label
                  >
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    formControlName="unitCost"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Despesas (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    formControlName="expenseValue"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Lucro (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    formControlName="profitValue"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div
                class="p-3.5 rounded-xl bg-gold-50 border border-gold-400/40 flex items-center justify-between"
              >
                <span class="text-sm font-medium text-navy-900"
                  >Valor Total (Unitário + Despesas + Lucro)</span
                >
                <span class="text-lg font-bold text-navy-900 tabular-nums">
                  {{ formatBRL(computedFormTotal()) }}
                </span>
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
                  [disabled]="saving() || materialForm.invalid"
                  class="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {{ saving() ? 'Salvando...' : 'Salvar Material' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- Stock Adjustment Modal -->
      @if (stockModalMaterial()) {
        <div class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-base font-semibold text-navy-900">
                Ajustar Estoque — {{ stockModalMaterial()!.name }}
              </h3>
              <button
                type="button"
                (click)="stockModalMaterial.set(null)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <form
              [formGroup]="stockForm"
              (ngSubmit)="submitStockAdjustment()"
              class="p-6 space-y-4"
            >
              <p class="text-sm text-slate-600">
                Saldo atual:
                <strong class="text-navy-900"
                  >{{ formatQty(stockModalMaterial()!.stockQuantity) }}
                  {{ stockModalMaterial()!.unitMeasure }}</strong
                >
              </p>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Operação</label>
                  <select
                    formControlName="operation"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="ADD">Entrada (+)</option>
                    <option value="SUBTRACT">Saída (-)</option>
                    <option value="SET">Definir saldo (=)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1">Quantidade</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    formControlName="quantity"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1"
                  >Motivo (opcional)</label
                >
                <input
                  type="text"
                  formControlName="reason"
                  placeholder="Ex.: Compra fornecedor / Conferência de inventário"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div class="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  (click)="stockModalMaterial.set(null)"
                  class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  [disabled]="saving() || stockForm.invalid"
                  class="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  Confirmar Ajuste
                </button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class MaterialsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly materials = signal<MaterialItem[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly search = signal('');
  readonly lowStockOnly = signal(false);
  readonly feedbackMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly showFormModal = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly stockModalMaterial = signal<MaterialItem | null>(null);

  readonly formValuesTick = signal(0);

  readonly materialForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    unitMeasure: ['un', [Validators.required]],
    stockQuantity: [0, [Validators.required]],
    minStock: [0, [Validators.required, Validators.min(0)]],
    unitCost: [0, [Validators.required, Validators.min(0)]],
    expenseValue: [0, [Validators.required, Validators.min(0)]],
    profitValue: [0, [Validators.required, Validators.min(0)]],
  });

  readonly stockForm = this.fb.nonNullable.group({
    operation: ['ADD' as StockAdjustmentOperation, [Validators.required]],
    quantity: [1, [Validators.required, Validators.min(0)]],
    reason: [''],
  });

  readonly computedFormTotal = computed(() => {
    this.formValuesTick();
    const { unitCost, expenseValue, profitValue } = this.materialForm.getRawValue();
    return Number(unitCost || 0) + Number(expenseValue || 0) + Number(profitValue || 0);
  });

  readonly formatBRL = formatCurrencyBRL;
  readonly formatQty = formatNumberBR;

  ngOnInit(): void {
    this.materialForm.valueChanges.subscribe(() => {
      this.formValuesTick.update((v) => v + 1);
    });
    this.loadMaterials();
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    this.loadMaterials();
  }

  loadMaterials(): void {
    this.loading.set(true);
    this.api
      .getMaterials({
        search: this.search().trim() || undefined,
        lowStockOnly: this.lowStockOnly(),
        limit: 100,
      })
      .subscribe({
        next: (res) => {
          this.materials.set(res.data);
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
    this.materialForm.reset({
      name: '',
      unitMeasure: 'un',
      stockQuantity: 0,
      minStock: 0,
      unitCost: 0,
      expenseValue: 0,
      profitValue: 0,
    });
    this.showFormModal.set(true);
  }

  openEditModal(item: MaterialItem): void {
    this.editingId.set(item.id);
    this.materialForm.reset({
      name: item.name,
      unitMeasure: item.unitMeasure,
      stockQuantity: item.stockQuantity,
      minStock: item.minStock,
      unitCost: item.unitCost ?? 0,
      expenseValue: item.expenseValue ?? 0,
      profitValue: item.profitValue ?? 0,
    });
    this.showFormModal.set(true);
  }

  saveMaterial(): void {
    if (this.materialForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.errorMessage.set(null);

    const raw = this.materialForm.getRawValue();
    const payload = {
      name: raw.name.trim(),
      unitMeasure: raw.unitMeasure,
      stockQuantity: Number(raw.stockQuantity),
      minStock: Number(raw.minStock),
      unitCost: Number(raw.unitCost),
      expenseValue: Number(raw.expenseValue),
      profitValue: Number(raw.profitValue),
    };

    const id = this.editingId();
    const req$ = id ? this.api.updateMaterial(id, payload) : this.api.createMaterial(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.showFormModal.set(false);
        this.feedbackMessage.set(
          id ? 'Material atualizado com sucesso.' : 'Material cadastrado com sucesso.',
        );
        this.loadMaterials();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }

  openStockModal(item: MaterialItem): void {
    this.stockModalMaterial.set(item);
    this.stockForm.reset({ operation: 'ADD', quantity: 1, reason: '' });
  }

  submitStockAdjustment(): void {
    const target = this.stockModalMaterial();
    if (!target || this.stockForm.invalid || this.saving()) return;

    this.saving.set(true);
    const raw = this.stockForm.getRawValue();
    this.api
      .adjustMaterialStock(target.id, {
        operation: raw.operation,
        quantity: Number(raw.quantity),
        reason: raw.reason.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.stockModalMaterial.set(null);
          this.feedbackMessage.set('Estoque do material atualizado com sucesso.');
          this.loadMaterials();
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(extractErrorMessage(err));
        },
      });
  }

  deleteMaterial(item: MaterialItem): void {
    if (!confirm(`Deseja realmente excluir o material "${item.name}"?`)) return;
    this.api.deleteMaterial(item.id).subscribe({
      next: (res) => {
        this.feedbackMessage.set(res.message);
        this.loadMaterials();
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }
}
