import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { toDateOnly } from '../fixed-expenses/occurrence-utils';
import { dueDates } from '../savings-goals/loan-math';
import {
  CreateReceivableDto,
  ReceiveDto,
  UpdateReceivableDto,
} from './dto/receivable.dto';
import { splitAmount, todayUtc } from './receivable-math';

const withDebtor = { debtor: { select: { id: true, name: true } } } as const;

@Injectable()
export class ReceivablesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.receivable.findMany({
      where: { userId },
      include: withDebtor,
      orderBy: [{ dueDate: 'asc' }, { installmentNumber: 'asc' }],
    });
  }

  /** Cria o valor a receber; com `installments` > 1, divide o total em parcelas mensais. */
  async create(userId: string, dto: CreateReceivableDto) {
    await this.assertDebtor(userId, dto.debtorId);
    const n = dto.installments ?? 1;
    const amounts = splitAmount(dto.amount, n);
    const dates = dueDates(toDateOnly(dto.dueDate), n);
    const groupId = n > 1 ? randomUUID() : null;
    await this.prisma.receivable.createMany({
      data: amounts.map((amount, i) => ({
        description:
          n > 1 ? `${i + 1}/${n} - ${dto.description}` : dto.description,
        amount,
        dueDate: dates[i],
        debtorId: dto.debtorId,
        userId,
        installmentGroupId: groupId,
        installmentNumber: groupId ? i + 1 : null,
        installmentTotal: groupId ? n : null,
      })),
    });
    return { groupId, count: n };
  }

  async update(userId: string, id: string, dto: UpdateReceivableDto) {
    const current = await this.findOwned(userId, id);
    if (dto.debtorId) await this.assertDebtor(userId, dto.debtorId);
    if (
      current.isReceived &&
      dto.amount !== undefined &&
      dto.amount !== Number(current.amount)
    ) {
      throw new BadRequestException(
        'Ja recebido: desmarque o recebimento para alterar o valor.',
      );
    }
    const { count } = await this.prisma.receivable.updateMany({
      where: { id, userId },
      data: {
        description: dto.description,
        amount: dto.amount,
        dueDate: dto.dueDate ? toDateOnly(dto.dueDate) : undefined,
        debtorId: dto.debtorId,
      },
    });
    if (count === 0) {
      throw new NotFoundException('Valor a receber nao encontrado.');
    }
    return this.findOwned(userId, id);
  }

  /**
   * Remove o valor a receber. `group` = remove tambem as parcelas PENDENTES do mesmo parcelamento.
   * O que ja foi recebido continua como receita (o dinheiro entrou de verdade).
   */
  async remove(userId: string, id: string, group = false) {
    const current = await this.findOwned(userId, id);
    const sameGroupPending =
      group && current.installmentGroupId
        ? [
            {
              installmentGroupId: current.installmentGroupId,
              isReceived: false,
            },
          ]
        : [];
    await this.prisma.receivable.deleteMany({
      where: { userId, OR: [{ id }, ...sameGroupPending] },
    });
    return current;
  }

  /** Marca como recebido e lanca a receita correspondente, na mesma transacao. */
  async receive(userId: string, id: string, dto: ReceiveDto) {
    const date = dto.date ? toDateOnly(dto.date) : todayUtc();
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.receivable.findFirst({
        where: { id, userId },
        include: withDebtor,
      });
      if (!current) {
        throw new NotFoundException('Valor a receber nao encontrado.');
      }
      // Guarda contra duplo clique: so um request vira "recebido".
      const { count } = await tx.receivable.updateMany({
        where: { id, userId, isReceived: false },
        data: { isReceived: true, receivedAt: date },
      });
      if (count === 0) {
        throw new ConflictException('Este valor ja foi recebido.');
      }
      const income = await tx.income.create({
        data: {
          source: `${current.description} (${current.debtor.name})`,
          amount: current.amount,
          date,
          userId,
        },
      });
      await tx.receivable.updateMany({
        where: { id, userId },
        data: { incomeId: income.id },
      });
    });
    return this.findOwned(userId, id);
  }

  /** Desfaz o recebimento: volta a pendente e apaga a receita lancada. */
  async unreceive(userId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.receivable.findFirst({ where: { id, userId } });
      if (!current) {
        throw new NotFoundException('Valor a receber nao encontrado.');
      }
      if (!current.isReceived) return;
      await tx.receivable.updateMany({
        where: { id, userId },
        data: { isReceived: false, receivedAt: null, incomeId: null },
      });
      if (current.incomeId) {
        await tx.income.deleteMany({ where: { id: current.incomeId, userId } });
      }
    });
    return this.findOwned(userId, id);
  }

  private async findOwned(userId: string, id: string) {
    const receivable = await this.prisma.receivable.findFirst({
      where: { id, userId },
      include: withDebtor,
    });
    if (!receivable) {
      throw new NotFoundException('Valor a receber nao encontrado.');
    }
    return receivable;
  }

  private async assertDebtor(userId: string, debtorId: string) {
    const debtor = await this.prisma.debtor.findFirst({
      where: { id: debtorId, userId },
      select: { id: true },
    });
    if (!debtor) throw new BadRequestException('Devedor invalido.');
  }
}
