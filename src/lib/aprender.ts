// O assistente aprende com o que vocês já lançaram: mesma descrição, mesma categoria. Tudo local.
import { normalizar } from './assistente';

export interface Passado { descricao: string; categoria_id: string | null; conta_id?: string | null }

const COMUNS = new Set(['para', 'com', 'dos', 'das', 'pra', 'pro', 'uma', 'uns', 'umas', 'compra', 'pagamento', 'pago', 'gasto', 'hoje', 'ontem', 'reais', 'mes', 'loja', 'pix']);
const palavras = (s: string) => normalizar(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !COMUNS.has(w));

function maisVotado(votos: Map<string, number>, minimo: number): string | null {
  const [a, b] = [...votos.entries()].sort((x, y) => y[1] - x[1]);
  // empate = dúvida: melhor perguntar do que errar
  return a && a[1] >= minimo && (!b || a[1] > b[1]) ? a[0] : null;
}

/** Categoria que vocês costumam usar para essa descrição (ou null, se não der para ter certeza). */
export function categoriaAprendida(descricao: string, passado: Passado[], validas: ReadonlySet<string>): string | null {
  const alvo = normalizar(descricao).trim(), minhas = new Set(palavras(descricao));
  const iguais = new Map<string, number>(), parecidos = new Map<string, number>();
  for (const p of passado) {
    if (!p.categoria_id || !validas.has(p.categoria_id)) continue;
    if (alvo && normalizar(p.descricao).trim() === alvo) iguais.set(p.categoria_id, (iguais.get(p.categoria_id) ?? 0) + 1);
    else if (palavras(p.descricao).some((w) => minhas.has(w))) parecidos.set(p.categoria_id, (parecidos.get(p.categoria_id) ?? 0) + 1);
  }
  return maisVotado(iguais, 1) ?? maisVotado(parecidos, 2);
}

/** Conta mais usada nos últimos lançamentos (o passado vem do mais novo para o mais antigo). */
export function contaDeSempre(passado: Passado[], ativas: ReadonlySet<string>): string | null {
  const votos = new Map<string, number>();
  for (const p of passado.filter((x) => x.conta_id && ativas.has(x.conta_id)).slice(0, 20)) votos.set(p.conta_id!, (votos.get(p.conta_id!) ?? 0) + 1);
  return maisVotado(votos, 3);
}
