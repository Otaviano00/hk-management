import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { QuoteStatus, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('HK Management API (Integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let adminToken: string;
  let operatorToken: string;

  let fioId: string;
  let bolinhaId: string;
  let imagemId: string;
  let perolaId: string;
  let tercoProductId: string;
  let customerId: string;
  let quoteId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);

    // Clean database tables in dependency order for deterministic test runs
    await prisma.stockMovement.deleteMany();
    await prisma.quoteMaterial.deleteMany();
    await prisma.quoteProduct.deleteMany();
    await prisma.quote.deleteMany();
    await prisma.productMaterial.deleteMany();
    await prisma.product.deleteMany();
    await prisma.material.deleteMany();
    await prisma.customer.deleteMany();
    await prisma.user.deleteMany();

    const adminHash = await bcrypt.hash('Admin@123', 10);
    await prisma.user.create({
      data: {
        name: 'Admin Teste',
        email: 'admin@hkmanagement.com',
        phone: '(11) 99999-0000',
        passwordHash: adminHash,
        role: Role.ADMIN,
        isActive: true,
      },
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('exposes public health endpoint and blocks unauthenticated access to protected routes', async () => {
    const healthRes = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(healthRes.body.status).toBe('ok');
    expect(healthRes.headers['cache-control']).toBe('no-store');

    await request(app.getHttpServer()).get('/api/v1/materials').expect(401);
  });

  it('authenticates ADMIN, creates OPERATOR, and enforces RBAC on /users and /materials', async () => {
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@hkmanagement.com', password: 'Admin@123' })
      .expect(200);

    adminToken = adminLogin.body.accessToken;
    expect(adminLogin.body.user.role).toBe(Role.ADMIN);

    const createOp = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Maria Operadora',
        email: 'maria@hkmanagement.com',
        phone: '(11) 98888-1234',
        password: 'Operator@123',
        role: Role.OPERATOR,
      })
      .expect(201);

    expect(createOp.body.role).toBe(Role.OPERATOR);
    expect(createOp.body.passwordHash).toBeUndefined();

    const opLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'maria@hkmanagement.com', password: 'Operator@123' })
      .expect(200);

    operatorToken = opLogin.body.accessToken;

    // OPERATOR cannot access /users or create materials
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/materials')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Material Bloqueado',
        unitMeasure: 'un',
        unitCost: 1,
        expenseValue: 0.5,
        profitValue: 0.5,
      })
      .expect(403);
  });

  it('creates Terço materials as ADMIN and hides internal costs/profits from OPERATOR', async () => {
    const createMaterial = (payload: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post('/api/v1/materials')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload)
        .expect(201);

    const fio = await createMaterial({
      name: 'Fio encerado',
      unitMeasure: 'm',
      stockQuantity: 10,
      minStock: 3,
      unitCost: 1.0,
      expenseValue: 0.4,
      profitValue: 0.6,
    });
    fioId = fio.body.id;
    expect(fio.body.totalValue).toBe(2);

    const bolinha = await createMaterial({
      name: 'Bolinha 8mm',
      unitMeasure: 'un',
      stockQuantity: 100,
      minStock: 20,
      unitCost: 0.15,
      expenseValue: 0.05,
      profitValue: 0.1,
    });
    bolinhaId = bolinha.body.id;
    expect(bolinha.body.totalValue).toBe(0.3);

    const imagem = await createMaterial({
      name: 'Imagem de Jesus',
      unitMeasure: 'un',
      stockQuantity: 10,
      minStock: 2,
      unitCost: 4.0,
      expenseValue: 1.5,
      profitValue: 2.5,
    });
    imagemId = imagem.body.id;
    expect(imagem.body.totalValue).toBe(8);

    const perola = await createMaterial({
      name: 'Pérola 6mm',
      unitMeasure: 'un',
      stockQuantity: 20,
      minStock: 10,
      unitCost: 0.5,
      expenseValue: 0.15,
      profitValue: 0.35,
    });
    perolaId = perola.body.id;
    expect(perola.body.totalValue).toBe(1);

    // OPERATOR sees totalValue and stock, NEVER unitCost/expenseValue/profitValue
    const opList = await request(app.getHttpServer())
      .get('/api/v1/materials')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);

    expect(opList.body.data).toHaveLength(4);
    for (const item of opList.body.data) {
      expect(item.totalValue).toBeTypeOf('number');
      expect(item.unitCost).toBeUndefined();
      expect(item.expenseValue).toBeUndefined();
      expect(item.profitValue).toBeUndefined();
    }

    // OPERATOR can adjust stock
    const adjustRes = await request(app.getHttpServer())
      .patch(`/api/v1/materials/${perolaId}/stock`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ operation: 'ADD', quantity: 5, reason: 'Reposição' })
      .expect(200);

    expect(adjustRes.body.material.stockQuantity).toBe(25);
    expect(adjustRes.body.material.unitCost).toBeUndefined();
  });

  it('executes full Terço + 2 Pérolas quote flow: snapshot, hybrid stock deduction, alerts, reversal & share', async () => {
    // 1. Create Terço product with ready stock = 1, minStock = 1
    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Terço Tradicional',
        stockQuantity: 1,
        minStock: 1,
        salePrice: 45.0,
        materials: [
          { materialId: fioId, quantity: 2 },
          { materialId: bolinhaId, quantity: 40 },
          { materialId: imagemId, quantity: 2 },
          { materialId: perolaId, quantity: 5 },
        ],
      })
      .expect(201);

    tercoProductId = productRes.body.id;
    expect(productRes.body.materialsTotalValue).toBe(37);
    expect(productRes.body.salePrice).toBe(45);

    // 2. Register Customer
    const customerRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'João Pereira',
        phone: '(11) 97777-4321',
      })
      .expect(201);

    customerId = customerRes.body.id;

    // 3. Create Quote: 2 Terços + 2 Pérolas extras, discount R$ 2,00
    const quoteRes = await request(app.getHttpServer())
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Pedido Terços - João (com 2 pérolas extras)',
        customerId,
        validUntil: '2026-12-30',
        notes: 'Personalização com 2 pérolas extras',
        discountType: 'FIXED',
        discountValue: 2.0,
        products: [{ productId: tercoProductId, quantity: 2 }],
        materials: [{ materialId: perolaId, quantity: 2 }],
      })
      .expect(201);

    quoteId = quoteRes.body.id;
    expect(quoteRes.body.productsSubtotal).toBe(90);
    expect(quoteRes.body.materialsSubtotal).toBe(2);
    expect(quoteRes.body.discountAmount).toBe(2);
    expect(quoteRes.body.totalAmount).toBe(90);
    expect(quoteRes.body.products[0].materialsCostSnapshot).toBeUndefined();
    expect(quoteRes.body.materials[0].unitCostSnapshot).toBeUndefined();

    // 4. Verify Snapshot: ADMIN doubles Pérola price from 1.00 -> 2.00
    await request(app.getHttpServer())
      .patch(`/api/v1/materials/${perolaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ unitCost: 1.5, expenseValue: 0.15, profitValue: 0.35 })
      .expect(200);

    // Product materialsTotalValue updates dynamically (37 -> 42)
    const updatedProduct = await request(app.getHttpServer())
      .get(`/api/v1/products/${tercoProductId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(updatedProduct.body.materialsTotalValue).toBe(42);
    expect(updatedProduct.body.salePrice).toBe(45);

    // Saved quote preserves original snapshot prices
    const fetchedQuote = await request(app.getHttpServer())
      .get(`/api/v1/quotes/${quoteId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(fetchedQuote.body.materialsSubtotal).toBe(2);
    expect(fetchedQuote.body.totalAmount).toBe(90);

    // 5. Approve Quote: 1 Terço from ready stock (1 -> 0, LOW_STOCK alert) + 1 Terço from recipe + 2 loose Pérolas
    const approveRes = await request(app.getHttpServer())
      .patch(`/api/v1/quotes/${quoteId}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: QuoteStatus.APPROVED })
      .expect(200);

    expect(approveRes.body.quote.status).toBe(QuoteStatus.APPROVED);
    expect(approveRes.body.stockAlerts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetType: 'PRODUCT',
          targetId: tercoProductId,
          currentStock: 0,
          severity: 'LOW_STOCK',
        }),
      ]),
    );

    const postApproveProduct = await request(app.getHttpServer())
      .get(`/api/v1/products/${tercoProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(postApproveProduct.body.stockQuantity).toBe(0);

    const postApprovePerola = await request(app.getHttpServer())
      .get(`/api/v1/materials/${perolaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    // 25 - 5 (recipe for 1 made-to-order Terço) - 2 (loose) = 18
    expect(postApprovePerola.body.stockQuantity).toBe(18);

    const postApproveFio = await request(app.getHttpServer())
      .get(`/api/v1/materials/${fioId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(postApproveFio.body.stockQuantity).toBe(8);

    // 6. Share endpoint (sanitized PDF/WhatsApp)
    const shareRes = await request(app.getHttpServer())
      .get(`/api/v1/quotes/${quoteId}/share`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);

    expect(shareRes.body.whatsappUrl).toContain('https://wa.me/5511977774321?text=');
    expect(shareRes.body.products[0].materialsCostSnapshot).toBeUndefined();
    expect(shareRes.body.materials[0].unitCostSnapshot).toBeUndefined();

    // 7. Cancel Approved Quote -> exact stock reversal
    const cancelRes = await request(app.getHttpServer())
      .patch(`/api/v1/quotes/${quoteId}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: QuoteStatus.CANCELLED })
      .expect(200);

    expect(cancelRes.body.quote.status).toBe(QuoteStatus.CANCELLED);

    const restoredProduct = await request(app.getHttpServer())
      .get(`/api/v1/products/${tercoProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(restoredProduct.body.stockQuantity).toBe(1);

    const restoredPerola = await request(app.getHttpServer())
      .get(`/api/v1/materials/${perolaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(restoredPerola.body.stockQuantity).toBe(25);

    const restoredFio = await request(app.getHttpServer())
      .get(`/api/v1/materials/${fioId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(restoredFio.body.stockQuantity).toBe(10);

    // 8. Referential Integrity: 409 Conflict when deleting linked entities
    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/products/${tercoProductId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/materials/${perolaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
  });

  it('covers remaining CRUD endpoints (auth/me, users, customers history, products stock, draft quote edit & delete)', async () => {
    // /auth/me
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(meRes.body.email).toBe('admin@hkmanagement.com');

    // Users list, get, update, create temp user & delete
    const usersList = await request(app.getHttpServer())
      .get('/api/v1/users?search=Maria')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(usersList.body.data.length).toBeGreaterThanOrEqual(1);

    const tempUser = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Usuario Temporario',
        email: 'temp@hkmanagement.com',
        phone: '(11) 91111-2222',
        password: 'TempPassword@123',
        role: Role.OPERATOR,
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/users/${tempUser.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${tempUser.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Usuario Atualizado' })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/users/${tempUser.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Customers list, get, update, quotes history
    const custList = await request(app.getHttpServer())
      .get('/api/v1/customers?search=João')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(custList.body.data[0].quotesCount).toBe(1);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ phone: '(11) 97777-9999' })
      .expect(200);

    const custQuotes = await request(app.getHttpServer())
      .get(`/api/v1/customers/${customerId}/quotes`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(custQuotes.body.data).toHaveLength(1);

    // Products list, update, adjust stock
    const prodList = await request(app.getHttpServer())
      .get('/api/v1/products?search=Terço')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(prodList.body.data).toHaveLength(1);

    await request(app.getHttpServer())
      .patch(`/api/v1/products/${tercoProductId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ salePrice: 48.0 })
      .expect(200);

    const prodStock = await request(app.getHttpServer())
      .patch(`/api/v1/products/${tercoProductId}/stock`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ operation: 'ADD', quantity: 2, reason: 'Produção em lote' })
      .expect(200);
    expect(prodStock.body.product.stockQuantity).toBe(3);

    // Quotes list, draft create, update, transition DRAFT -> SENT -> DRAFT, delete draft
    const quotesList = await request(app.getHttpServer())
      .get('/api/v1/quotes?search=João')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(quotesList.body.data.length).toBeGreaterThanOrEqual(1);

    const draftQuote = await request(app.getHttpServer())
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Rascunho Temporário',
        customerId,
        discountType: 'PERCENT',
        discountValue: 10,
        products: [{ productId: tercoProductId, quantity: 1 }],
      })
      .expect(201);

    const editedDraft = await request(app.getHttpServer())
      .patch(`/api/v1/quotes/${draftQuote.body.id}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ name: 'Rascunho Editado', discountValue: 5 })
      .expect(200);
    expect(editedDraft.body.name).toBe('Rascunho Editado');

    await request(app.getHttpServer())
      .patch(`/api/v1/quotes/${draftQuote.body.id}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: QuoteStatus.SENT })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/quotes/${draftQuote.body.id}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: QuoteStatus.DRAFT })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/quotes/${draftQuote.body.id}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
  });
});
