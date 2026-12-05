export type CardTransactionKind = 'PURCHASE' | 'FEE' | 'REFUND' | 'ADJUSTMENT';

export type ParsedTransaction = {
  /** Data da compra (meia-noite UTC). */
  date: Date;
  /** Texto como aparece na fatura, sem o sufixo de parcela. */
  description: string;
  /** Positivo = gasto; negativo = estorno/credito. */
  amount: number;
  kind: CardTransactionKind;
  installmentNumber: number | null;
  installmentTotal: number | null;
};

export type ParsedStatement = {
  issuer: string;
  dueDate: Date;
  /** Total a pagar da fatura. */
  total: number;
  transactions: ParsedTransaction[];
};

export class StatementParseError extends Error {}
