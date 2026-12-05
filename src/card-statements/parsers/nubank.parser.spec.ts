import { parseStatementText } from '.';
import { StatementParseError } from './types';
import { merchantKey, suggestCategory } from '../categorize';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

// Trecho sintetico no formato extraido do PDF do Nubank (nome ficticio).
const FATURA = `Olá, Fulano.
Data de vencimento: 07 JAN 2027
Período vigente: 30 NOV a 30 DEZ
RESUMO DA FATURA ATUAL
Total a pagar R$ 1.329,88
Nu Pagamentos S.A.
TRANSAÇÕES DE 30 NOV A 30 DEZ
Fulano de Tal R$ 1.329,88
30 NOV •••• 1234 Padaria Ribeiro R$ 42,00
01 DEZ •••• 4071 Anthropic* Claude Sub
BRL 110.00 = USD 20.29
Conversão: BRL 5.63 = USD 1 = R$ 5,63
R$ 114,40
01 DEZ IOF de "Anthropic* Claude Sub" R$ 4,00
02 DEZ •••• 1234 Gab S Modas - Parcela 2/2 R$ 125,00
3 de 7
-- 3 of 7 --
FULANO DE TAL
FATURA 07 JAN 2027 EMISSÃO E ENVIO 30 DEZ 2026
TRANSAÇÕES DE 30 NOV A 30 DEZ
08 DEZ Estorno de Uber - NuPay −R$ 22,97
08 DEZ Uber - NuPay R$ 22,97
09 DEZ •••• 1234 Loja Grande R$ 1.000,00
10 DEZ •••• 1234 99* R$ 18,10
11 DEZ •••• 1234 99food *99food R$ 26,38
Pagamentos e Financiamentos -R$ 900,00
06 DEZ Pagamento em 06 DEZ −R$ 900,00
09 DEZ Saldo restante da fatura anterior R$ 0,01
`;

describe('parser Nubank', () => {
  const s = parseStatementText(FATURA);

  it('le banco, vencimento e total', () => {
    expect(s.issuer).toBe('Nubank');
    expect(s.dueDate).toEqual(d('2027-01-07'));
    expect(s.total).toBe(1329.88);
  });

  it('le todos os lancamentos e ignora pagamentos; a soma bate com o total', () => {
    expect(s.transactions).toHaveLength(9);
    const sum = s.transactions.reduce((a, t) => a + t.amount, 0);
    expect(Math.round(sum * 100)).toBe(132988);
  });

  it('compra internacional usa o valor em reais (nao o da conversao)', () => {
    expect(s.transactions[1]).toMatchObject({
      description: 'Anthropic* Claude Sub',
      amount: 114.4,
      kind: 'PURCHASE',
    });
  });

  it('IOF e taxa, estorno e negativo, parcela vira campo proprio', () => {
    expect(s.transactions[2]).toMatchObject({ kind: 'FEE', amount: 4 });
    expect(s.transactions[3]).toMatchObject({
      description: 'Gab S Modas',
      installmentNumber: 2,
      installmentTotal: 2,
    });
    expect(s.transactions[4]).toMatchObject({ kind: 'REFUND', amount: -22.97 });
    expect(s.transactions[6].amount).toBe(1000);
  });

  it('compra de NOV/DEZ numa fatura de JAN fica no ano anterior', () => {
    expect(s.transactions[0].date).toEqual(d('2026-11-30'));
    expect(s.transactions[8].date).toEqual(d('2026-12-11'));
  });

  it('banco desconhecido => erro legivel', () => {
    expect(() => parseStatementText('Banco Qualquer fatura')).toThrow(
      StatementParseError,
    );
  });
});

describe('categorias', () => {
  it.each([
    ['99food *99food', 'Alimentação'],
    ['Ifd*Super Prime Restau', 'Alimentação'],
    ['99*', 'Transporte'],
    ['Uber Uber *Trip Help.U', 'Transporte'],
    ['Blablacar', 'Transporte'],
    ['Ifd*Ifood Club', 'Assinaturas'],
    ['Jcs Farmacia', 'Saúde'],
    ['Mercado Rua Nova', 'Mercado'],
    ['Casa das Sandalias', 'Compras'],
    ['Luzianesouzasampa', 'Outros'],
  ])('%s => %s', (desc, cat) => {
    expect(suggestCategory(desc, 'PURCHASE')).toBe(cat);
  });

  it('IOF e taxa; estorno fica com a categoria e a chave da compra', () => {
    expect(suggestCategory('IOF de "X"', 'FEE')).toBe('Taxas e encargos');
    expect(suggestCategory('Estorno de Uber - NuPay', 'REFUND')).toBe(
      'Transporte',
    );
    expect(merchantKey('Estorno de Uber - NuPay')).toBe(
      merchantKey('Uber - NuPay'),
    );
  });
});
