import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { buildPaginatedResponse, PaginatedResponse } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto, UpdateUserDto, UsersQueryDto } from './dto/user.dto';

export interface UserResponse {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: UsersQueryDto): Promise<PaginatedResponse<UserResponse>> {
    const { page, limit, search, role, isActive } = query;
    const where: Prisma.UserWhereInput = {
      ...(role ? { role } : {}),
      ...(typeof isActive === 'boolean' ? { isActive } : {}),
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { email: { contains: search.trim(), mode: 'insensitive' } },
              { phone: { contains: search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return buildPaginatedResponse(users, total, page, limit);
  }

  async findOne(id: string): Promise<UserResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    return user;
  }

  async create(dto: CreateUserDto): Promise<UserResponse> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Já existe um usuário cadastrado com este e-mail.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    return this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        phone: dto.phone.trim(),
        passwordHash,
        role: dto.role,
        isActive: dto.isActive ?? true,
      },
      select: USER_SELECT,
    });
  }

  async update(id: string, dto: UpdateUserDto, actorId: string): Promise<UserResponse> {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    const isDisablingOrDemotingAdmin =
      existing.role === Role.ADMIN &&
      existing.isActive &&
      (dto.isActive === false || (dto.role !== undefined && dto.role !== Role.ADMIN));

    if (isDisablingOrDemotingAdmin) {
      if (id === actorId) {
        throw new BadRequestException(
          'Você não pode remover sua própria permissão de Administrador ou desativar sua conta.',
        );
      }

      const activeAdmins = await this.prisma.user.count({
        where: { role: Role.ADMIN, isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new BadRequestException(
          'É necessário manter ao menos um Administrador ativo no sistema.',
        );
      }
    }

    let email: string | undefined;
    if (dto.email !== undefined) {
      email = dto.email.trim().toLowerCase();
      if (email !== existing.email) {
        const emailOwner = await this.prisma.user.findUnique({ where: { email } });
        if (emailOwner) {
          throw new ConflictException('Já existe um usuário cadastrado com este e-mail.');
        }
      }
    }

    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 10) : undefined;

    return this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(passwordHash !== undefined ? { passwordHash } : {}),
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      select: USER_SELECT,
    });
  }

  async remove(
    id: string,
    actorId: string,
  ): Promise<{ deleted: boolean; deactivated: boolean; message: string }> {
    if (id === actorId) {
      throw new BadRequestException('Você não pode excluir ou desativar sua própria conta.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        _count: {
          select: { quotes: true, stockMovements: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    if (user.role === Role.ADMIN && user.isActive) {
      const activeAdmins = await this.prisma.user.count({
        where: { role: Role.ADMIN, isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new BadRequestException(
          'É necessário manter ao menos um Administrador ativo no sistema.',
        );
      }
    }

    const hasLinks = user._count.quotes > 0 || user._count.stockMovements > 0;
    if (hasLinks) {
      await this.prisma.user.update({
        where: { id },
        data: { isActive: false },
      });
      return {
        deleted: false,
        deactivated: true,
        message: 'Usuário possui histórico vinculado e foi desativado com sucesso.',
      };
    }

    await this.prisma.user.delete({ where: { id } });
    return {
      deleted: true,
      deactivated: false,
      message: 'Usuário removido com sucesso.',
    };
  }
}
