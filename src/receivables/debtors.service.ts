import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDebtorDto, UpdateDebtorDto } from './dto/debtor.dto';
import { summarize, todayUtc } from './receivable-math';

/** Nome unico por usuario (@@unique([userId, name])): 409 legivel em vez de 500. */
function duplicateName(e: unknown): never {
  if ((e as { code?: string }).code === 'P2002') {
    throw new ConflictException('Ja existe um devedor com esse nome.');
  }
  throw e;
}

@Injectable()
export class DebtorsService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, dto: CreateDebtorDto) {
    return this.prisma.debtor
      .create({
        data: {
          name: dto.name,
          phone: dto.phone || null,
          email: dto.email || null,
          userId,
        },
      })
      .catch(duplicateName);
  }

  /** Devedores com os totais de tudo que ja deveram (recebido, pendente, atrasado). */
  async findAll(userId: string) {
    const debtors = await this.prisma.debtor.findMany({
      where: { userId },
      include: {
        receivables: {
          where: { userId },
          select: { amount: true, dueDate: true, isReceived: true },
        },
      },
      orderBy: { name: 'asc' },
    });
    const today = todayUtc();
    return debtors.map(({ receivables, ...debtor }) => ({
      ...debtor,
      totals: summarize(
        receivables.map((r) => ({ ...r, amount: Number(r.amount) })),
        today,
      ),
    }));
  }

  async update(userId: string, id: string, dto: UpdateDebtorDto) {
    await this.findOwned(userId, id);
    const { count } = await this.prisma.debtor
      .updateMany({
        where: { id, userId },
        data: {
          name: dto.name,
          phone: dto.phone === undefined ? undefined : dto.phone || null,
          email: dto.email === undefined ? undefined : dto.email || null,
        },
      })
      .catch(duplicateName);
    if (count === 0) throw new NotFoundException('Devedor nao encontrado.');
    return this.findOwned(userId, id);
  }

  /** Apaga o devedor e seus valores a receber; o que ja foi recebido continua em Receitas. */
  async remove(userId: string, id: string) {
    const debtor = await this.findOwned(userId, id);
    await this.prisma.debtor.deleteMany({ where: { id, userId } });
    return debtor;
  }

  private async findOwned(userId: string, id: string) {
    const debtor = await this.prisma.debtor.findFirst({
      where: { id, userId },
    });
    if (!debtor) throw new NotFoundException('Devedor nao encontrado.');
    return debtor;
  }
}
