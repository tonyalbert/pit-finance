import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CardStatementsController } from './card-statements.controller';
import { CardStatementsService } from './card-statements.service';

@Module({
  imports: [PrismaModule],
  controllers: [CardStatementsController],
  providers: [CardStatementsService],
})
export class CardStatementsModule {}
