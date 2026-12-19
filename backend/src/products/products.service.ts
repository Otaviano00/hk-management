import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType, StockTargetType } from '@prisma/client';
import { buildPaginatedResponse, PaginatedResponse } from '../common/dto/pagination-query.dto';
import { StockAdjustmentOperation } from '../common/dto/stock-adjustment.dto';
import { roundMoney, roundQty, toNumber } from '../common/utils/number.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateProductDto,
  ProductMaterialInputDto,
  ProductsQueryDto,
  ProductStockAdjustmentDto,
  UpdateProductDto,
} from './dto/product.dto';

export interface ProductMaterialItemResponse {
  materialId: string;
  materialName: string;
  unitMeasure: string;
  quantity: number;
  materialTotalValue: number;
  subtotal: number;
}

export interface ProductResponse {
  id: string;
  name: string;
  stockQuantity: number;
  minStock: number;
  isLowStock: boolean;
  materialsTotalValue: number;
  salePrice: number;
  isActive: boolean;
  materials: ProductMaterialItemResponse[];
  createdAt: Date;
  updatedAt: Date;
}

type ProductWithMaterials = Prisma.ProductGetPayload<{
  include: {
    materials: {
      include: {
        material: true;
      };
    };
  };
}>;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  serializeProduct(product: ProductWithMaterials): ProductResponse {
    const materials: ProductMaterialItemResponse[] = product.materials.map((pm) => {
      const quantity = roundQty(toNumber(pm.quantity));
      const materialTotalValue = roundMoney(toNumber(pm.material.totalValue));
      const subtotal = roundMoney(quantity * materialTotalValue);
      return {
        materialId: pm.materialId,
        materialName: pm.material.name,
        unitMeasure: pm.material.unitMeasure,
        quantity,
        materialTotalValue,
        subtotal,
      };
    });

    const materialsTotalValue = roundMoney(materials.reduce((acc, item) => acc + item.subtotal, 0));

    return {
      id: product.id,
      name: product.name,
      stockQuantity: product.stockQuantity,
      minStock: product.minStock,
      isLowStock: product.stockQuantity <= product.minStock,
      materialsTotalValue,
      salePrice: roundMoney(toNumber(product.salePrice)),
      isActive: product.isActive,
      materials,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  private async validateAndMapMaterials(items: ProductMaterialInputDto[]) {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.materialId)) {
        throw new BadRequestException(
          'Não é permitido repetir o mesmo material na composição do produto.',
        );
      }
      seen.add(item.materialId);
    }

    const materialIds = Array.from(seen);
    const dbMaterials = await this.prisma.material.findMany({
      where: { id: { in: materialIds } },
    });

    if (dbMaterials.length !== materialIds.length) {
      throw new NotFoundException('Um ou mais materiais informados não foram encontrados.');
    }

    const map = new Map(dbMaterials.map((m) => [m.id, m]));
    const materialsTotalValue = roundMoney(
      items.reduce((acc, item) => {
        const mat = map.get(item.materialId)!;
        return acc + roundQty(item.quantity) * toNumber(mat.totalValue);
      }, 0),
    );

    return { materialsTotalValue };
  }

  async findAll(query: ProductsQueryDto): Promise<PaginatedResponse<ProductResponse>> {
    const { page, limit, search, lowStockOnly, includeInactive } = query;
    const where: Prisma.ProductWhereInput = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(search?.trim() ? { name: { contains: search.trim(), mode: 'insensitive' } } : {}),
    };

    const include = {
      materials: {
        include: { material: true },
        orderBy: { material: { name: 'asc' as const } },
      },
    };

    if (lowStockOnly) {
      const all = await this.prisma.product.findMany({
        where,
        include,
        orderBy: { name: 'asc' },
      });
      const filtered = all.filter((p) => p.stockQuantity <= p.minStock);
      const paged = filtered
        .slice((page - 1) * limit, page * limit)
        .map((p) => this.serializeProduct(p));
      return buildPaginatedResponse(paged, filtered.length, page, limit);
    }

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginatedResponse(
      products.map((p) => this.serializeProduct(p)),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string): Promise<ProductResponse> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        materials: {
          include: { material: true },
          orderBy: { material: { name: 'asc' } },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado.');
    }

    return this.serializeProduct(product);
  }

  async create(dto: CreateProductDto): Promise<ProductResponse> {
    const name = dto.name.trim();
    const existing = await this.prisma.product.findUnique({ where: { name } });
    if (existing) {
      throw new ConflictException('Já existe um produto cadastrado com este nome.');
    }

    const { materialsTotalValue } = await this.validateAndMapMaterials(dto.materials);
    const salePrice = dto.salePrice !== undefined ? roundMoney(dto.salePrice) : materialsTotalValue;

    const created = await this.prisma.product.create({
      data: {
        name,
        stockQuantity: dto.stockQuantity ?? 0,
        minStock: dto.minStock ?? 0,
        salePrice,
        materials: {
          create: dto.materials.map((item) => ({
            materialId: item.materialId,
            quantity: roundQty(item.quantity),
          })),
        },
      },
      include: {
        materials: {
          include: { material: true },
          orderBy: { material: { name: 'asc' } },
        },
      },
    });

    return this.serializeProduct(created);
  }

  async update(id: string, dto: UpdateProductDto): Promise<ProductResponse> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Produto não encontrado.');
    }

    const name = dto.name !== undefined ? dto.name.trim() : existing.name;
    if (name !== existing.name) {
      const duplicate = await this.prisma.product.findUnique({ where: { name } });
      if (duplicate) {
        throw new ConflictException('Já existe um produto cadastrado com este nome.');
      }
    }

    if (dto.materials) {
      await this.validateAndMapMaterials(dto.materials);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.materials) {
        await tx.productMaterial.deleteMany({ where: { productId: id } });
      }

      return tx.product.update({
        where: { id },
        data: {
          name,
          ...(dto.stockQuantity !== undefined ? { stockQuantity: dto.stockQuantity } : {}),
          ...(dto.minStock !== undefined ? { minStock: dto.minStock } : {}),
          ...(dto.salePrice !== undefined ? { salePrice: roundMoney(dto.salePrice) } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.materials
            ? {
                materials: {
                  create: dto.materials.map((item) => ({
                    materialId: item.materialId,
                    quantity: roundQty(item.quantity),
                  })),
                },
              }
            : {}),
        },
        include: {
          materials: {
            include: { material: true },
            orderBy: { material: { name: 'asc' } },
          },
        },
      });
    });

    return this.serializeProduct(updated);
  }

  async adjustStock(id: string, dto: ProductStockAdjustmentDto, userId: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Produto não encontrado.');
    }

    const previousQuantity = existing.stockQuantity;
    let newQuantity: number;

    if (dto.operation === StockAdjustmentOperation.ADD) {
      newQuantity = previousQuantity + dto.quantity;
    } else if (dto.operation === StockAdjustmentOperation.SUBTRACT) {
      newQuantity = previousQuantity - dto.quantity;
    } else {
      newQuantity = dto.quantity;
    }

    const quantityDelta = newQuantity - previousQuantity;

    const { updatedProduct, movement } = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id },
        data: { stockQuantity: newQuantity },
        include: {
          materials: {
            include: { material: true },
            orderBy: { material: { name: 'asc' } },
          },
        },
      });

      const createdMovement = await tx.stockMovement.create({
        data: {
          targetType: StockTargetType.PRODUCT,
          productId: id,
          userId,
          movementType: StockMovementType.MANUAL_ADJUSTMENT,
          quantityDelta,
          previousQuantity,
          newQuantity,
          reason: dto.reason?.trim() || null,
        },
      });

      return { updatedProduct: updated, movement: createdMovement };
    });

    return {
      product: this.serializeProduct(updatedProduct),
      movement: {
        id: movement.id,
        previousQuantity,
        quantityDelta,
        newQuantity,
        reason: movement.reason,
        createdAt: movement.createdAt,
      },
    };
  }

  async remove(id: string): Promise<{ deleted: boolean; message: string }> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: {
        _count: { select: { quoteProducts: true, stockMovements: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException('Produto não encontrado.');
    }

    if (existing._count.quoteProducts > 0) {
      throw new ConflictException(
        'Não é possível excluir este produto pois ele está vinculado a orçamentos. Você pode inativá-lo.',
      );
    }

    if (existing._count.stockMovements > 0) {
      await this.prisma.product.update({
        where: { id },
        data: { isActive: false },
      });
      return {
        deleted: false,
        message: 'Produto possui histórico de estoque e foi inativado.',
      };
    }

    await this.prisma.product.delete({ where: { id } });
    return { deleted: true, message: 'Produto removido com sucesso.' };
  }
}
