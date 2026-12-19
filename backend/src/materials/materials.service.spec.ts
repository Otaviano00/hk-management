import { ConflictException, NotFoundException } from '@nestjs/common';
import { Material, Prisma, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StockAdjustmentOperation } from '../common/dto/stock-adjustment.dto';
import { PrismaService } from '../prisma/prisma.service';
import { MaterialsService } from './materials.service';

const makeMaterial = (overrides: Partial<Material> = {}): Material => ({
  id: 'mat-1',
  name: 'Pérola 6mm',
  unitMeasure: 'un',
  stockQuantity: new Prisma.Decimal(20),
  minStock: new Prisma.Decimal(10),
  unitCost: new Prisma.Decimal(0.5),
  expenseValue: new Prisma.Decimal(0.15),
  profitValue: new Prisma.Decimal(0.35),
  totalValue: new Prisma.Decimal(1.0),
  isActive: true,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  ...overrides,
});

describe('MaterialsService', () => {
  let service: MaterialsService;
  let prisma: {
    material: {
      findMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    stockMovement: {
      create: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      material: {
        findMany: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      stockMovement: {
        create: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    service = new MaterialsService(prisma as unknown as PrismaService);
  });

  it('calculates totalValue accurately with decimal precision', () => {
    expect(service.calculateTotalValue(0.5, 0.15, 0.35)).toBe(1);
    expect(service.calculateTotalValue(0.1, 0.2, 0.3)).toBe(0.6);
  });

  it('includes unitCost, expenseValue and profitValue for ADMIN only', () => {
    const mat = makeMaterial();
    const adminView = service.serializeMaterial(mat, Role.ADMIN);
    const operatorView = service.serializeMaterial(mat, Role.OPERATOR);

    expect(adminView).toMatchObject({
      id: 'mat-1',
      unitCost: 0.5,
      expenseValue: 0.15,
      profitValue: 0.35,
      totalValue: 1,
      isLowStock: false,
    });

    expect(operatorView).toMatchObject({
      id: 'mat-1',
      totalValue: 1,
      isLowStock: false,
    });
    expect('unitCost' in operatorView).toBe(false);
    expect('expenseValue' in operatorView).toBe(false);
    expect('profitValue' in operatorView).toBe(false);
  });

  it('marks isLowStock true when stockQuantity <= minStock', () => {
    const lowMat = makeMaterial({
      stockQuantity: new Prisma.Decimal(10),
      minStock: new Prisma.Decimal(10),
    });
    expect(service.serializeMaterial(lowMat, Role.OPERATOR).isLowStock).toBe(true);
  });

  it('creates a material and throws conflict on duplicate name', async () => {
    prisma.material.findUnique.mockResolvedValueOnce(null);
    prisma.material.create.mockResolvedValueOnce(makeMaterial());

    const result = await service.create(
      {
        name: 'Pérola 6mm',
        unitMeasure: 'un',
        stockQuantity: 20,
        minStock: 10,
        unitCost: 0.5,
        expenseValue: 0.15,
        profitValue: 0.35,
      },
      Role.ADMIN,
    );

    expect(result.totalValue).toBe(1);

    prisma.material.findUnique.mockResolvedValueOnce(makeMaterial());
    await expect(
      service.create(
        {
          name: 'Pérola 6mm',
          unitMeasure: 'un',
          unitCost: 0.5,
          expenseValue: 0.15,
          profitValue: 0.35,
        },
        Role.ADMIN,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('adjusts stock with ADD, SUBTRACT and SET operations', async () => {
    const mat = makeMaterial({ stockQuantity: new Prisma.Decimal(10) });
    prisma.material.findUnique.mockResolvedValue(mat);

    prisma.$transaction.mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) =>
      cb(prisma),
    );
    prisma.material.update.mockResolvedValue(
      makeMaterial({ stockQuantity: new Prisma.Decimal(15) }),
    );
    prisma.stockMovement.create.mockResolvedValue({
      id: 'mov-1',
      reason: 'Compra',
      createdAt: new Date(),
    });

    const addRes = await service.adjustStock(
      'mat-1',
      { operation: StockAdjustmentOperation.ADD, quantity: 5, reason: 'Compra' },
      'user-1',
      Role.OPERATOR,
    );

    expect(addRes.movement.quantityDelta).toBe(5);
    expect(addRes.movement.newQuantity).toBe(15);
    expect('unitCost' in addRes.material).toBe(false);

    const subRes = await service.adjustStock(
      'mat-1',
      { operation: StockAdjustmentOperation.SUBTRACT, quantity: 3 },
      'user-1',
      Role.ADMIN,
    );
    expect(subRes.movement.quantityDelta).toBe(-3);
    expect(subRes.movement.newQuantity).toBe(7);

    const setRes = await service.adjustStock(
      'mat-1',
      { operation: StockAdjustmentOperation.SET, quantity: 42 },
      'user-1',
      Role.ADMIN,
    );
    expect(setRes.movement.quantityDelta).toBe(32);
    expect(setRes.movement.newQuantity).toBe(42);
  });

  it('blocks deletion when linked to products or quotes, deactivates if movements exist', async () => {
    prisma.material.findUnique.mockResolvedValueOnce(null);
    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);

    prisma.material.findUnique.mockResolvedValueOnce({
      ...makeMaterial(),
      _count: { productMaterials: 1, quoteMaterials: 0, stockMovements: 0 },
    });
    await expect(service.remove('mat-1')).rejects.toThrow(ConflictException);

    prisma.material.findUnique.mockResolvedValueOnce({
      ...makeMaterial(),
      _count: { productMaterials: 0, quoteMaterials: 0, stockMovements: 2 },
    });
    prisma.material.update.mockResolvedValueOnce(makeMaterial({ isActive: false }));
    const deactivated = await service.remove('mat-1');
    expect(deactivated.deleted).toBe(false);

    prisma.material.findUnique.mockResolvedValueOnce({
      ...makeMaterial(),
      _count: { productMaterials: 0, quoteMaterials: 0, stockMovements: 0 },
    });
    prisma.material.delete.mockResolvedValueOnce(makeMaterial());
    const deleted = await service.remove('mat-1');
    expect(deleted.deleted).toBe(true);
  });
});
