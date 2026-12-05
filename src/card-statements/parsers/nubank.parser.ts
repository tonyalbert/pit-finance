// Fatura do Nubank (texto extraido do PDF). Formato das linhas de transacao:
//   "31 OUT •••• 8179 Luzianesouzasampa R$ 43,00"
//   "31 OUT •••• 4071 Anthropic* Claude Sub"  + linhas de conversao + "R$ 114,40"
//   "08 NOV Estorno de Uber - NuPay −R$ 22,97"
// A secao "Pagamentos e Financiamentos" (pagamento da fatura anterior) e ignorada.
import {
  ParsedStatement,
  ParsedTransaction,
  StatementParseError,
} from './types';

const MONTHS: Record<string, number> = {
  JAN: 1,
  FEV: 2,
  MAR: 3,
  ABR: 4,
  MAI: 5,
  JUN: 6,
  JUL: 7,
  AGO: 8,
  SET: 9,
  OUT: 10,
  NOV: 11,
  DEZ: 12,
};
const MONTH_RE = Object.keys(MONTHS).join('|');

const AMOUNT = String.raw`([−-])?R\$\s?([\d.]+,\d{2})`;
const TX_START = new RegExp(String.raw`^(\d{2}) (${MONTH_RE}) (.+)$`);
const TRAILING_AMOUNT = new RegExp(String.raw`\s${AMOUNT}$`);
const ONLY_AMOUNT = new RegExp(String.raw`^${AMOUNT}$`);
const CARD_PREFIX = /^•+\s?\d{4}\s+/;
const INSTALLMENT = /\s*-\s*Parcela (\d+)\/(\d+)$/i;

/** "1.304,35" => 1304.35 */
export function parseBrl(value: string): number {
  return Number(value.replace(/\./g, '').replace(',', '.'));
}

export function isNubank(text: string): boolean {
  return /Nu Pagamentos S\.A\./.test(text) && /TRANSAÇÕES/.test(text);
}

export function parseNubank(text: string): ParsedStatement {
  const due = text.match(
    new RegExp(String.raw`Data de vencimento:\s*(\d{2}) (${MONTH_RE}) (\d{4})`),
  );
  const total = text.match(
    new RegExp(String.raw`Total a pagar\s+R\$\s?([\d.]+,\d{2})`),
  );
  if (!due || !total) {
    throw new StatementParseError(
      'Nao encontrei o vencimento ou o total da fatura do Nubank.',
    );
  }
  const dueYear = Number(due[3]);
  const dueMonth = MONTHS[due[2]];
  const dueDate = new Date(Date.UTC(dueYear, dueMonth - 1, Number(due[1])));

  // Compras sao anteriores ao vencimento: mes depois do vencimento => ano anterior (ex.: DEZ numa fatura de JAN).
  const dateOf = (day: string, mon: string) => {
    const m = MONTHS[mon];
    const y = m > dueMonth ? dueYear - 1 : dueYear;
    return new Date(Date.UTC(y, m - 1, Number(day)));
  };

  const transactions: ParsedTransaction[] = [];
  let inTransactions = false;
  let pending: { date: Date; description: string } | null = null;

  const push = (
    date: Date,
    rawDescription: string,
    sign: string | undefined,
    value: string,
  ) => {
    let description = rawDescription.replace(CARD_PREFIX, '').trim();
    let installmentNumber: number | null = null;
    let installmentTotal: number | null = null;
    const inst = description.match(INSTALLMENT);
    if (inst) {
      installmentNumber = Number(inst[1]);
      installmentTotal = Number(inst[2]);
      description = description.replace(INSTALLMENT, '').trim();
    }
    const amount = (sign ? -1 : 1) * parseBrl(value);
    const kind =
      amount < 0
        ? 'REFUND'
        : /^IOF de /i.test(description)
          ? 'FEE'
          : 'PURCHASE';
    transactions.push({
      date,
      description,
      amount,
      kind,
      installmentNumber,
      installmentTotal,
    });
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^TRANSAÇÕES DE /i.test(line)) {
      inTransactions = true;
      continue;
    }
    if (/^Pagamentos e Financiamentos/i.test(line)) {
      inTransactions = false;
      pending = null;
      continue;
    }
    if (!inTransactions || !line) continue;

    if (pending) {
      // Compra internacional: a descricao vem antes, o valor em reais numa linha so dele.
      const only = line.match(ONLY_AMOUNT);
      if (only) {
        push(pending.date, pending.description, only[1], only[2]);
        pending = null;
      }
      continue;
    }

    const start = line.match(TX_START);
    if (!start) continue;
    const date = dateOf(start[1], start[2]);
    const rest = start[3];
    const trailing = rest.match(TRAILING_AMOUNT);
    if (trailing) {
      push(date, rest.slice(0, trailing.index), trailing[1], trailing[2]);
    } else {
      pending = { date, description: rest };
    }
  }

  if (transactions.length === 0) {
    throw new StatementParseError(
      'Nao encontrei lancamentos na fatura do Nubank.',
    );
  }
  return {
    issuer: 'Nubank',
    dueDate,
    total: parseBrl(total[1]),
    transactions,
  };
}
