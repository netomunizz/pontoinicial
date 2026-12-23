// "gastei 100, 50 é da moto e 50 é pra fazer bolo" -> UMA compra de 100 repartida em duas categorias.
import { lerNumero, normalizar } from './assistente';
import type { Centavos } from './dinheiro';

export interface ParteTexto { descricao: string; valor: Centavos }
/** `base`: a mesma compra numa frase simples, para descobrir conta, cartão, dia e parcelas. `certo`: as partes somam o total. */
export interface Divisao { total: Centavos; partes: ParteTexto[]; base: string; certo: boolean }

const FALA_DE_DINHEIRO = /\b(gast\w*|compr\w*|pagu\w*|pagamos|pago|recebi|recebemos|ganhei|ganhamos|vendi|vendemos|entrou|custou|deu|reais|real|conto|contos)\b|r\$/;
const OUTRA_COISA = /^(quant|qual|quais|como|onde|sera)|\?\s*$|\b(vence\w*|vencimento|cobrar|todo mes|lembr\w+)\b/;
const E_DIVISAO = /\b(sendo|porem|mas|so que|divid\w*|repart\w*|separ\w*|categorias?|metade|resto|restante|uma compra so)\b/;
const VALOR = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:reais|real|contos?)\b)?|\b(?:a\s+)?(?:outra\s+)?metade\b|\bo?\s*(?:resto|restante)\b/g;
// palavras que ligam a frase, mas não dizem o que foi comprado
const LIGACAO = new Set(('porem mas e que sao eh foi foram era sendo so da do de das dos pra para pro com no na nos nas em fazer comprar comprei compra compras gastei gastamos gasto paguei pagamos recebi recebemos '
  + 'ganhei vendi entrou o a os as um uma reais real conto contos usar usei minha meu minhas meus ai deu total tudo ao todo hoje ontem anteontem foi pagar numa dividido dividida dividi dividir categoria categorias parte').split(' '));

function nome(trecho: string): string {
  // "bolo porém uma compra só..." : o que vem depois do "porém" já não é o nome
  const corte = /\s(?:por[eé]m|mas|s[oó] que|sendo)\s/i.exec(trecho.replace(/^[\s,.;:]*(?:por[eé]m|mas|s[oó] que|sendo)\s/i, (x) => ' '.repeat(x.length)));
  const w = (corte ? trecho.slice(0, corte.index) : trecho).split(/[\s,;:]+/).map((x) => x.replace(/^[.()"]+|[.()"!]+$/g, '')).filter(Boolean);
  while (w.length && LIGACAO.has(normalizar(w[0]))) w.shift();
  while (w.length && LIGACAO.has(normalizar(w[w.length - 1]))) w.pop();
  const s = w.join(' ').slice(0, 100);
  return /\p{L}{2}/u.test(s) ? s[0].toUpperCase() + s.slice(1) : '';
}

export function dividirCompra(frase: string, contas: string[] = []): Divisao | null {
  const texto = frase.normalize('NFC').trim(), t = normalizar(texto);
  if (t.length !== texto.length || !FALA_DE_DINHEIRO.test(t) || OUTRA_COISA.test(t)) return null;

  // como pagou, quando e em quantas vezes: valem para a compra toda e saem da leitura dos nomes
  const nomes = ['cartao de credito', 'cartao', 'credito', 'debito', 'pix', 'dinheiro', ...contas.map((c) => normalizar(c).trim()).filter(Boolean)]
    .sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const geral = new RegExp([`\\b(?:no|na|pelo|pela|via|em|com o|com a)\\s+(?:${nomes})(?:\\s+(?:do |da |no |na )?(?:${nomes}))*\\b`, String.raw`\b(?:em\s+)?\d{1,2}\s*(?:x|vezes|parcelas)\b`,
    String.raw`\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b`, String.raw`\bdia \d{1,2}\b`, String.raw`\b(?:hoje|anteontem|ontem)\b`].join('|'), 'g');
  const extras = [...t.matchAll(geral)].map((m) => texto.slice(m.index, m.index + m[0].length));
  const apagar = (s: string, r: RegExp) => { let o = s; for (const m of t.matchAll(r)) o = o.slice(0, m.index) + ' '.repeat(m[0].length) + o.slice(m.index + m[0].length); return o; };
  const lido = apagar(apagar(texto, geral), /\b(?:\d+|duas|dois|tres)\s+(?:categorias?|coisas|partes|itens|lancamentos|compras)\b/g), n = normalizar(lido);

  type Pedaco = { ini: number; fim: number; v: Centavos | 'metade' | 'resto' };
  const achados: Pedaco[] = [...n.matchAll(VALOR)].map((m) => ({ ini: m.index, fim: m.index + m[0].length, v: m[1] ? lerNumero(m[1]) ?? 0 : /metade/.test(m[0]) ? 'metade' as const : 'resto' as const }));
  const soma = (l: Pedaco[]) => l.reduce((s, x) => s + (typeof x.v === 'number' ? x.v : 0), 0);
  if (achados.length < 2 || achados.some((x) => x.v === 0)) return null;
  const so = achados.every((x) => typeof x.v === 'number');

  let total: Centavos, partes: Pedaco[], cabeca = '';
  const ult = achados[achados.length - 1];
  if (so && achados.length > 2 && soma(achados.slice(0, -1)) === ult.v && /\b(total|tudo|todo|deu)\b/.test(n.slice(achados[achados.length - 2].fim))) {
    total = ult.v as number; partes = achados.slice(0, -1); // "50 da moto e 50 de bolo, deu 100"
  } else {
    if (typeof achados[0].v !== 'number') return null;
    total = achados[0].v; partes = achados.slice(1); cabeca = lido.slice(0, achados[0].ini) + ' ' + lido.slice(achados[0].fim, partes[0].ini);
    // o total repetido no fim ("... uma compra só de 100") não é outra parte
    const rep = partes.length > 2 ? partes.findIndex((x) => x.v === total) : -1;
    if (rep >= 0 && so && soma(partes) - total === total) partes = partes.filter((_, i) => i !== rep);
  }
  const marcada = E_DIVISAO.test(t);
  let metades = 0;
  const vs = partes.map((p) => (p.v === 'metade' ? (metades++ ? total - Math.floor(total / 2) : Math.floor(total / 2)) : p.v));
  const dito = vs.reduce<number>((s, v) => s + (typeof v === 'number' ? v : 0), 0);
  const valores = vs.map((v) => (v === 'resto' ? total - dito : v as number));
  if (valores.some((v) => v <= 0) || vs.filter((v) => v === 'resto').length > 1) return null;
  const s = valores.reduce((a, b) => a + b, 0);
  if (s > total || (s < total && !marcada)) return null;

  // o nome vem depois do valor ("50 da moto") ou antes ("moto 50")
  const limites = [...partes, ...achados.filter((x) => !partes.includes(x))].map((x) => x.ini).sort((a, b) => a - b);
  const depois = partes.map((p) => nome(lido.slice(p.fim, limites.find((x) => x > p.ini) ?? lido.length)));
  const antes = partes.map((p) => nome(lido.slice(Math.max(0, ...achados.filter((x) => x.fim <= p.ini).map((x) => x.fim)), p.ini)));
  const nomesPartes = depois.every(Boolean) ? depois : antes.every(Boolean) ? antes : depois;
  const out = partes.map((_, i) => ({ descricao: nomesPartes[i], valor: valores[i] }));
  if (out.length === 1) {
    // "gastei 100 no mercado, sendo 40 de bolo": o que sobra é do próprio mercado
    const c = nome(cabeca);
    if (!marcada || !c || s >= total) return null;
    out.unshift({ descricao: c, valor: total - s });
  }
  if (out.length > 10 || out.filter((p) => p.descricao).length === 0) return null;
  const verbo = /\b(recebi|recebemos|ganhei|ganhamos|vendi|vendemos|entrou)\b/.test(t) ? 'recebi' : 'gastei';
  return { total, partes: out, base: [verbo, (total / 100).toFixed(2).replace('.', ','), 'compra', ...extras].join(' '), certo: out.reduce((a, p) => a + p.valor, 0) === total };
}
