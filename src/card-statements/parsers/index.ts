import { isNubank, parseNubank } from './nubank.parser';
import { ParsedStatement, StatementParseError } from './types';

const PARSERS: {
  detect: (text: string) => boolean;
  parse: (text: string) => ParsedStatement;
}[] = [{ detect: isNubank, parse: parseNubank }];

/** Escolhe o parser pelo conteudo do PDF. Banco desconhecido => erro legivel. */
export function parseStatementText(text: string): ParsedStatement {
  const parser = PARSERS.find((p) => p.detect(text));
  if (!parser) {
    throw new StatementParseError(
      'Ainda nao sei ler faturas deste banco. Por enquanto: Nubank.',
    );
  }
  return parser.parse(text);
}
