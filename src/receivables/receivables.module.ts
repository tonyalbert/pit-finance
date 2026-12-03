import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DebtorsService } from './debtors.service';
import { ReceivablesService } from './receivables.service';
import {
  DebtorsController,
  ReceivablesController,
} from './receivables.controller';

@Module({
  imports: [PrismaModule],
  controllers: [DebtorsController, ReceivablesController],
  providers: [DebtorsService, ReceivablesService],
})
export class ReceivablesModule {}
