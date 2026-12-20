import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  buildPaginatedResponse,
  PaginatedResponse,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto';
import { toNumber } from '../common/utils/number.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto, CustomerQuotesQueryDto, UpdateCustomerDto } from './dto/customer.dto';

export interface CustomerResponse {
  id: string;
  name: string;
  phone: string;
  quotesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: PaginationQueryDto): Promise<PaginatedResponse<CustomerResponse>> {
    const { page, limit, search } = query;
    const where: Prisma.CustomerWhereInput = search?.trim()
      ? {
          OR: [
            { name: { contains: search.trim(), mode: 'insensitive' } },
            { phone: { contains: search.trim(), mode: 'insensitive' } },
          ],
        }
      : {};

    const [customers, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        include: {
          _count: { select: { quotes: true } },
        },
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.customer.count({ where }),
    ]);

    const mapped = customers.map((customer) => ({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      quotesCount: customer._count.quotes,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    }));

    return buildPaginatedResponse(mapped, total, page, limit);
  }

  async findOne(id: string): Promise<CustomerResponse> {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        _count: { select: { quotes: true } },
      },
    });

    if (!customer) {
      throw new NotFoundException('Cliente não encontrado.');
    }

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      quotesCount: customer._count.quotes,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    };
  }

  async findQuotes(id: string, query: CustomerQuotesQueryDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      throw new NotFoundException('Cliente não encontrado.');
    }

    const { page, limit, status, search } = query;
    const where: Prisma.QuoteWhereInput = {
      customerId: id,
      ...(status ? { status } : {}),
      ...(search?.trim() ? { name: { contains: search.trim(), mode: 'insensitive' } } : {}),
    };

    const [quotes, total] = await Promise.all([
      this.prisma.quote.findMany({
        where,
        include: {
          createdByUser: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.quote.count({ where }),
    ]);

    const mapped = quotes.map((quote) => ({
      id: quote.id,
      code: quote.code,
      name: quote.name,
      status: quote.status,
      validUntil: quote.validUntil ? quote.validUntil.toISOString().slice(0, 10) : null,
      productsSubtotal: toNumber(quote.productsSubtotal),
      materialsSubtotal: toNumber(quote.materialsSubtotal),
      discountType: quote.discountType,
      discountValue: toNumber(quote.discountValue),
      discountAmount: toNumber(quote.discountAmount),
      totalAmount: toNumber(quote.totalAmount),
      createdBy: quote.createdByUser,
      createdAt: quote.createdAt,
      approvedAt: quote.approvedAt,
      cancelledAt: quote.cancelledAt,
    }));

    return buildPaginatedResponse(mapped, total, page, limit);
  }

  async create(dto: CreateCustomerDto): Promise<CustomerResponse> {
    const customer = await this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        phone: dto.phone.trim(),
      },
    });

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      quotesCount: 0,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    };
  }

  async update(id: string, dto: UpdateCustomerDto): Promise<CustomerResponse> {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Cliente não encontrado.');
    }

    const customer = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
      },
      include: {
        _count: { select: { quotes: true } },
      },
    });

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      quotesCount: customer._count.quotes,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    };
  }

  async remove(id: string): Promise<{ deleted: boolean; message: string }> {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        _count: { select: { quotes: true } },
      },
    });

    if (!customer) {
      throw new NotFoundException('Cliente não encontrado.');
    }

    if (customer._count.quotes > 0) {
      throw new ConflictException(
        'Não é possível excluir este cliente pois existem orçamentos vinculados a ele.',
      );
    }

    await this.prisma.customer.delete({ where: { id } });
    return { deleted: true, message: 'Cliente removido com sucesso.' };
  }
}
