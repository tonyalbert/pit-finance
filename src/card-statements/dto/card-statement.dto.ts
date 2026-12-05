import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class PreviewStatementDto {
  // Senha do PDF (alguns bancos protegem a fatura, ex.: digitos do CPF).
  @IsOptional()
  @IsString()
  @MaxLength(64)
  password?: string;
}

export class StatementItemDto {
  @IsDateString()
  date: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  description: string;

  // Positivo = gasto; negativo = estorno.
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  amount: number;

  @IsIn(['PURCHASE', 'FEE', 'REFUND'])
  kind: 'PURCHASE' | 'FEE' | 'REFUND';

  @IsOptional()
  @IsInt()
  @Min(1)
  installmentNumber?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  installmentTotal?: number | null;

  // Nome da categoria (tag de despesa); criada se nao existir.
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  category: string;

  // true = o usuario escolheu esta categoria; lembrar para as proximas faturas.
  @IsOptional()
  @IsBoolean()
  learn?: boolean;
}

export class CreateStatementDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  issuer: string;

  @IsDateString()
  dueDate: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  total: number;

  // Despesa ja lancada a mao (ex.: "Nubank" do mes) que passa a ser esta fatura.
  @IsOptional()
  @IsUUID()
  linkExpenseId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => StatementItemDto)
  items: StatementItemDto[];
}

export class UpdateTransactionCategoryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  category: string;
}
