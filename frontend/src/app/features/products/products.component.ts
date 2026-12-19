import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MaterialItem, ProductItem, StockAdjustmentOperation } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import {
  extractErrorMessage,
  formatCurrencyBRL,
  formatNumberBR,
} from '../../core/utils/format.util';

interface RecipeRow {
  materialId: string;
  quantity: number;
}

@Component({
  selector: 'app-products',
  imports: [ReactiveFormsModule, FormsModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 class="text-2xl font-bold text-navy-900">Gerenciamento de Produtos</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            Monte produtos a partir dos materiais cadastrados e gerencie preço de venda e estoque.
          </p>
        </div>
        <button
          type="button"
          (click)="openCreateModal()"
          class="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium shadow-sm cursor-pointer"
        >
          + Novo Produto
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
        class="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between"
      >
        <input
          type="search"
          [ngModel]="search()"
          (ngModelChange)="search.set($event); loadProducts()"
          placeholder="Buscar produto por nome..."
          class="w-full sm:max-w-sm px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500"
        />
        <label class="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            [ngModel]="lowStockOnly()"
            (ngModelChange)="lowStockOnly.set($event); loadProducts()"
            class="rounded border-slate-300"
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
                <th class="px-4 py-3 text-left font-semibold">Produto</th>
                <th class="px-4 py-3 text-left font-semibold">Composição (Materiais)</th>
                <th class="px-4 py-3 text-right font-semibold">Estoque Pronto</th>
                <th class="px-4 py-3 text-right font-semibold">Total Materiais</th>
                <th class="px-4 py-3 text-right font-semibold">Valor de Venda</th>
                <th class="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @if (loading()) {
                <tr>
                  <td colspan="6" class="px-4 py-8 text-center text-slate-400">
                    Carregando produtos...
                  </td>
                </tr>
              } @else if (products().length === 0) {
                <tr>
                  <td colspan="6" class="px-4 py-8 text-center text-slate-400">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              } @else {
                @for (item of products(); track item.id) {
                  <tr class="hover:bg-slate-50/70 align-top">
                    <td class="px-4 py-3 font-medium text-navy-900">{{ item.name }}</td>
                    <td class="px-4 py-3">
                      <div class="flex flex-wrap gap-1.5">
                        @for (m of item.materials; track m.materialId) {
                          <span
                            class="inline-flex items-center px-2 py-0.5 rounded-md text-xs bg-slate-100 text-slate-700 border border-slate-200"
                          >
                            {{ formatQty(m.quantity) }} {{ m.unitMeasure }} {{ m.materialName }}
                          </span>
                        }
                      </div>
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums whitespace-nowrap">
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
                        {{ item.stockQuantity }} un
                      </span>
                      <span class="text-xs text-slate-400"> / mín. {{ item.minStock }}</span>
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {{ formatBRL(item.materialsTotalValue) }}
                    </td>
                    <td
                      class="px-4 py-3 text-right tabular-nums font-semibold text-navy-900 whitespace-nowrap"
                    >
                      {{ formatBRL(item.salePrice) }}
                    </td>
                    <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        (click)="openStockModal(item)"
                        class="px-2.5 py-1 rounded-md text-xs font-medium bg-gold-100 text-navy-900 hover:bg-gold-400/40 cursor-pointer"
                      >
                        Estoque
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
                        (click)="deleteProduct(item)"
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

      <!-- Product Create / Edit Modal -->
      @if (showFormModal()) {
        <div
          class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-2xl border border-slate-200 my-8">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-lg font-semibold text-navy-900">
                {{ editingId() ? 'Editar Produto' : 'Novo Produto' }}
              </h3>
              <button
                type="button"
                (click)="showFormModal.set(false)"
                class="text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div class="p-6 space-y-5">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div class="sm:col-span-3">
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Nome do Produto *</label
                  >
                  <input
                    type="text"
                    [ngModel]="productName()"
                    (ngModelChange)="productName.set($event)"
                    placeholder="Ex.: Terço Tradicional com Pérolas"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Estoque Pronto</label
                  >
                  <input
                    type="number"
                    [ngModel]="stockQuantity()"
                    (ngModelChange)="stockQuantity.set(+$event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Estoque Mínimo</label
                  >
                  <input
                    type="number"
                    min="0"
                    [ngModel]="minStock()"
                    (ngModelChange)="minStock.set(+$event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 mb-1"
                    >Valor de Venda (R$)</label
                  >
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    [ngModel]="salePrice()"
                    (ngModelChange)="onManualSalePriceChange(+$event)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
                  />
                </div>
              </div>

              <!-- Recipe Builder -->
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <h4 class="text-sm font-semibold text-navy-900">Composição de Materiais</h4>
                  <button
                    type="button"
                    (click)="addRecipeRow()"
                    class="px-3 py-1 rounded-lg bg-gold-100 text-navy-900 text-xs font-medium hover:bg-gold-400/40 cursor-pointer"
                  >
                    + Adicionar Material
                  </button>
                </div>

                @if (availableMaterials().length === 0) {
                  <p class="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg">
                    Nenhum material cadastrado ainda. Cadastre materiais primeiro na aba Materiais.
                  </p>
                }

                <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
                  @for (row of recipeRows(); track $index) {
                    <div class="grid grid-cols-12 gap-2 items-center">
                      <select
                        class="col-span-6 px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                        [ngModel]="row.materialId"
                        (ngModelChange)="updateRowMaterial($index, $event)"
                      >
                        <option value="">Selecione um material...</option>
                        @for (m of availableMaterials(); track m.id) {
                          <option [value]="m.id">
                            {{ m.name }} ({{ formatBRL(m.totalValue) }}/{{ m.unitMeasure }})
                          </option>
                        }
                      </select>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        class="col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                        [ngModel]="row.quantity"
                        (ngModelChange)="updateRowQuantity($index, +$event)"
                      />
                      <span
                        class="col-span-2 text-right text-xs font-medium text-slate-700 tabular-nums"
                      >
                        {{ formatBRL(rowSubtotal(row)) }}
                      </span>
                      <button
                        type="button"
                        (click)="removeRecipeRow($index)"
                        class="col-span-1 text-rose-600 hover:text-rose-800 text-xs font-bold cursor-pointer"
                        title="Remover"
                      >
                        ×
                      </button>
                    </div>
                  }
                </div>
              </div>

              <!-- Cost Summary -->
              <div
                class="p-4 rounded-xl bg-gold-50 border border-gold-400/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div>
                  <p class="text-xs text-slate-600">Valor Total dos Materiais (calculado)</p>
                  <p class="text-lg font-bold text-navy-900 tabular-nums">
                    {{ formatBRL(computedMaterialsTotal()) }}
                  </p>
                </div>
                <button
                  type="button"
                  (click)="applySuggestedSalePrice()"
                  class="px-3 py-1.5 rounded-lg bg-white border border-gold-500 text-xs font-medium text-navy-900 hover:bg-gold-100 cursor-pointer"
                >
                  Usar como Valor de Venda
                </button>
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
                  type="button"
                  (click)="saveProduct()"
                  [disabled]="saving()"
                  class="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {{ saving() ? 'Salvando...' : 'Salvar Produto' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Product Stock Adjustment Modal -->
      @if (stockModalProduct()) {
        <div class="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-base font-semibold text-navy-900">
                Ajustar Estoque — {{ stockModalProduct()!.name }}
              </h3>
              <button
                type="button"
                (click)="stockModalProduct.set(null)"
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
                Estoque pronto atual:
                <strong class="text-navy-900">{{ stockModalProduct()!.stockQuantity }} un</strong>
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
                    step="1"
                    min="0"
                    formControlName="quantity"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">Motivo</label>
                <input
                  type="text"
                  formControlName="reason"
                  placeholder="Ex.: Produção concluída"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div class="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  (click)="stockModalProduct.set(null)"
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
export class ProductsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly products = signal<ProductItem[]>([]);
  readonly availableMaterials = signal<MaterialItem[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly search = signal('');
  readonly lowStockOnly = signal(false);
  readonly feedbackMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly showFormModal = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly productName = signal('');
  readonly stockQuantity = signal(0);
  readonly minStock = signal(0);
  readonly salePrice = signal(0);
  readonly salePriceEditedManually = signal(false);
  readonly recipeRows = signal<RecipeRow[]>([]);

  readonly stockModalProduct = signal<ProductItem | null>(null);
  readonly stockForm = this.fb.nonNullable.group({
    operation: ['ADD' as StockAdjustmentOperation, [Validators.required]],
    quantity: [1, [Validators.required, Validators.min(0)]],
    reason: [''],
  });

  readonly formatBRL = formatCurrencyBRL;
  readonly formatQty = formatNumberBR;

  ngOnInit(): void {
    this.loadProducts();
    this.loadMaterials();
  }

  loadProducts(): void {
    this.loading.set(true);
    this.api
      .getProducts({
        search: this.search().trim() || undefined,
        lowStockOnly: this.lowStockOnly(),
        limit: 100,
      })
      .subscribe({
        next: (res) => {
          this.products.set(res.data);
          this.loading.set(false);
        },
        error: (err) => {
          this.errorMessage.set(extractErrorMessage(err));
          this.loading.set(false);
        },
      });
  }

  loadMaterials(): void {
    this.api.getMaterials({ limit: 100 }).subscribe({
      next: (res) => this.availableMaterials.set(res.data),
    });
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.productName.set('');
    this.stockQuantity.set(0);
    this.minStock.set(0);
    this.salePrice.set(0);
    this.salePriceEditedManually.set(false);
    this.recipeRows.set([{ materialId: '', quantity: 1 }]);
    this.showFormModal.set(true);
  }

  openEditModal(item: ProductItem): void {
    this.editingId.set(item.id);
    this.productName.set(item.name);
    this.stockQuantity.set(item.stockQuantity);
    this.minStock.set(item.minStock);
    this.salePrice.set(item.salePrice);
    this.salePriceEditedManually.set(true);
    this.recipeRows.set(
      item.materials.map((m) => ({ materialId: m.materialId, quantity: m.quantity })),
    );
    this.showFormModal.set(true);
  }

  addRecipeRow(): void {
    this.recipeRows.update((rows) => [...rows, { materialId: '', quantity: 1 }]);
  }

  removeRecipeRow(index: number): void {
    this.recipeRows.update((rows) => rows.filter((_, i) => i !== index));
    this.syncSuggestedPriceIfAuto();
  }

  updateRowMaterial(index: number, materialId: string): void {
    this.recipeRows.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, materialId } : row)),
    );
    this.syncSuggestedPriceIfAuto();
  }

  updateRowQuantity(index: number, quantity: number): void {
    this.recipeRows.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, quantity } : row)),
    );
    this.syncSuggestedPriceIfAuto();
  }

  onManualSalePriceChange(value: number): void {
    this.salePriceEditedManually.set(true);
    this.salePrice.set(value);
  }

  rowSubtotal(row: RecipeRow): number {
    const mat = this.availableMaterials().find((m) => m.id === row.materialId);
    if (!mat) return 0;
    return Math.round((row.quantity * mat.totalValue + Number.EPSILON) * 100) / 100;
  }

  computedMaterialsTotal(): number {
    const sum = this.recipeRows().reduce((acc, row) => acc + this.rowSubtotal(row), 0);
    return Math.round((sum + Number.EPSILON) * 100) / 100;
  }

  applySuggestedSalePrice(): void {
    this.salePrice.set(this.computedMaterialsTotal());
    this.salePriceEditedManually.set(false);
  }

  private syncSuggestedPriceIfAuto(): void {
    if (!this.salePriceEditedManually()) {
      this.salePrice.set(this.computedMaterialsTotal());
    }
  }

  saveProduct(): void {
    const validMaterials = this.recipeRows().filter((r) => r.materialId && r.quantity > 0);
    if (!this.productName().trim() || validMaterials.length === 0) {
      this.errorMessage.set(
        'Informe o nome do produto e adicione ao menos um material com quantidade maior que zero.',
      );
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);

    const payload = {
      name: this.productName().trim(),
      stockQuantity: Math.trunc(Number(this.stockQuantity() || 0)),
      minStock: Math.max(0, Math.trunc(Number(this.minStock() || 0))),
      salePrice: Number(this.salePrice() || 0),
      materials: validMaterials.map((r) => ({
        materialId: r.materialId,
        quantity: Number(r.quantity),
      })),
    };

    const id = this.editingId();
    const req$ = id ? this.api.updateProduct(id, payload) : this.api.createProduct(payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.showFormModal.set(false);
        this.feedbackMessage.set(
          id ? 'Produto atualizado com sucesso.' : 'Produto cadastrado com sucesso.',
        );
        this.loadProducts();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }

  openStockModal(item: ProductItem): void {
    this.stockModalProduct.set(item);
    this.stockForm.reset({ operation: 'ADD', quantity: 1, reason: '' });
  }

  submitStockAdjustment(): void {
    const target = this.stockModalProduct();
    if (!target || this.stockForm.invalid || this.saving()) return;
    this.saving.set(true);

    const raw = this.stockForm.getRawValue();
    this.api
      .adjustProductStock(target.id, {
        operation: raw.operation,
        quantity: Math.trunc(Number(raw.quantity)),
        reason: raw.reason.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.stockModalProduct.set(null);
          this.feedbackMessage.set('Estoque do produto atualizado com sucesso.');
          this.loadProducts();
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(extractErrorMessage(err));
        },
      });
  }

  deleteProduct(item: ProductItem): void {
    if (!confirm(`Deseja realmente excluir o produto "${item.name}"?`)) return;
    this.api.deleteProduct(item.id).subscribe({
      next: (res) => {
        this.feedbackMessage.set(res.message);
        this.loadProducts();
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
      },
    });
  }
}
