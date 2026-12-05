import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ActiveAccessGuard } from '../billing/access.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { RequestUser } from '../auth/auth.types';
import { CardStatementsService } from './card-statements.service';
import {
  CreateStatementDto,
  PreviewStatementDto,
  UpdateTransactionCategoryDto,
} from './dto/card-statement.dto';

const MAX_PDF_BYTES = 5 * 1024 * 1024;

@UseGuards(JwtAuthGuard, ActiveAccessGuard)
@Controller('card-statements')
export class CardStatementsController {
  constructor(private readonly statements: CardStatementsService) {}

  /** Envia o PDF (campo "file") e recebe a previa categorizada; nada e salvo. */
  @Post('preview')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_PDF_BYTES, files: 1 } }),
  )
  preview(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: PreviewStatementDto,
  ) {
    if (!file) throw new BadRequestException('Envie o PDF da fatura.');
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new BadRequestException('O arquivo precisa ser um PDF.');
    }
    return this.statements.preview(user.userId, file.buffer, dto.password);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateStatementDto) {
    return this.statements.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: RequestUser) {
    return this.statements.findAll(user.userId);
  }

  @Put('transactions/:id')
  updateCategory(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateTransactionCategoryDto,
  ) {
    return this.statements.updateCategory(user.userId, id, dto.category);
  }

  @Delete(':id')
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.statements.remove(user.userId, id);
  }
}
