/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument */
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ReceivablesService } from './receivables.service';
import { DebtorsService } from './debtors.service';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const DEBTOR = '11111111-1111-4111-8111-111111111111';

function makePrisma() {
  const row: any = {
    id: 'r1',
    userId: 'A',
    description: 'Emprestimo',
    amount: 300,
    isReceived: false,
    incomeId: null,
    installmentGroupId: null,
    debtor: { id: DEBTOR, name: 'Joao' },
  };
  const prisma: any = {
    row,
    debtor: { findFirst: jest.fn(async (): Promise<any> => ({ id: DEBTOR })) },
    receivable: {
      findFirst: jest.fn(async ({ where }: any) =>
        where.userId === row.userId && where.id === row.id ? { ...row } : null,
      ),
      findMany: jest.fn(async () => []),
      createMany: jest.fn(async ({ data }: any) => ({ count: data.length })),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (where.isReceived === false && row.isReceived) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
      deleteMany: jest.fn(async () => ({ count: 1 })),
    },
    income: {
      create: jest.fn(async ({ data }: any) => ({ id: 'i1', ...data })),
      deleteMany: jest.fn(async () => ({ count: 1 })),
    },
  };
  prisma.$transaction = jest.fn(async (fn: any) => fn(prisma));
  return prisma;
}

describe('ReceivablesService', () => {
  let prisma: any;
  let svc: ReceivablesService;

  beforeEach(() => {
    prisma = makePrisma();
    svc = new ReceivablesService(prisma);
  });

  it('parcelado: divide o total e vence mes a mes', async () => {
    await svc.create('A', {
      debtorId: DEBTOR,
      description: 'Emprestimo',
      amount: 100,
      dueDate: '2026-12-31',
      installments: 3,
    });
    const data = prisma.receivable.createMany.mock.calls[0][0].data;
    expect(data.map((r: any) => r.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(data.map((r: any) => r.dueDate)).toEqual([
      d('2026-12-31'),
      d('2027-01-31'),
      d('2027-02-28'),
    ]);
    expect(data[0].description).toBe('1/3 - Emprestimo');
    expect(new Set(data.map((r: any) => r.installmentGroupId)).size).toBe(1);
  });

  it('devedor de outra conta => 400', async () => {
    prisma.debtor.findFirst.mockResolvedValue(null);
    await expect(
      svc.create('A', {
        debtorId: DEBTOR,
        description: 'X',
        amount: 10,
        dueDate: '2026-12-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.receivable.createMany).not.toHaveBeenCalled();
  });

  it('receber lanca a receita com o valor, a data e o nome do devedor', async () => {
    await svc.receive('A', 'r1', { date: '2026-12-02' });
    expect(prisma.income.create).toHaveBeenCalledWith({
      data: {
        source: 'Emprestimo (Joao)',
        amount: 300,
        date: d('2026-12-02'),
        userId: 'A',
      },
    });
    expect(prisma.row).toMatchObject({
      isReceived: true,
      receivedAt: d('2026-12-02'),
      incomeId: 'i1',
    });
  });

  it('receber duas vezes => 409 e nenhuma receita duplicada', async () => {
    await svc.receive('A', 'r1', {});
    await expect(svc.receive('A', 'r1', {})).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.income.create).toHaveBeenCalledTimes(1);
  });

  it('desfazer volta a pendente e apaga a receita lancada', async () => {
    await svc.receive('A', 'r1', {});
    await svc.unreceive('A', 'r1');
    expect(prisma.income.deleteMany).toHaveBeenCalledWith({
      where: { id: 'i1', userId: 'A' },
    });
    expect(prisma.row).toMatchObject({ isReceived: false, incomeId: null });
  });

  it('outra conta nao recebe nem ve o valor => 404', async () => {
    await expect(svc.receive('B', 'r1', {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.income.create).not.toHaveBeenCalled();
  });

  it('ja recebido: nao deixa mudar o valor', async () => {
    prisma.row.isReceived = true;
    await expect(svc.update('A', 'r1', { amount: 999 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('excluir parcelamento remove so as parcelas pendentes do grupo', async () => {
    prisma.row.installmentGroupId = 'g1';
    await svc.remove('A', 'r1', true);
    expect(prisma.receivable.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'A',
        OR: [{ id: 'r1' }, { installmentGroupId: 'g1', isReceived: false }],
      },
    });
  });
});

describe('DebtorsService', () => {
  it('nome repetido => 409 (nao 500)', async () => {
    const prisma: any = {
      debtor: {
        create: jest.fn(async () => {
          throw Object.assign(new Error('dup'), { code: 'P2002' });
        }),
      },
    };
    await expect(
      new DebtorsService(prisma).create('A', { name: 'Joao' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
