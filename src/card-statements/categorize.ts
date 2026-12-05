// Agrupamento dos lancamentos da fatura em categorias (viram tags de despesa).
// Regra aprendida do usuario (merchantKey => tag) vence; senao, palavras-chave.
import { CardTransactionKind } from './parsers/types';

export const OTHER_CATEGORY = 'Outros';

// Ordem importa: a primeira que casar vence ("99food" e Alimentacao, nao Transporte).
const KEYWORDS: [string, RegExp][] = [
  [
    'Assinaturas',
    /\b(anthropic|claude|openai|chatgpt|netflix|spotify|elevenlabs|torbox|globo|youtube|prime video|amazon prime|disney|hbo|max|deezer|apple|icloud|google|microsoft|github|ifood club|canva|adobe)\b/,
  ],
  [
    'Alimentação',
    /\b(ifd|ifood|99food|rappi|restaurante|restaurant|lanchon\w*|lanches?|padaria|panificadora|pastelaria|mc ?donalds|bobs|burger\w*|pizza\w*|boteco|bar|mokeka|cafe|cafeteria|acai|sorvet\w*|churrasc\w*|sushi|esfiha|habibs|subway|outback|spoleto|giraffas|coco bambu)\b/,
  ],
  [
    'Transporte',
    /\b(uber|99|blablacar|ccr|pedagio|sem parar|veloe|conectcar|posto|shell|ipiranga|petrobras|br mania|combustivel|estacionamento|estapar|metro|cabify|indriver|buser|clickbus)\b/,
  ],
  [
    'Saúde',
    /\b(farmacia|farme|drogaria|drogarias|droga|drogasil|raia|pague menos|panvel|medica|medico|clinica|laboratorio|hospital|odonto)\b/,
  ],
  [
    'Mercado',
    /\b(mercado|supermercado|atacad\w*|assai|carrefour|hortifruti|sacolao|extra|pao de acucar|atacarejo)\b/,
  ],
  [
    'Compras',
    /\b(modas?|sandalias|calcados|shopping|loja|lojas|magazine|renner|riachuelo|cea|shein|shopee|mercadolivre|amazon|americanas|aliexpress|centauro|decathlon|kalunga)\b/,
  ],
];

/** Chave estavel do estabelecimento: minusculas, sem acento, so letras/numeros. Estorno usa a chave da compra. */
export function merchantKey(description: string): string {
  return description
    .replace(/^estorno de /i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Nome de tag comparavel (sem acento/caixa). */
export function tagKey(name: string): string {
  return merchantKey(name);
}

export function suggestCategory(
  description: string,
  kind: CardTransactionKind,
): string {
  if (kind === 'FEE' || kind === 'ADJUSTMENT') return 'Taxas e encargos';
  // Estorno fica na categoria da compra original ("Estorno de Uber" => Transporte).
  const key = merchantKey(description);
  if (/\b(iof|juros|multa|anuidade|encargos?)\b/.test(key)) {
    return 'Taxas e encargos';
  }
  for (const [category, re] of KEYWORDS) {
    if (re.test(key)) return category;
  }
  return OTHER_CATEGORY;
}
