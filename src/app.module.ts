import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { TagsModule } from './tags/tags.module';
import { IncomesModule } from './incomes/incomes.module';
import { ExpensesModule } from './expenses/expenses.module';
import { CreditorsModule } from './creditors/creditors.module';
import { AiModule } from './ai/ai.module';
import { FixedExpensesModule } from './fixed-expenses/fixed-expenses.module';
import { FixedIncomesModule } from './fixed-incomes/fixed-incomes.module';
import { SavingsGoalsModule } from './savings-goals/savings-goals.module';
import { CardStatementsModule } from './card-statements/card-statements.module';
import { ReceivablesModule } from './receivables/receivables.module';
import { TicketsModule } from './tickets/tickets.module';
import { BillingModule } from './billing/billing.module';
import { AdminModule } from './admin/admin.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    TagsModule,
    IncomesModule,
    ExpensesModule,
    CreditorsModule,
    AiModule,
    FixedExpensesModule,
    FixedIncomesModule,
    SavingsGoalsModule,
    ReceivablesModule,
    CardStatementsModule,
    TicketsModule,
    BillingModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
