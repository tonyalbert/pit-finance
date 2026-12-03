import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ActiveAccessGuard } from '../billing/access.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { RequestUser } from '../auth/auth.types';
import { DebtorsService } from './debtors.service';
import { ReceivablesService } from './receivables.service';
import { CreateDebtorDto, UpdateDebtorDto } from './dto/debtor.dto';
import {
  CreateReceivableDto,
  ReceiveDto,
  UpdateReceivableDto,
} from './dto/receivable.dto';

@UseGuards(JwtAuthGuard, ActiveAccessGuard)
@Controller('debtors')
export class DebtorsController {
  constructor(private readonly debtors: DebtorsService) {}

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateDebtorDto) {
    return this.debtors.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: RequestUser) {
    return this.debtors.findAll(user.userId);
  }

  @Put(':id')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateDebtorDto,
  ) {
    return this.debtors.update(user.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.debtors.remove(user.userId, id);
  }
}

@UseGuards(JwtAuthGuard, ActiveAccessGuard)
@Controller('receivables')
export class ReceivablesController {
  constructor(private readonly receivables: ReceivablesService) {}

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateReceivableDto) {
    return this.receivables.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: RequestUser) {
    return this.receivables.findAll(user.userId);
  }

  @Put(':id')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateReceivableDto,
  ) {
    return this.receivables.update(user.userId, id, dto);
  }

  @Post(':id/receive')
  receive(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: ReceiveDto,
  ) {
    return this.receivables.receive(user.userId, id, dto);
  }

  @Post(':id/unreceive')
  unreceive(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.receivables.unreceive(user.userId, id);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Query('group') group?: string,
  ) {
    return this.receivables.remove(user.userId, id, group === 'true');
  }
}
