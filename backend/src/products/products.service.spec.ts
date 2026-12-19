import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StockAdjustmentOperation } from '../common/dto/stock-adjustment.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from './products.service';

const makeProductWithMaterials = () => ({
  id: 'prod-1',
  name: 'Terço Tradicional',
  stockQuantity: 3,
  minStock: 2,
  salePrice: new Prisma.Decimal(45),
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  materials: [
    {
      id: 'pm-1',
      productId: 'prod-1',
      materialId: 'm-fio',
      quantity: new Prisma.Decimal(2),
      material: {
        id: 'm-fio',
        name: 'Fio encerado',
        unitMeasure: 'm',
        stockQuantity: new Prisma.Decimal(10),
        minStock: new Prisma.Decimal(2),
        unitCost: new Prisma.Decimal(1),
        expenseValue: new Prisma.Decimal(0.5),
        profitValue: new Prisma.Decimal(0.5),
        totalValue: new Prisma.Decimal(2),
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    {
      id: 'pm-2',
      productId: 'prod-1',
      materialId: 'm-bolinha',
      quantity: new Prisma.Decimal(40),
      material: {
        id: 'm-bolinha',
        name: 'Bolinha 8mm',
        unitMeasure: 'un',
        stockQuantity: new Prisma.Decimal(100),
        minStock: new Prisma.Decimal(20),
        unitCost: new Prisma.Decimal(0.15),
        expenseValue: new Prisma.Decimal(0.05),
        profitValue: new Prisma.Decimal(0.1),
        totalValue: new Prisma.Decimal(0.3),
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    {
      id: 'pm-3',
      productId: 'prod-1',
      materialId: 'm-jesus',
      quantity: new Prisma.Decimal(2),
      material: {
        id: 'm-jesus',
        name: 'Imagem de Jesus',
        unitMeasure: 'un',
        stockQuantity: new Prisma.Decimal(10),
        minStock: new Prisma.Decimal(2),
        unitCost: new Prisma.Decimal(4),
        expenseValue: new Prisma.Decimal(1.5),
        profitValue: new Prisma.Decimal(2.5),
        totalValue: new Prisma.Decimal(8),
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    {
      id: 'pm-4',
      productId: 'prod-1',
      materialId: 'm-perola',
      quantity: new Prisma.Decimal(5),
      material: {
        id: 'm-perola',
        name: 'Pérola 6mm',
        unitMeasure: 'un',
        stockQuantity: new Prisma.Decimal(50),
        minStock: new Prisma.Decimal(10),
        unitCost: new Prisma.Decimal(0.5),
        expenseValue: new Prisma.Decimal(0.15),
        profitValue: new Prisma.Decimal(0.35),
        totalValue: new Prisma.Decimal(1),
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  ],
});

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    material: {
      findMany: ReturnType<typeof vi.fn>;
    };
    productMaterial: {
      deleteMany: ReturnType<typeof vi.fn>;
    };
    stockMovement: {
      create: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      product: {
        findMany: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      material: {
        findMany: vi.fn(),
      },
      productMaterial: {
        deleteMany: vi.fn(),
      },
      stockMovement: {
        create: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    service = new ProductsService(prisma as unknown as PrismaService);
  });

  it('dynamically calculates materialsTotalValue for Terço while keeping manual salePrice', () => {
    const serialized = service.serializeProduct(makeProductWithMaterials());
    expect(serialized.materialsTotalValue).toBe(37);
    expect(serialized.salePrice).toBe(45);
    expect(serialized.isLowStock).toBe(false);
    expect(serialized.materials).toHaveLength(4);
  });

  it('rejects duplicate materials in product composition', async () => {
    prisma.product.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.create({
        name: 'Terço Duplicado',
        materials: [
          { materialId: 'm-1', quantity: 2 },
          { materialId: 'm-1', quantity: 3 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('defaults salePrice to materialsTotalValue when omitted', async () => {
    prisma.product.findUnique.mockResolvedValueOnce(null);
    prisma.material.findMany.mockResolvedValueOnce([
      { id: 'm-1', totalValue: new Prisma.Decimal(2.5) },
    ]);
    prisma.product.create.mockResolvedValueOnce({
      ...makeProductWithMaterials(),
      salePrice: new Prisma.Decimal(5),
    });

    await service.create({
      name: 'Escapulário',
      materials: [{ materialId: 'm-1', quantity: 2 }],
    });

    expect(prisma.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          salePrice: 5,
        }),
      }),
    );
  });

  it('adjusts product stock and records movement', async () => {
    prisma.product.findUnique.mockResolvedValueOnce({ id: 'prod-1', stockQuantity: 3 });
    prisma.$transaction.mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) =>
      cb(prisma),
    );
    prisma.product.update.mockResolvedValueOnce({
      ...makeProductWithMaterials(),
      stockQuantity: 5,
    });
    prisma.stockMovement.create.mockResolvedValueOnce({
      id: 'mov-1',
      reason: 'Produção',
      createdAt: new Date(),
    });

    const result = await service.adjustStock(
      'prod-1',
      { operation: StockAdjustmentOperation.ADD, quantity: 2, reason: 'Produção' },
      'user-1',
    );

    expect(result.movement.previousQuantity).toBe(3);
    expect(result.movement.quantityDelta).toBe(2);
    expect(result.movement.newQuantity).toBe(5);
  });

  it('prevents deleting product referenced in quotes', async () => {
    prisma.product.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);

    prisma.product.findUnique.mockResolvedValueOnce({
      id: 'prod-1',
      _count: { quoteProducts: 1, stockMovements: 0 },
    });
    await expect(service.remove('prod-1')).rejects.toThrow(ConflictException);
  });
});
