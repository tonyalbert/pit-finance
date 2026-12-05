/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument */
import { ConflictException } from '@nestjs/common';
import { CardStatementsService } from './card-statements.service';

const EXP = '11111111-1111-4111-8111-111111111111';

function makePrisma() {
  const tags: { id: string; name: string }[] = [
    { id: 't-ali', name: 'Alimentacao' },
  ];
  const tx: any = {
    cardStatement: {
      findFirst: jest.fn(async (): Promise<any> => null),
      create: jest.fn(async () => ({ id: 's1' })),
    },
    tag: {
      findMany: jest.fn(async () => tags),
      create: jest.fn(async ({ data }: any) => {
        const t = { id: `t-${tags.length}`, name: data.name };
        tags.push(t);
        return t;
      }),
    },
    expense: {
      findFirst: jest.fn(
        async (): Promise<any> => ({
          id: EXP,
          cardStatement: null,
        }),
      ),
      updateMany: jest.fn(async () => ({ count: 1 })),
      create: jest.fn(async () => ({ id: 'e-new' })),
    },
    creditor: {
      findFirst: jest.fn(async (): Promise<any> => null),
      create: jest.fn(async () => ({ id: 'c-new' })),
    },
    cardTransaction: { createMany: jest.fn(async () => ({ count: 1 })) },
    merchantRule: { upsert: jest.fn(async () => ({})) },
  };
  return { $transaction: jest.fn(async (fn: any) => fn(tx)), tx, tags };
}

const item = (over: object = {}) => ({
  date: '2026-11-01',
  description: 'Padaria',
  amount: 10,
  kind: 'PURCHASE' as const,
  category: 'Alimentação',
  ...over,
});

describe('CardStatementsService.create', () => {
  let prisma: any;
  let svc: CardStatementsService;
  beforeEach(() => {
    prisma = makePrisma();
    svc = new CardStatementsService(prisma);
  });

  it('vincula a despesa existente e ajusta o valor para o total', async () => {
    await svc.create('A', {
      issuer: 'Nubank',
      dueDate: '2026-12-07',
      total: 10,
      linkExpenseId: EXP,
      items: [item()],
    });
    expect(prisma.tx.expense.updateMany).toHaveBeenCalledWith({
      where: { id: EXP, userId: 'A' },
      data: { amount: 10 },
    });
    expect(prisma.tx.expense.create).not.toHaveBeenCalled();
  });

  it('categoria igual sem acento/caixa reaproveita a tag; nova e criada', async () => {
    await svc.create('A', {
      issuer: 'Nubank',
      dueDate: '2026-12-07',
      total: 15,
      items: [item(), item({ description: 'Ana', amount: 5, category: 'Pix' })],
    });
    expect(prisma.tx.tag.create).toHaveBeenCalledTimes(1);
    const rows = prisma.tx.cardTransaction.createMany.mock.calls[0][0].data;
    expect(rows[0].tagId).toBe('t-ali');
  });

  it('total maior que os lancamentos => linha de ajuste com a diferenca', async () => {
    await svc.create('A', {
      issuer: 'Nubank',
      dueDate: '2026-12-07',
      total: 25.5,
      items: [item()],
    });
    const rows = prisma.tx.cardTransaction.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ kind: 'ADJUSTMENT', amount: 15.5 });
  });

  it('sem vinculo: cria credor e despesa "Fatura <banco>" no vencimento', async () => {
    await svc.create('A', {
      issuer: 'Nubank',
      dueDate: '2026-12-07',
      total: 10,
      items: [item()],
    });
    expect(prisma.tx.creditor.create).toHaveBeenCalled();
    expect(prisma.tx.expense.create.mock.calls[0][0].data).toMatchObject({
      item: 'Fatura Nubank',
      amount: 10,
      creditorId: 'c-new',
      date: new Date('2026-12-07T00:00:00.000Z'),
    });
  });

  it('so aprende as categorias que o usuario escolheu', async () => {
    await svc.create('A', {
      issuer: 'Nubank',
      dueDate: '2026-12-07',
      total: 15,
      items: [
        item(),
        item({ description: 'Ana*', amount: 5, category: 'Pix', learn: true }),
      ],
    });
    expect(prisma.tx.merchantRule.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.tx.merchantRule.upsert.mock.calls[0][0].where).toEqual({
      userId_merchantKey: { userId: 'A', merchantKey: 'ana' },
    });
  });

  it('fatura ja importada => 409 e nada e gravado', async () => {
    prisma.tx.cardStatement.findFirst.mockResolvedValue({ id: 'old' });
    await expect(
      svc.create('A', {
        issuer: 'Nubank',
        dueDate: '2026-12-07',
        total: 10,
        items: [item()],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.tx.cardTransaction.createMany).not.toHaveBeenCalled();
  });
});
