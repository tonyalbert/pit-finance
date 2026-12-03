import { splitAmount, summarize, todayUtc } from './receivable-math';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('receivable-math', () => {
  it('divide o total em parcelas sem perder centavos', () => {
    expect(splitAmount(1200, 4)).toEqual([300, 300, 300, 300]);
    expect(splitAmount(100, 3)).toEqual([33.34, 33.33, 33.33]);
    const parts = splitAmount(999.99, 7);
    expect(Math.round(parts.reduce((s, v) => s + v, 0) * 100)).toBe(99999);
  });

  it('hoje e o dia em APP_TIMEZONE, nao em UTC', () => {
    // 02:00 UTC de 04/12 ainda e 03/12 em Sao Paulo (UTC-3).
    process.env.APP_TIMEZONE = 'America/Sao_Paulo';
    expect(todayUtc(new Date('2026-12-04T02:00:00.000Z'))).toEqual(
      d('2026-12-03'),
    );
  });

  it('separa recebido, pendente e atrasado (vencendo hoje nao esta atrasado)', () => {
    const t = summarize(
      [
        { amount: 100, dueDate: d('2026-11-10'), isReceived: true },
        { amount: 200, dueDate: d('2026-11-20'), isReceived: false },
        { amount: 50.5, dueDate: d('2026-12-03'), isReceived: false },
        { amount: 300, dueDate: d('2027-01-10'), isReceived: false },
      ],
      d('2026-12-03'),
    );
    expect(t).toEqual({
      total: 650.5,
      received: 100,
      pending: 550.5,
      pendingCount: 3,
      overdue: 200,
      overdueCount: 1,
      count: 4,
    });
  });
});
