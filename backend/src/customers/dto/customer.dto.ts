import { QuoteStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class CreateCustomerDto {
  @IsString()
  @MinLength(2, { message: 'O nome do cliente deve ter ao menos 2 caracteres.' })
  @MaxLength(150)
  name: string;

  @IsString()
  @MinLength(8, { message: 'Informe um telefone válido.' })
  @MaxLength(30)
  phone: string;
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'O nome do cliente deve ter ao menos 2 caracteres.' })
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Informe um telefone válido.' })
  @MaxLength(30)
  phone?: string;
}

export class CustomerQuotesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(QuoteStatus)
  status?: QuoteStatus;
}
