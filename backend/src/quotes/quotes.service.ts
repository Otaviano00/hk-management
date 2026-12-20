import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DiscountType,
  Prisma,
  QuoteStatus,
  Role,
  StockMovementType,
  StockTargetType,
} from '@prisma/client';
import { buildPaginatedResponse } from '../common/dto/pagination-query.dto';
import { roundMoney, roundQty, toNumber } from '../common/utils/number.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateQuoteDto,
  QuoteMaterialInputDto,
  QuoteProductInputDto,
  QuotesQueryDto,
  UpdateQuoteDto,
} from './dto/quote.dto';

export interface StockAlert {
  targetType: StockTargetType;
  targetId: string;
  name: string;
  currentStock: number;
  minStock: number;
  severity: 'LOW_STOCK' | 'NEGATIVE_STOCK';
  message: string;
}

type QuoteWithRelations = Prisma.QuoteGetPayload<{
  include: {
    customer: true;
    createdByUser: { select: { id: true; name: true } };
    products: true;
    materials: true;
  };
}>;

const QUOTE_INCLUDE = {
  customer: true,
  createdByUser: { select: { id: true, name: true } },
  products: true,
  materials: true,
} satisfies Prisma.QuoteInclude;

const ALLOWED_TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  [QuoteStatus.DRAFT]: [QuoteStatus.SENT, QuoteStatus.APPROVED, QuoteStatus.CANCELLED],
  [QuoteStatus.SENT]: [QuoteStatus.DRAFT, QuoteStatus.APPROVED, QuoteStatus.CANCELLED],
  [QuoteStatus.APPROVED]: [QuoteStatus.CANCELLED],
  [QuoteStatus.CANCELLED]: [],
};

@Injectable()
export class QuotesService {
  constructor(private readonly prisma: PrismaService) {}

  formatQuoteCode(code: number): string {
    return `#${String(code).padStart(4, '0')}`;
  }

  formatBrl(value: number): string {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  }

  normalizeBrazilPhone(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 11) {
      return `55${digits}`;
    }
    return digits;
  }

  calculateDiscountAndTotal(
    productsSubtotal: number,
    materialsSubtotal: number,
    discountType: DiscountType,
    discountValue: number,
  ): { discountAmount: number; totalAmount: number } {
    const grossTotal = roundMoney(productsSubtotal + materialsSubtotal);

    if (discountType === DiscountType.PERCENT && discountValue > 100) {
      throw new BadRequestException('O desconto percentual não pode ser maior que 100%.');
    }

    const discountAmount =
      discountType === DiscountType.PERCENT
        ? roundMoney(grossTotal * (discountValue / 100))
        : roundMoney(Math.min(discountValue, grossTotal));

    const totalAmount = roundMoney(Math.max(0, grossTotal - discountAmount));
    return { discountAmount, totalAmount };
  }

  validateStatusTransition(current: QuoteStatus, next: QuoteStatus): void {
    if (current === next) {
      throw new BadRequestException('O orçamento já se encontra neste status.');
    }

    if (!ALLOWED_TRANSITIONS[current].includes(next)) {
      throw new BadRequestException(
        `Transição de status inválida: não é permitido alterar de ${current} para ${next}.`,
      );
    }
  }

  serializeQuote(quote: QuoteWithRelations, role: Role) {
    return {
      id: quote.id,
      code: quote.code,
      formattedCode: this.formatQuoteCode(quote.code),
      name: quote.name,
      status: quote.status,
      validUntil: quote.validUntil ? quote.validUntil.toISOString().slice(0, 10) : null,
      notes: quote.notes,
      customer: {
        id: quote.customer.id,
        name: quote.customer.name,
        phone: quote.customer.phone,
      },
      createdBy: quote.createdByUser,
      products: quote.products.map((p) => ({
        id: p.id,
        productId: p.productId,
        productName: p.productNameSnapshot,
        quantity: p.quantity,
        unitPrice: roundMoney(toNumber(p.unitPrice)),
        totalPrice: roundMoney(toNumber(p.totalPrice)),
        ...(role === Role.ADMIN
          ? { materialsCostSnapshot: roundMoney(toNumber(p.materialsCostSnapshot)) }
          : {}),
      })),
      materials: quote.materials.map((m) => ({
        id: m.id,
        materialId: m.materialId,
        materialName: m.materialNameSnapshot,
        unitMeasure: m.unitMeasureSnapshot,
        quantity: roundQty(toNumber(m.quantity)),
        unitPrice: roundMoney(toNumber(m.unitPrice)),
        totalPrice: roundMoney(toNumber(m.totalPrice)),
        ...(role === Role.ADMIN
          ? {
              unitCostSnapshot: roundMoney(toNumber(m.unitCostSnapshot)),
              expenseSnapshot: roundMoney(toNumber(m.expenseSnapshot)),
              profitSnapshot: roundMoney(toNumber(m.profitSnapshot)),
            }
          : {}),
      })),
      productsSubtotal: roundMoney(toNumber(quote.productsSubtotal)),
      materialsSubtotal: roundMoney(toNumber(quote.materialsSubtotal)),
      discountType: quote.discountType,
      discountValue: roundMoney(toNumber(quote.discountValue)),
      discountAmount: roundMoney(toNumber(quote.discountAmount)),
      totalAmount: roundMoney(toNumber(quote.totalAmount)),
      approvedAt: quote.approvedAt,
      cancelledAt: quote.cancelledAt,
      createdAt: quote.createdAt,
      updatedAt: quote.updatedAt,
    };
  }

  private async prepareQuoteItems(
    productInputs: QuoteProductInputDto[],
    materialInputs: QuoteMaterialInputDto[],
  ) {
    if (productInputs.length === 0 && materialInputs.length === 0) {
      throw new BadRequestException(
        'O orçamento deve conter ao menos um produto ou um material avulso.',
      );
    }

    const productIds = Array.from(new Set(productInputs.map((p) => p.productId)));
    const dbProducts = productIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: productIds } },
          include: {
            materials: {
              include: { material: true },
            },
          },
        })
      : [];

    if (dbProducts.length !== productIds.length) {
      throw new NotFoundException('Um ou mais produtos informados não foram encontrados.');
    }

    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    const materialIds = Array.from(new Set(materialInputs.map((m) => m.materialId)));
    const dbMaterials = materialIds.length
      ? await this.prisma.material.findMany({
          where: { id: { in: materialIds } },
        })
      : [];

    if (dbMaterials.length !== materialIds.length) {
      throw new NotFoundException('Um ou mais materiais informados não foram encontrados.');
    }

    const materialMap = new Map(dbMaterials.map((m) => [m.id, m]));

    const preparedProducts = productInputs.map((item) => {
      const product = productMap.get(item.productId)!;
      const materialsCost = roundMoney(
        product.materials.reduce(
          (acc, pm) => acc + toNumber(pm.quantity) * toNumber(pm.material.totalValue),
          0,
        ),
      );
      const unitPrice =
        item.unitPrice !== undefined
          ? roundMoney(item.unitPrice)
          : roundMoney(toNumber(product.salePrice));
      const totalPrice = roundMoney(item.quantity * unitPrice);

      return {
        productId: product.id,
        productNameSnapshot: product.name,
        quantity: item.quantity,
        unitPrice,
        materialsCostSnapshot: materialsCost,
        totalPrice,
      };
    });

    const preparedMaterials = materialInputs.map((item) => {
      const material = materialMap.get(item.materialId)!;
      const quantity = roundQty(item.quantity);
      const unitPrice =
        item.unitPrice !== undefined
          ? roundMoney(item.unitPrice)
          : roundMoney(toNumber(material.totalValue));
      const totalPrice = roundMoney(quantity * unitPrice);

      return {
        materialId: material.id,
        materialNameSnapshot: material.name,
        unitMeasureSnapshot: material.unitMeasure,
        quantity,
        unitPrice,
        unitCostSnapshot: roundMoney(toNumber(material.unitCost)),
        expenseSnapshot: roundMoney(toNumber(material.expenseValue)),
        profitSnapshot: roundMoney(toNumber(material.profitValue)),
        totalPrice,
      };
    });

    const productsSubtotal = roundMoney(
      preparedProducts.reduce((acc, item) => acc + item.totalPrice, 0),
    );
    const materialsSubtotal = roundMoney(
      preparedMaterials.reduce((acc, item) => acc + item.totalPrice, 0),
    );

    return {
      preparedProducts,
      preparedMaterials,
      productsSubtotal,
      materialsSubtotal,
    };
  }

  async findAll(query: QuotesQueryDto, role: Role) {
    const { page, limit, search, status, customerId, fromDate, toDate } = query;
    const where: Prisma.QuoteWhereInput = {
      ...(status ? { status } : {}),
      ...(customerId ? { customerId } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: new Date(`${fromDate.slice(0, 10)}T00:00:00.000Z`) } : {}),
              ...(toDate ? { lte: new Date(`${toDate.slice(0, 10)}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { customer: { name: { contains: search.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [quotes, total] = await Promise.all([
      this.prisma.quote.findMany({
        where,
        include: QUOTE_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.quote.count({ where }),
    ]);

    return buildPaginatedResponse(
      quotes.map((q) => this.serializeQuote(q, role)),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string, role: Role) {
    const quote = await this.prisma.quote.findUnique({
      where: { id },
      include: QUOTE_INCLUDE,
    });

    if (!quote) {
      throw new NotFoundException('Orçamento não encontrado.');
    }

    return this.serializeQuote(quote, role);
  }

  async create(dto: CreateQuoteDto, userId: string, role: Role) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) {
      throw new NotFoundException('Cliente não encontrado. Cadastre o cliente antes do orçamento.');
    }

    const { preparedProducts, preparedMaterials, productsSubtotal, materialsSubtotal } =
      await this.prepareQuoteItems(dto.products ?? [], dto.materials ?? []);

    const discountType = dto.discountType ?? DiscountType.FIXED;
    const discountValue = roundMoney(dto.discountValue ?? 0);
    const { discountAmount, totalAmount } = this.calculateDiscountAndTotal(
      productsSubtotal,
      materialsSubtotal,
      discountType,
      discountValue,
    );

    const created = await this.prisma.quote.create({
      data: {
        name: dto.name.trim(),
        customerId: dto.customerId,
        createdByUserId: userId,
        status: QuoteStatus.DRAFT,
        validUntil: dto.validUntil
          ? new Date(`${dto.validUntil.slice(0, 10)}T00:00:00.000Z`)
          : null,
        notes: dto.notes?.trim() || null,
        productsSubtotal,
        materialsSubtotal,
        discountType,
        discountValue,
        discountAmount,
        totalAmount,
        products: { create: preparedProducts },
        materials: { create: preparedMaterials },
      },
      include: QUOTE_INCLUDE,
    });

    return this.serializeQuote(created, role);
  }

  async update(id: string, dto: UpdateQuoteDto, role: Role) {
    const existing = await this.prisma.quote.findUnique({
      where: { id },
      include: QUOTE_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException('Orçamento não encontrado.');
    }

    if (existing.status !== QuoteStatus.DRAFT && existing.status !== QuoteStatus.SENT) {
      throw new BadRequestException(
        'Somente orçamentos em Rascunho ou Enviado podem ser editados.',
      );
    }

    if (dto.customerId !== undefined && dto.customerId !== existing.customerId) {
      const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
      if (!customer) {
        throw new NotFoundException('Cliente não encontrado.');
      }
    }

    const hasItemsUpdate = dto.products !== undefined || dto.materials !== undefined;
    let productsSubtotal = toNumber(existing.productsSubtotal);
    let materialsSubtotal = toNumber(existing.materialsSubtotal);
    let preparedProducts:
      | Array<{
          productId: string;
          productNameSnapshot: string;
          quantity: number;
          unitPrice: number;
          materialsCostSnapshot: number;
          totalPrice: number;
        }>
      | undefined;
    let preparedMaterials:
      | Array<{
          materialId: string;
          materialNameSnapshot: string;
          unitMeasureSnapshot: string;
          quantity: number;
          unitPrice: number;
          unitCostSnapshot: number;
          expenseSnapshot: number;
          profitSnapshot: number;
          totalPrice: number;
        }>
      | undefined;

    if (hasItemsUpdate) {
      const nextProducts: QuoteProductInputDto[] =
        dto.products ??
        existing.products.map((p) => ({
          productId: p.productId,
          quantity: p.quantity,
          unitPrice: toNumber(p.unitPrice),
        }));
      const nextMaterials: QuoteMaterialInputDto[] =
        dto.materials ??
        existing.materials.map((m) => ({
          materialId: m.materialId,
          quantity: toNumber(m.quantity),
          unitPrice: toNumber(m.unitPrice),
        }));

      const prepared = await this.prepareQuoteItems(nextProducts, nextMaterials);
      preparedProducts = prepared.preparedProducts;
      preparedMaterials = prepared.preparedMaterials;
      productsSubtotal = prepared.productsSubtotal;
      materialsSubtotal = prepared.materialsSubtotal;
    }

    const discountType = dto.discountType ?? existing.discountType;
    const discountValue =
      dto.discountValue !== undefined
        ? roundMoney(dto.discountValue)
        : roundMoney(toNumber(existing.discountValue));

    const { discountAmount, totalAmount } = this.calculateDiscountAndTotal(
      productsSubtotal,
      materialsSubtotal,
      discountType,
      discountValue,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      if (hasItemsUpdate) {
        await tx.quoteProduct.deleteMany({ where: { quoteId: id } });
        await tx.quoteMaterial.deleteMany({ where: { quoteId: id } });
      }

      return tx.quote.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...(dto.validUntil !== undefined
            ? {
                validUntil: dto.validUntil
                  ? new Date(`${dto.validUntil.slice(0, 10)}T00:00:00.000Z`)
                  : null,
              }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          productsSubtotal,
          materialsSubtotal,
          discountType,
          discountValue,
          discountAmount,
          totalAmount,
          ...(preparedProducts ? { products: { create: preparedProducts } } : {}),
          ...(preparedMaterials ? { materials: { create: preparedMaterials } } : {}),
        },
        include: QUOTE_INCLUDE,
      });
    });

    return this.serializeQuote(updated, role);
  }

  async updateStatus(id: string, nextStatus: QuoteStatus, userId: string, role: Role) {
    const existing = await this.prisma.quote.findUnique({
      where: { id },
      include: QUOTE_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException('Orçamento não encontrado.');
    }

    this.validateStatusTransition(existing.status, nextStatus);

    if (nextStatus === QuoteStatus.APPROVED) {
      return this.approveQuote(existing, userId, role);
    }

    if (nextStatus === QuoteStatus.CANCELLED && existing.status === QuoteStatus.APPROVED) {
      return this.cancelApprovedQuote(existing, userId, role);
    }

    const updated = await this.prisma.quote.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === QuoteStatus.CANCELLED ? { cancelledAt: new Date() } : {}),
      },
      include: QUOTE_INCLUDE,
    });

    return {
      quote: this.serializeQuote(updated, role),
      stockAlerts: [] as StockAlert[],
    };
  }

  private async approveQuote(quote: QuoteWithRelations, userId: string, role: Role) {
    const formattedCode = this.formatQuoteCode(quote.code);

    return this.prisma.$transaction(async (tx) => {
      const touchedProductIds = new Set<string>();
      const touchedMaterialIds = new Set<string>();

      for (const qp of quote.products) {
        const product = await tx.product.findUnique({
          where: { id: qp.productId },
          include: {
            materials: {
              include: { material: true },
            },
          },
        });

        if (!product) {
          throw new NotFoundException(`Produto "${qp.productNameSnapshot}" não encontrado.`);
        }

        const availableReady = Math.max(0, product.stockQuantity);
        const fromReady = Math.min(availableReady, qp.quantity);
        const toProduce = qp.quantity - fromReady;

        if (fromReady > 0) {
          const previousQuantity = product.stockQuantity;
          const newQuantity = previousQuantity - fromReady;
          await tx.product.update({
            where: { id: product.id },
            data: { stockQuantity: newQuantity },
          });
          await tx.stockMovement.create({
            data: {
              targetType: StockTargetType.PRODUCT,
              productId: product.id,
              quoteId: quote.id,
              userId,
              movementType: StockMovementType.QUOTE_APPROVAL,
              quantityDelta: -fromReady,
              previousQuantity,
              newQuantity,
              reason: `Aprovação do orçamento ${formattedCode}`,
            },
          });
          touchedProductIds.add(product.id);
        }

        if (toProduce > 0) {
          for (const pm of product.materials) {
            const material = await tx.material.findUnique({ where: { id: pm.materialId } });
            if (!material) continue;

            const needed = roundQty(toProduce * toNumber(pm.quantity));
            const previousQuantity = roundQty(toNumber(material.stockQuantity));
            const newQuantity = roundQty(previousQuantity - needed);

            await tx.material.update({
              where: { id: material.id },
              data: { stockQuantity: newQuantity },
            });
            await tx.stockMovement.create({
              data: {
                targetType: StockTargetType.MATERIAL,
                materialId: material.id,
                quoteId: quote.id,
                userId,
                movementType: StockMovementType.QUOTE_APPROVAL,
                quantityDelta: -needed,
                previousQuantity,
                newQuantity,
                reason: `Produção sob encomenda (${toProduce}x ${product.name}) - Orçamento ${formattedCode}`,
              },
            });
            touchedMaterialIds.add(material.id);
          }
        }
      }

      for (const qm of quote.materials) {
        const material = await tx.material.findUnique({ where: { id: qm.materialId } });
        if (!material) {
          throw new NotFoundException(`Material "${qm.materialNameSnapshot}" não encontrado.`);
        }

        const needed = roundQty(toNumber(qm.quantity));
        const previousQuantity = roundQty(toNumber(material.stockQuantity));
        const newQuantity = roundQty(previousQuantity - needed);

        await tx.material.update({
          where: { id: material.id },
          data: { stockQuantity: newQuantity },
        });
        await tx.stockMovement.create({
          data: {
            targetType: StockTargetType.MATERIAL,
            materialId: material.id,
            quoteId: quote.id,
            userId,
            movementType: StockMovementType.QUOTE_APPROVAL,
            quantityDelta: -needed,
            previousQuantity,
            newQuantity,
            reason: `Item adicional - Orçamento ${formattedCode}`,
          },
        });
        touchedMaterialIds.add(material.id);
      }

      const updatedQuote = await tx.quote.update({
        where: { id: quote.id },
        data: {
          status: QuoteStatus.APPROVED,
          approvedAt: new Date(),
        },
        include: QUOTE_INCLUDE,
      });

      const stockAlerts: StockAlert[] = [];

      if (touchedProductIds.size > 0) {
        const products = await tx.product.findMany({
          where: { id: { in: Array.from(touchedProductIds) } },
        });
        for (const p of products) {
          if (p.stockQuantity < 0) {
            stockAlerts.push({
              targetType: StockTargetType.PRODUCT,
              targetId: p.id,
              name: p.name,
              currentStock: p.stockQuantity,
              minStock: p.minStock,
              severity: 'NEGATIVE_STOCK',
              message: `Estoque de "${p.name}" ficou negativo (${p.stockQuantity} un).`,
            });
          } else if (p.stockQuantity <= p.minStock) {
            stockAlerts.push({
              targetType: StockTargetType.PRODUCT,
              targetId: p.id,
              name: p.name,
              currentStock: p.stockQuantity,
              minStock: p.minStock,
              severity: 'LOW_STOCK',
              message: `Estoque de "${p.name}" atingiu o mínimo (${p.stockQuantity} un).`,
            });
          }
        }
      }

      if (touchedMaterialIds.size > 0) {
        const materials = await tx.material.findMany({
          where: { id: { in: Array.from(touchedMaterialIds) } },
        });
        for (const m of materials) {
          const currentStock = roundQty(toNumber(m.stockQuantity));
          const minStock = roundQty(toNumber(m.minStock));
          if (currentStock < 0) {
            stockAlerts.push({
              targetType: StockTargetType.MATERIAL,
              targetId: m.id,
              name: m.name,
              currentStock,
              minStock,
              severity: 'NEGATIVE_STOCK',
              message: `Estoque de "${m.name}" ficou negativo (${currentStock} ${m.unitMeasure}).`,
            });
          } else if (currentStock <= minStock) {
            stockAlerts.push({
              targetType: StockTargetType.MATERIAL,
              targetId: m.id,
              name: m.name,
              currentStock,
              minStock,
              severity: 'LOW_STOCK',
              message: `Estoque de "${m.name}" atingiu o mínimo (${currentStock} ${m.unitMeasure}).`,
            });
          }
        }
      }

      return {
        quote: this.serializeQuote(updatedQuote, role),
        stockAlerts,
      };
    });
  }

  private async cancelApprovedQuote(quote: QuoteWithRelations, userId: string, role: Role) {
    const formattedCode = this.formatQuoteCode(quote.code);

    return this.prisma.$transaction(async (tx) => {
      const approvalMovements = await tx.stockMovement.findMany({
        where: {
          quoteId: quote.id,
          movementType: StockMovementType.QUOTE_APPROVAL,
        },
        orderBy: { createdAt: 'asc' },
      });

      for (const mov of approvalMovements) {
        const restoreAmount = Math.abs(toNumber(mov.quantityDelta));

        if (mov.targetType === StockTargetType.PRODUCT && mov.productId) {
          const product = await tx.product.findUnique({ where: { id: mov.productId } });
          if (!product) continue;

          const restoreInt = Math.round(restoreAmount);
          const previousQuantity = product.stockQuantity;
          const newQuantity = previousQuantity + restoreInt;

          await tx.product.update({
            where: { id: product.id },
            data: { stockQuantity: newQuantity },
          });
          await tx.stockMovement.create({
            data: {
              targetType: StockTargetType.PRODUCT,
              productId: product.id,
              quoteId: quote.id,
              userId,
              movementType: StockMovementType.QUOTE_CANCELLATION_REVERSAL,
              quantityDelta: restoreInt,
              previousQuantity,
              newQuantity,
              reason: `Estorno por cancelamento do orçamento ${formattedCode}`,
            },
          });
        } else if (mov.targetType === StockTargetType.MATERIAL && mov.materialId) {
          const material = await tx.material.findUnique({ where: { id: mov.materialId } });
          if (!material) continue;

          const restoreQty = roundQty(restoreAmount);
          const previousQuantity = roundQty(toNumber(material.stockQuantity));
          const newQuantity = roundQty(previousQuantity + restoreQty);

          await tx.material.update({
            where: { id: material.id },
            data: { stockQuantity: newQuantity },
          });
          await tx.stockMovement.create({
            data: {
              targetType: StockTargetType.MATERIAL,
              materialId: material.id,
              quoteId: quote.id,
              userId,
              movementType: StockMovementType.QUOTE_CANCELLATION_REVERSAL,
              quantityDelta: restoreQty,
              previousQuantity,
              newQuantity,
              reason: `Estorno por cancelamento do orçamento ${formattedCode}`,
            },
          });
        }
      }

      const updatedQuote = await tx.quote.update({
        where: { id: quote.id },
        data: {
          status: QuoteStatus.CANCELLED,
          cancelledAt: new Date(),
        },
        include: QUOTE_INCLUDE,
      });

      return {
        quote: this.serializeQuote(updatedQuote, role),
        stockAlerts: [] as StockAlert[],
      };
    });
  }

  async getSharePayload(id: string) {
    const quote = await this.prisma.quote.findUnique({
      where: { id },
      include: QUOTE_INCLUDE,
    });

    if (!quote) {
      throw new NotFoundException('Orçamento não encontrado.');
    }

    const quoteCode = this.formatQuoteCode(quote.code);
    const productsSubtotal = roundMoney(toNumber(quote.productsSubtotal));
    const materialsSubtotal = roundMoney(toNumber(quote.materialsSubtotal));
    const discountAmount = roundMoney(toNumber(quote.discountAmount));
    const totalAmount = roundMoney(toNumber(quote.totalAmount));
    const validUntilStr = quote.validUntil ? quote.validUntil.toISOString().slice(0, 10) : null;

    const products = quote.products.map((p) => ({
      name: p.productNameSnapshot,
      quantity: p.quantity,
      unitPrice: roundMoney(toNumber(p.unitPrice)),
      totalPrice: roundMoney(toNumber(p.totalPrice)),
    }));

    const materials = quote.materials.map((m) => ({
      name: m.materialNameSnapshot,
      unitMeasure: m.unitMeasureSnapshot,
      quantity: roundQty(toNumber(m.quantity)),
      unitPrice: roundMoney(toNumber(m.unitPrice)),
      totalPrice: roundMoney(toNumber(m.totalPrice)),
    }));

    const lines: string[] = [
      `Olá ${quote.customer.name}! Segue o orçamento ${quoteCode} - ${quote.name}:`,
    ];

    if (products.length > 0) {
      lines.push('', 'Produtos:');
      for (const p of products) {
        lines.push(`- ${p.quantity}x ${p.name}: ${this.formatBrl(p.totalPrice)}`);
      }
    }

    if (materials.length > 0) {
      lines.push('', 'Itens adicionais:');
      for (const m of materials) {
        lines.push(`- ${m.quantity} ${m.unitMeasure} ${m.name}: ${this.formatBrl(m.totalPrice)}`);
      }
    }

    lines.push('');
    if (discountAmount > 0) {
      lines.push(`Desconto: -${this.formatBrl(discountAmount)}`);
    }
    lines.push(`Total: ${this.formatBrl(totalAmount)}`);

    if (validUntilStr) {
      const [y, m, d] = validUntilStr.split('-');
      lines.push(`Validade: ${d}/${m}/${y}`);
    }

    if (quote.notes) {
      lines.push('', `Observações: ${quote.notes}`);
    }

    const whatsappText = lines.join('\n');
    const normalizedPhone = this.normalizeBrazilPhone(quote.customer.phone);
    const whatsappUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(whatsappText)}`;

    return {
      quoteCode,
      quoteName: quote.name,
      status: quote.status,
      createdAt: quote.createdAt,
      validUntil: validUntilStr,
      customer: {
        name: quote.customer.name,
        phone: quote.customer.phone,
      },
      products,
      materials,
      productsSubtotal,
      materialsSubtotal,
      discountAmount,
      totalAmount,
      notes: quote.notes,
      whatsappText,
      whatsappUrl,
    };
  }

  async remove(id: string): Promise<{ deleted: boolean; message: string }> {
    const existing = await this.prisma.quote.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Orçamento não encontrado.');
    }

    if (existing.status !== QuoteStatus.DRAFT) {
      throw new BadRequestException(
        'Somente orçamentos em Rascunho podem ser excluídos. Para outros status, utilize o cancelamento.',
      );
    }

    await this.prisma.quote.delete({ where: { id } });
    return { deleted: true, message: 'Orçamento removido com sucesso.' };
  }
}
