// Helpers puros dos valores a receber. Datas sao meia-noite UTC; "hoje" e calculado em APP_TIMEZONE.
import { appTimezone, toDateOnly } from '../fixed-expenses/occurrence-utils';

/** Meia-noite UTC do dia de hoje no fuso da aplicacao. */
export function todayUtc(now: Date = new Date()): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: appTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return toDateOnly(ymd);
}

/** Divide o total em `n` parcelas (centavos exatos): a sobra vai, 1 centavo por vez, nas primeiras. */
export function splitAmount(total: number, n: number): number[] {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / n);
  const rest = cents - base * n;
  return Array.from(
    { length: n },
    (_v, i) => (base + (i < rest ? 1 : 0)) / 100,
  );
}

export type ReceivableRow = {
  amount: number;
  dueDate: Date;
  isReceived: boolean;
};

export type ReceivableTotals = {
  total: number;
  received: number;
  pending: number;
  pendingCount: number;
  /** Pendentes com vencimento antes de hoje. */
  overdue: number;
  overdueCount: number;
  count: number;
};

const round2 = (v: number) => Math.round(v * 100) / 100;

export function summarize(
  rows: ReceivableRow[],
  today: Date,
): ReceivableTotals {
  const t: ReceivableTotals = {
    total: 0,
    received: 0,
    pending: 0,
    pendingCount: 0,
    overdue: 0,
    overdueCount: 0,
    count: rows.length,
  };
  for (const r of rows) {
    t.total += r.amount;
    if (r.isReceived) {
      t.received += r.amount;
      continue;
    }
    t.pending += r.amount;
    t.pendingCount++;
    if (r.dueDate.getTime() < today.getTime()) {
      t.overdue += r.amount;
      t.overdueCount++;
    }
  }
  t.total = round2(t.total);
  t.received = round2(t.received);
  t.pending = round2(t.pending);
  t.overdue = round2(t.overdue);
  return t;
}
