import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  addMonths,
  monthKeyOf,
  monthStartUtc,
  toDateOnly,
} from '../fixed-expenses/occurrence-utils';
import { parseStatementText } from './parsers';
import { ParsedStatement, StatementParseError } from './parsers/types';
import {
  OTHER_CATEGORY,
  merchantKey,
  suggestCategory,
  tagKey,
} from './categorize';
import { CreateStatementDto, StatementItemDto } from './dto/card-statement.dto';

/** Categorias sugeridas no select mesmo sem tag criada ainda. */
export const DEFAULT_CATEGORIES = [
  'Alimentação',
  'Transporte',
  'Mercado',
  'Saúde',
  'Assinaturas',
  'Compras',
  'Taxas e encargos',
  OTHER_CATEGORY,
];

const round2 = (v: number) => Math.round(v * 100) / 100;

type Tx = Prisma.TransactionClient;

@Injectable()
export class CardStatementsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Le o PDF e devolve a previa (nada e salvo). */
  async preview(userId: string, pdf: Buffer, password?: string) {
    const text = await extractText(pdf, password);
    let parsed: ParsedStatement;
    try {
      parsed = parseStatementText(text);
    } catch (e) {
      if (e instanceof StatementParseError) {
        throw new BadRequestException(e.message);
      }
      throw e;
    }

    const keys = [
      ...new Set(parsed.transactions.map((t) => merchantKey(t.description))),
    ];
    const [rules, tags, already, candidates] = await Promise.all([
      this.prisma.merchantRule.findMany({
        where: { userId, merchantKey: { in: keys } },
        include: { tag: { select: { name: true } } },
      }),
      this.prisma.tag.findMany({
        where: { userId, type: 'EXPENSE' },
        select: { name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.cardStatement.findFirst({
        where: { userId, issuer: parsed.issuer, dueDate: parsed.dueDate },
        select: { id: true },
      }),
      this.linkCandidates(userId, parsed.issuer, parsed.dueDate, parsed.total),
    ]);
    const ruleByKey = new Map(rules.map((r) => [r.merchantKey, r.tag.name]));

    const items = parsed.transactions.map((t) => {
      const key = merchantKey(t.description);
      const learned = ruleByKey.get(key);
      return {
        ...t,
        date: t.date.toISOString(),
        merchantKey: key,
        category: learned ?? suggestCategory(t.description, t.kind),
        learned: !!learned,
      };
    });
    const itemsTotal = round2(items.reduce((s, t) => s + t.amount, 0));

    // Lista de categorias do select: tags do usuario + padroes, sem repetir (sem acento/caixa).
    const seen = new Set<string>();
    const categories = [...tags.map((t) => t.name), ...DEFAULT_CATEGORIES]
      .filter((n) => !seen.has(tagKey(n)) && seen.add(tagKey(n)))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));

    return {
      issuer: parsed.issuer,
      dueDate: parsed.dueDate.toISOString(),
      total: parsed.total,
      itemsTotal,
      difference: round2(parsed.total - itemsTotal),
      alreadyImportedId: already?.id ?? null,
      candidates,
      categories,
      items,
    };
  }

  /** Salva a fatura: liga a uma despesa existente (ou cria) e grava os lancamentos categorizados. */
  async create(userId: string, dto: CreateStatementDto) {
    const dueDate = toDateOnly(dto.dueDate);
    const itemsTotal = round2(dto.items.reduce((s, i) => s + i.amount, 0));
    const difference = round2(dto.total - itemsTotal);

    return this.prisma.$transaction(async (tx) => {
      const dup = await tx.cardStatement.findFirst({
        where: { userId, issuer: dto.issuer, dueDate },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException(
          'Esta fatura ja foi importada. Desfaca a importacao para importar de novo.',
        );
      }

      const tagIdByName = await resolveTags(tx, userId, [
        ...dto.items.map((i) => i.category),
        ...(difference !== 0 ? ['Taxas e encargos'] : []),
      ]);

      const { expenseId, createdExpense } = await this.attachExpense(
        tx,
        userId,
        dto,
        dueDate,
      );

      const statement = await tx.cardStatement.create({
        data: {
          userId,
          issuer: dto.issuer,
          dueDate,
          total: dto.total,
          expenseId,
          createdExpense,
        },
      });

      const rows = dto.items.map((i: StatementItemDto) => ({
        statementId: statement.id,
        userId,
        date: toDateOnly(i.date),
        description: i.description,
        merchantKey: merchantKey(i.description),
        amount: i.amount,
        kind: i.kind,
        installmentNumber: i.installmentNumber ?? null,
        installmentTotal: i.installmentTotal ?? null,
        tagId: tagIdByName(i.category),
      }));
      // Saldo anterior, juros etc. que nao vieram como lancamento: a despesa sempre soma o total da fatura.
      if (difference !== 0) {
        rows.push({
          statementId: statement.id,
          userId,
          date: dueDate,
          description: 'Diferença para o total da fatura',
          merchantKey: 'ajuste fatura',
          amount: difference,
          kind: 'ADJUSTMENT' as never,
          installmentNumber: null,
          installmentTotal: null,
          tagId: tagIdByName('Taxas e encargos'),
        });
      }
      await tx.cardTransaction.createMany({ data: rows });

      const toLearn = new Map<string, string>();
      for (const i of dto.items) {
        if (i.learn)
          toLearn.set(merchantKey(i.description), tagIdByName(i.category));
      }
      for (const [key, tagId] of toLearn) {
        await learnRule(tx, userId, key, tagId);
      }

      return { id: statement.id, expenseId, count: rows.length };
    });
  }

  /** Faturas importadas com os lancamentos (para o detalhe e para o grafico por categoria). */
  findAll(userId: string) {
    return this.prisma.cardStatement.findMany({
      where: { userId },
      orderBy: { dueDate: 'desc' },
      include: {
        transactions: {
          orderBy: [{ date: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            date: true,
            description: true,
            amount: true,
            kind: true,
            installmentNumber: true,
            installmentTotal: true,
            tagId: true,
          },
        },
      },
    });
  }

  /** Muda a categoria do lancamento (e dos iguais na mesma fatura) e aprende para as proximas. */
  async updateCategory(
    userId: string,
    transactionId: string,
    category: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.cardTransaction.findFirst({
        where: { id: transactionId, userId },
        select: { statementId: true, merchantKey: true, kind: true },
      });
      if (!current) throw new NotFoundException('Lancamento nao encontrado.');
      const tagId = (await resolveTags(tx, userId, [category]))(category);
      const { count } = await tx.cardTransaction.updateMany({
        where: {
          userId,
          statementId: current.statementId,
          merchantKey: current.merchantKey,
        },
        data: { tagId },
      });
      if (current.kind !== 'ADJUSTMENT') {
        await learnRule(tx, userId, current.merchantKey, tagId);
      }
      return { updated: count, tagId };
    });
  }

  /** Desfaz a importacao. A despesa criada pela importacao sai junto; a que ja existia fica. */
  async remove(userId: string, id: string) {
    const statement = await this.prisma.cardStatement.findFirst({
      where: { id, userId },
    });
    if (!statement) throw new NotFoundException('Fatura nao encontrada.');
    if (statement.createdExpense) {
      await this.prisma.expense.deleteMany({
        where: { id: statement.expenseId, userId },
      });
    } else {
      await this.prisma.cardStatement.deleteMany({ where: { id, userId } });
    }
    return { id };
  }

  /** Despesas do mes do vencimento que parecem ser esta fatura (credor ou nome com o banco). */
  private async linkCandidates(
    userId: string,
    issuer: string,
    dueDate: Date,
    total: number,
  ) {
    const month = monthKeyOf(dueDate);
    const found = await this.prisma.expense.findMany({
      where: {
        userId,
        cardStatement: null,
        date: {
          gte: monthStartUtc(month),
          lt: monthStartUtc(addMonths(month, 1)),
        },
        OR: [
          { item: { contains: issuer, mode: 'insensitive' } },
          { creditor: { name: { contains: issuer, mode: 'insensitive' } } },
        ],
      },
      select: { id: true, item: true, amount: true, date: true, isPaid: true },
    });
    return found
      .map((e) => ({
        ...e,
        amount: Number(e.amount),
        date: e.date.toISOString(),
      }))
      .sort((a, b) => Math.abs(a.amount - total) - Math.abs(b.amount - total));
  }

  private async attachExpense(
    tx: Tx,
    userId: string,
    dto: CreateStatementDto,
    dueDate: Date,
  ): Promise<{ expenseId: string; createdExpense: boolean }> {
    if (dto.linkExpenseId) {
      const expense = await tx.expense.findFirst({
        where: { id: dto.linkExpenseId, userId },
        include: { cardStatement: { select: { id: true } } },
      });
      if (!expense) throw new BadRequestException('Despesa invalida.');
      if (expense.cardStatement) {
        throw new ConflictException(
          'Esta despesa ja tem uma fatura importada.',
        );
      }
      // O valor passa a ser o total real da fatura.
      await tx.expense.updateMany({
        where: { id: expense.id, userId },
        data: { amount: dto.total },
      });
      return { expenseId: expense.id, createdExpense: false };
    }

    const creditor =
      (await tx.creditor.findFirst({
        where: { userId, name: { equals: dto.issuer, mode: 'insensitive' } },
        select: { id: true },
      })) ??
      (await tx.creditor.create({
        data: { userId, name: dto.issuer },
        select: { id: true },
      }));
    const expense = await tx.expense.create({
      data: {
        userId,
        item: `Fatura ${dto.issuer}`,
        amount: dto.total,
        date: dueDate,
        isPaid: false,
        creditorId: creditor.id,
      },
    });
    return { expenseId: expense.id, createdExpense: true };
  }
}

/** Texto do PDF. Senha errada/ausente e PDF ilegivel viram 400 com mensagem clara. */
async function extractText(pdf: Buffer, password?: string): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(pdf), password });
  try {
    const result = await parser.getText();
    return result.text;
  } catch (e) {
    const name = (e as { name?: string }).name ?? '';
    if (name === 'PasswordException') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'PDF_PASSWORD',
        message: password
          ? 'Senha do PDF incorreta.'
          : 'Este PDF tem senha. Informe a senha para importar.',
      });
    }
    throw new BadRequestException('Nao consegui ler este PDF.');
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

/** Ids das tags de despesa por nome (sem acento/caixa); cria as que faltam. */
async function resolveTags(tx: Tx, userId: string, names: string[]) {
  const existing = await tx.tag.findMany({
    where: { userId, type: 'EXPENSE' },
    select: { id: true, name: true },
  });
  const byKey = new Map(existing.map((t) => [tagKey(t.name), t.id]));
  for (const raw of names) {
    const name = raw.trim();
    const key = tagKey(name);
    if (!key || byKey.has(key)) continue;
    const created = await tx.tag.create({
      data: { userId, name, type: 'EXPENSE' },
      select: { id: true },
    });
    byKey.set(key, created.id);
  }
  return (name: string) => {
    const id = byKey.get(tagKey(name));
    if (!id) throw new BadRequestException('Categoria invalida.');
    return id;
  };
}

async function learnRule(tx: Tx, userId: string, key: string, tagId: string) {
  await tx.merchantRule.upsert({
    where: { userId_merchantKey: { userId, merchantKey: key } },
    create: { userId, merchantKey: key, tagId },
    update: { tagId },
  });
}
