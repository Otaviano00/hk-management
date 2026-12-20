import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Material, Prisma, Role, StockMovementType, StockTargetType } from '@prisma/client';
import { buildPaginatedResponse, PaginatedResponse } from '../common/dto/pagination-query.dto';
import { StockAdjustmentDto, StockAdjustmentOperation } from '../common/dto/stock-adjustment.dto';
import { roundMoney, roundQty, toNumber } from '../common/utils/number.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMaterialDto, MaterialsQueryDto, UpdateMaterialDto } from './dto/material.dto';

export interface MaterialOperatorResponse {
  id: string;
  name: string;
  unitMeasure: string;
  stockQuantity: number;
  minStock: number;
  isLowStock: boolean;
  totalValue: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MaterialAdminResponse extends MaterialOperatorResponse {
  unitCost: number;
  expenseValue: number;
  profitValue: number;
}

export type MaterialResponse = MaterialOperatorResponse | MaterialAdminResponse;

@Injectable()
export class MaterialsService {
  constructor(private readonly prisma: PrismaService) {}

  calculateTotalValue(unitCost: number, expenseValue: number, profitValue: number): number {
    return roundMoney(unitCost + expenseValue + profitValue);
  }

  serializeMaterial(material: Material, role: Role): MaterialResponse {
    const stockQuantity = roundQty(toNumber(material.stockQuantity));
    const minStock = roundQty(toNumber(material.minStock));
    const base: MaterialOperatorResponse = {
      id: material.id,
      name: material.name,
      unitMeasure: material.unitMeasure,
      stockQuantity,
      minStock,
      isLowStock: stockQuantity <= minStock,
      totalValue: roundMoney(toNumber(material.totalValue)),
      isActive: material.isActive,
      createdAt: material.createdAt,
      updatedAt: material.updatedAt,
    };

    if (role === Role.ADMIN) {
      return {
        ...base,
        unitCost: roundMoney(toNumber(material.unitCost)),
        expenseValue: roundMoney(toNumber(material.expenseValue)),
        profitValue: roundMoney(toNumber(material.profitValue)),
      };
    }

    return base;
  }

  async findAll(
    query: MaterialsQueryDto,
    role: Role,
  ): Promise<PaginatedResponse<MaterialResponse>> {
    const { page, limit, search, lowStockOnly, includeInactive } = query;
    const where: Prisma.MaterialWhereInput = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { unitMeasure: { contains: search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    if (lowStockOnly) {
      const all = await this.prisma.material.findMany({
        where,
        orderBy: { name: 'asc' },
      });
      const filtered = all.filter((m) => toNumber(m.stockQuantity) <= toNumber(m.minStock));
      const paged = filtered
        .slice((page - 1) * limit, page * limit)
        .map((m) => this.serializeMaterial(m, role));
      return buildPaginatedResponse(paged, filtered.length, page, limit);
    }

    const [materials, total] = await Promise.all([
      this.prisma.material.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.material.count({ where }),
    ]);

    return buildPaginatedResponse(
      materials.map((m) => this.serializeMaterial(m, role)),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string, role: Role): Promise<MaterialResponse> {
    const material = await this.prisma.material.findUnique({ where: { id } });
    if (!material) {
      throw new NotFoundException('Material não encontrado.');
    }
    return this.serializeMaterial(material, role);
  }

  async create(dto: CreateMaterialDto, role: Role): Promise<MaterialResponse> {
    const name = dto.name.trim();
    const existing = await this.prisma.material.findUnique({ where: { name } });
    if (existing) {
      throw new ConflictException('Já existe um material cadastrado com este nome.');
    }

    const totalValue = this.calculateTotalValue(dto.unitCost, dto.expenseValue, dto.profitValue);

    const material = await this.prisma.material.create({
      data: {
        name,
        unitMeasure: dto.unitMeasure.trim(),
        stockQuantity: roundQty(dto.stockQuantity ?? 0),
        minStock: roundQty(dto.minStock ?? 0),
        unitCost: roundMoney(dto.unitCost),
        expenseValue: roundMoney(dto.expenseValue),
        profitValue: roundMoney(dto.profitValue),
        totalValue,
      },
    });

    return this.serializeMaterial(material, role);
  }

  async update(id: string, dto: UpdateMaterialDto, role: Role): Promise<MaterialResponse> {
    const existing = await this.prisma.material.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Material não encontrado.');
    }

    const name = dto.name !== undefined ? dto.name.trim() : existing.name;
    if (name !== existing.name) {
      const duplicate = await this.prisma.material.findUnique({ where: { name } });
      if (duplicate) {
        throw new ConflictException('Já existe um material cadastrado com este nome.');
      }
    }

    const unitCost =
      dto.unitCost !== undefined ? roundMoney(dto.unitCost) : toNumber(existing.unitCost);
    const expenseValue =
      dto.expenseValue !== undefined
        ? roundMoney(dto.expenseValue)
        : toNumber(existing.expenseValue);
    const profitValue =
      dto.profitValue !== undefined ? roundMoney(dto.profitValue) : toNumber(existing.profitValue);
    const totalValue = this.calculateTotalValue(unitCost, expenseValue, profitValue);

    const updated = await this.prisma.material.update({
      where: { id },
      data: {
        name,
        ...(dto.unitMeasure !== undefined ? { unitMeasure: dto.unitMeasure.trim() } : {}),
        ...(dto.stockQuantity !== undefined ? { stockQuantity: roundQty(dto.stockQuantity) } : {}),
        ...(dto.minStock !== undefined ? { minStock: roundQty(dto.minStock) } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        unitCost,
        expenseValue,
        profitValue,
        totalValue,
      },
    });

    return this.serializeMaterial(updated, role);
  }

  async adjustStock(
    id: string,
    dto: StockAdjustmentDto,
    userId: string,
    role: Role,
  ): Promise<{
    material: MaterialResponse;
    movement: {
      id: string;
      previousQuantity: number;
      quantityDelta: number;
      newQuantity: number;
      reason: string | null;
      createdAt: Date;
    };
  }> {
    const existing = await this.prisma.material.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Material não encontrado.');
    }

    const previousQuantity = roundQty(toNumber(existing.stockQuantity));
    let newQuantity: number;

    if (dto.operation === StockAdjustmentOperation.ADD) {
      newQuantity = roundQty(previousQuantity + dto.quantity);
    } else if (dto.operation === StockAdjustmentOperation.SUBTRACT) {
      newQuantity = roundQty(previousQuantity - dto.quantity);
    } else {
      newQuantity = roundQty(dto.quantity);
    }

    const quantityDelta = roundQty(newQuantity - previousQuantity);

    const { updatedMaterial, movement } = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.material.update({
        where: { id },
        data: { stockQuantity: newQuantity },
      });

      const createdMovement = await tx.stockMovement.create({
        data: {
          targetType: StockTargetType.MATERIAL,
          materialId: id,
          userId,
          movementType: StockMovementType.MANUAL_ADJUSTMENT,
          quantityDelta,
          previousQuantity,
          newQuantity,
          reason: dto.reason?.trim() || null,
        },
      });

      return { updatedMaterial: updated, movement: createdMovement };
    });

    return {
      material: this.serializeMaterial(updatedMaterial, role),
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
    const existing = await this.prisma.material.findUnique({
      where: { id },
      include: {
        _count: {
          select: { productMaterials: true, quoteMaterials: true, stockMovements: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException('Material não encontrado.');
    }

    if (existing._count.productMaterials > 0 || existing._count.quoteMaterials > 0) {
      throw new ConflictException(
        'Não é possível excluir este material pois ele está vinculado a produtos ou orçamentos. Você pode inativá-lo.',
      );
    }

    if (existing._count.stockMovements > 0) {
      await this.prisma.material.update({
        where: { id },
        data: { isActive: false },
      });
      return {
        deleted: false,
        message: 'Material possui histórico de estoque e foi inativado.',
      };
    }

    await this.prisma.material.delete({ where: { id } });
    return { deleted: true, message: 'Material removido com sucesso.' };
  }
}
