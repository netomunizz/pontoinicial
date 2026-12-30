// Prepara a frase antes do Assistente ler: abreviações, gírias e erros de digitação comuns.
// Só troca palavras inteiras; números, valores e o resto da frase ficam como estão.
import { normalizar } from './assistente';

const ABREVIACOES: Record<string, string> = {
  vc: 'você', vcs: 'vocês', voce: 'você', q: 'que', oq: 'o que', tb: 'também', tbm: 'também', pq: 'porque', msm: 'mesmo',
  hj: 'hoje', amn: 'amanhã', ont: 'ontem', td: 'tudo', tds: 'todos', dps: 'depois', mt: 'muito', mto: 'muito', mta: 'muita',
  qto: 'quanto', qnt: 'quanto', qnto: 'quanto', qnta: 'quanta', qtos: 'quantos', qts: 'quantos', qtas: 'quantas', qdo: 'quando', qnd: 'quando',
  cmg: 'comigo', ctg: 'contigo', blz: 'beleza', obg: 'obrigado', vlw: 'valeu', pfv: 'por favor', pf: 'por favor', sdds: 'saudades',
  mes: 'mês', ja: 'já', nao: 'não', tô: 'estou', to: 'estou', tá: 'está', ta: 'está', tava: 'estava', tamo: 'estamos',
};

const GIRIAS: Record<string, string> = {
  torrei: 'gastei', torramos: 'gastamos', torrou: 'gastou', queimei: 'gastei', detonei: 'gastei',
  padoca: 'padaria', mercadinho: 'mercado', supermercado: 'mercado', busao: 'ônibus', busão: 'ônibus',
  conto: 'reais', contos: 'reais', pila: 'reais', pilas: 'reais', pau: 'reais', paus: 'reais', mangos: 'reais', merreca: 'pouco',
  grana: 'dinheiro', bufunfa: 'dinheiro', din: 'dinheiro',
};

// palavras que o Assistente usa para entender pedidos (o resto do vocabulário vem do banco: categorias, contas, cartões, pessoas)
const COMUNS = [
  'gastei', 'gastamos', 'gastou', 'paguei', 'pagamos', 'pagou', 'comprei', 'compramos', 'comprou', 'recebi', 'recebemos', 'recebeu',
  'vendi', 'vendemos', 'vendeu', 'lancei', 'lancar', 'lança', 'quanto', 'quantos', 'quantas', 'quando', 'faltam', 'semana', 'ontem',
  'hoje', 'amanhã', 'passado', 'mercado', 'padaria', 'farmácia', 'gasolina', 'combustível', 'almoço', 'janta', 'lanche', 'salário',
  'cartão', 'crédito', 'débito', 'dinheiro', 'parcelado', 'parcelas', 'vezes', 'fatura', 'conta', 'contas', 'boleto', 'vencimento',
  'vence', 'lembrar', 'lembrete', 'treinei', 'treino', 'treinos', 'esteira', 'bicicleta', 'caminhada', 'estudei', 'estudo', 'estudos',
  'calorias', 'água', 'litros', 'dieta', 'peso', 'aniversário', 'feriado', 'feriados', 'natal', 'carnaval', 'janeiro', 'fevereiro',
  'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro', 'transferi', 'transferência',
  'entrada', 'entradas', 'despesa', 'despesas', 'gastos', 'saldo', 'sobrou', 'economizar', 'resumo', 'metas', 'meta', 'cliente', 'clientes',
];

/** distância entre duas palavras (troca, falta, sobra ou inversão de uma letra conta 1) */
export function distancia(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// palavras certas que ficam a uma letra de outra do vocabulário: nunca "corrigir"
const NAO_CORRIGIR = new Set([
  'gostei', 'gostou', 'gostamos', 'direta', 'direto', 'compre', 'comprar', 'pagar', 'pague', 'vender', 'vendo', 'cantas', 'canta', 'contos',
  'testei', 'testes', 'treine', 'treinar', 'estude', 'estudar', 'lembra', 'lembro', 'quantia', 'quente', 'semanal', 'mensal', 'passada',
  'passados', 'passadas', 'contar', 'conto', 'contei', 'contra', 'janela', 'marco', 'marcos', 'maior', 'menor', 'metade', 'mesas', 'medidas',
  'saldos', 'vendas', 'venda', 'gasto', 'gastar', 'gastos', 'ganhei', 'ganhou', 'ganhamos', 'perdi', 'peguei', 'pegou', 'lancha', 'lanches',
  'litro', 'pesos', 'pesou', 'pesei', 'agora', 'aguas', 'dietas', 'fatias', 'faturas', 'boletos', 'treinou', 'estudou', 'recebe', 'receber',
]);

/** "mercadu" -> "mercado"; só palavras de 6+ letras, só uma letra de diferença e só se não houver empate */
function corrigir(palavra: string, vocab: Map<string, string>): string | null {
  const n = normalizar(palavra);
  if (n.length < 6 || vocab.has(n) || NAO_CORRIGIR.has(n) || /\d/.test(n)) return null;
  let achada: string | null = null, empate = false;
  for (const [chave, forma] of vocab) {
    if (Math.abs(chave.length - n.length) > 1 || chave[0] !== n[0]) continue;
    if (distancia(n, chave) === 1) { if (achada && achada !== forma) empate = true; achada = forma; }
  }
  return empate ? null : achada;
}

const PALAVRA = /[\p{L}]+/gu;

/** Devolve a frase pronta para o Assistente. `extras` = nomes de categorias, contas, cartões, pessoas e matérias. */
export function prepararFrase(texto: string, extras: string[] = []): string {
  const vocab = new Map<string, string>();
  for (const p of [...COMUNS, ...extras.flatMap((e) => e.split(/[\s–-]+/))]) {
    const n = normalizar(p);
    if (n.length >= 3 && !vocab.has(n)) vocab.set(n, p.toLowerCase());
  }
  return texto.replace(PALAVRA, (w) => {
    const n = normalizar(w);
    const troca = ABREVIACOES[n] ?? ABREVIACOES[w.toLowerCase()] ?? GIRIAS[n] ?? GIRIAS[w.toLowerCase()];
    if (troca) return troca;
    return corrigir(w, vocab) ?? w;
  });
}
