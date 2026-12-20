import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { QuoteSharePayload } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import {
  extractErrorMessage,
  formatCurrencyBRL,
  formatDateBR,
  formatNumberBR,
  quoteStatusLabel,
} from '../../core/utils/format.util';

@Component({
  selector: 'app-quote-print',
  imports: [RouterLink],
  template: `
    <div class="space-y-6 max-w-3xl mx-auto">
      <!-- Action Bar (hidden when printing) -->
      <div
        class="no-print flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs"
      >
        <a
          routerLink="/orcamentos"
          class="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          ← Voltar para Orçamentos
        </a>
        @if (share()) {
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              (click)="copySummary()"
              class="px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {{ copied() ? 'Resumo copiado!' : 'Copiar resumo' }}
            </button>
            <a
              [href]="share()!.whatsappUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
            >
              Enviar no WhatsApp
            </a>
            <button
              type="button"
              (click)="printPage()"
              class="px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium cursor-pointer"
            >
              Imprimir / Salvar PDF
            </button>
          </div>
        }
      </div>

      @if (errorMessage()) {
        <div
          role="alert"
          class="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm"
        >
          {{ errorMessage() }}
        </div>
      }

      @if (loading()) {
        <div class="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400">
          Carregando orçamento...
        </div>
      } @else if (share()) {
        <!-- Printable Quote Sheet -->
        <article class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <header
            class="bg-navy-900 text-white px-8 py-6 border-b-4 border-gold-500 flex justify-between items-start gap-4"
          >
            <div>
              <p class="text-xs uppercase tracking-widest text-gold-400">
                HK Management • Artigos Religiosos
              </p>
              <h1 class="text-2xl font-bold mt-1">Orçamento {{ share()!.quoteCode }}</h1>
              <p class="text-sm text-slate-200 mt-0.5">{{ share()!.quoteName }}</p>
            </div>
            <div class="text-right text-xs text-slate-300 space-y-1">
              <p>
                Emissão: <strong class="text-white">{{ formatDate(share()!.createdAt) }}</strong>
              </p>
              @if (share()!.validUntil) {
                <p>
                  Validade:
                  <strong class="text-white">{{ formatDate(share()!.validUntil) }}</strong>
                </p>
              }
              <p>
                Status: <strong class="text-gold-400">{{ statusLabel(share()!.status) }}</strong>
              </p>
            </div>
          </header>

          <div class="p-8 space-y-6">
            <section class="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p class="text-xs uppercase tracking-wider text-slate-500 font-semibold">Cliente</p>
              <p class="text-base font-semibold text-navy-900 mt-1">{{ share()!.customer.name }}</p>
              <p class="text-sm text-slate-600">{{ share()!.customer.phone }}</p>
            </section>

            @if (share()!.products.length > 0) {
              <section>
                <h2 class="text-sm font-semibold uppercase tracking-wider text-navy-900 mb-3">
                  Produtos
                </h2>
                <table class="min-w-full divide-y divide-slate-200 text-sm">
                  <thead class="bg-slate-50 text-slate-600 text-xs">
                    <tr>
                      <th class="px-3 py-2 text-left">Descrição</th>
                      <th class="px-3 py-2 text-right">Qtd</th>
                      <th class="px-3 py-2 text-right">Valor Unit.</th>
                      <th class="px-3 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    @for (p of share()!.products; track $index) {
                      <tr>
                        <td class="px-3 py-2.5 font-medium text-slate-800">{{ p.name }}</td>
                        <td class="px-3 py-2.5 text-right tabular-nums">{{ p.quantity }} un</td>
                        <td class="px-3 py-2.5 text-right tabular-nums">
                          {{ formatBRL(p.unitPrice) }}
                        </td>
                        <td class="px-3 py-2.5 text-right tabular-nums font-medium">
                          {{ formatBRL(p.totalPrice) }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </section>
            }

            @if (share()!.materials.length > 0) {
              <section>
                <h2 class="text-sm font-semibold uppercase tracking-wider text-navy-900 mb-3">
                  Itens Adicionais / Personalização
                </h2>
                <table class="min-w-full divide-y divide-slate-200 text-sm">
                  <thead class="bg-slate-50 text-slate-600 text-xs">
                    <tr>
                      <th class="px-3 py-2 text-left">Item</th>
                      <th class="px-3 py-2 text-right">Qtd</th>
                      <th class="px-3 py-2 text-right">Valor Unit.</th>
                      <th class="px-3 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    @for (m of share()!.materials; track $index) {
                      <tr>
                        <td class="px-3 py-2.5 font-medium text-slate-800">{{ m.name }}</td>
                        <td class="px-3 py-2.5 text-right tabular-nums">
                          {{ formatQty(m.quantity) }} {{ m.unitMeasure }}
                        </td>
                        <td class="px-3 py-2.5 text-right tabular-nums">
                          {{ formatBRL(m.unitPrice) }}
                        </td>
                        <td class="px-3 py-2.5 text-right tabular-nums font-medium">
                          {{ formatBRL(m.totalPrice) }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </section>
            }

            @if (share()!.notes) {
              <section class="p-4 rounded-xl bg-gold-50 border border-gold-400/40">
                <p class="text-xs font-semibold uppercase tracking-wider text-navy-900">
                  Observações
                </p>
                <p class="text-sm text-slate-700 mt-1 whitespace-pre-line">{{ share()!.notes }}</p>
              </section>
            }

            <section class="border-t border-slate-200 pt-5 flex justify-end">
              <div class="w-full max-w-xs space-y-2 text-sm">
                <div class="flex justify-between text-slate-600">
                  <span>Subtotal Produtos</span>
                  <span class="tabular-nums">{{ formatBRL(share()!.productsSubtotal) }}</span>
                </div>
                <div class="flex justify-between text-slate-600">
                  <span>Subtotal Itens Adicionais</span>
                  <span class="tabular-nums">{{ formatBRL(share()!.materialsSubtotal) }}</span>
                </div>
                @if (share()!.discountAmount > 0) {
                  <div class="flex justify-between text-rose-600">
                    <span>Desconto</span>
                    <span class="tabular-nums">-{{ formatBRL(share()!.discountAmount) }}</span>
                  </div>
                }
                <div
                  class="flex justify-between text-lg font-bold text-navy-900 border-t border-slate-200 pt-2"
                >
                  <span>Total</span>
                  <span class="tabular-nums">{{ formatBRL(share()!.totalAmount) }}</span>
                </div>
              </div>
            </section>
          </div>
        </article>
      }
    </div>
  `,
})
export class QuotePrintComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ApiService);

  readonly share = signal<QuoteSharePayload | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly copied = signal(false);

  readonly formatBRL = formatCurrencyBRL;
  readonly formatDate = formatDateBR;
  readonly formatQty = formatNumberBR;
  readonly statusLabel = quoteStatusLabel;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('Orçamento não informado.');
      this.loading.set(false);
      return;
    }

    this.api.getQuoteShare(id).subscribe({
      next: (payload) => {
        this.share.set(payload);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(extractErrorMessage(err));
        this.loading.set(false);
      },
    });
  }

  printPage(): void {
    window.print();
  }

  async copySummary(): Promise<void> {
    const text = this.share()?.whatsappText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2500);
    } catch {
      this.errorMessage.set('Não foi possível copiar automaticamente.');
    }
  }
}
