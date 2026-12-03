import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreateReceivableDto {
  @IsUUID()
  debtorId: string;

  @IsString()
  @MinLength(2)
  description: string;

  // Valor TOTAL; com parcelas, e dividido entre elas.
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  // Vencimento (YYYY-MM-DD) da primeira parcela; as demais seguem mes a mes.
  @IsDateString()
  dueDate: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  installments?: number;
}

export class UpdateReceivableDto {
  @IsOptional()
  @IsUUID()
  debtorId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount?: number;

  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

export class ReceiveDto {
  // Dia em que o dinheiro entrou (YYYY-MM-DD). Ausente = hoje.
  @IsOptional()
  @IsDateString()
  date?: string;
}
