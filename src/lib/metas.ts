// Metas por ano: avulsa (contagem) ou mensal (cada mês marcado vale 1).
export const LETRAS_MES = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export interface MetaAno { tipo: 'avulsa' | 'mensal'; alvo: number | string; atual: number | string; meses: number; ano: number | null; encerrada_em: string | null; concluida_em: string | null }

export const marcado = (meses: number, i: number) => ((meses >> i) & 1) === 1;
export const alternarMes = (meses: number, i: number) => (meses ^ (1 << i)) & 4095;
export const contarMeses = (meses: number) => { let n = 0; for (let i = 0; i < 12; i++) if (marcado(meses, i)) n++; return n; };

/** progresso atual da meta (mensal conta os meses marcados) */
export const feito = (m: MetaAno) => (m.tipo === 'mensal' ? contarMeses(m.meses) : Number(m.atual));
export const batida = (m: MetaAno) => feito(m) >= Number(m.alvo);

/** meses do ano que já passaram ou estão em curso (para dizer se a mensal está em dia) */
export function mesesCorridos(ano: number, hoje: string) {
  const a = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7));
  return a < ano ? 0 : a > ano ? 12 : mes;
}

/** meses que já passaram sem marcar */
export function mesesPerdidos(m: MetaAno, hoje: string) {
  if (m.tipo !== 'mensal' || !m.ano) return [];
  const ate = mesesCorridos(m.ano, hoje) - 1; // o mês corrente ainda dá tempo
  return Array.from({ length: Math.max(0, ate) }, (_, i) => i).filter((i) => !marcado(m.meses, i));
}

export function anosDasMetas(metas: MetaAno[], hoje: string) {
  const s = new Set(metas.map((m) => m.ano ?? Number(hoje.slice(0, 4))));
  s.add(Number(hoje.slice(0, 4)));
  return [...s].sort((a, b) => a - b);
}

/** ano que abre: o primeiro ainda não encerrado que tem meta, senão o atual */
export function anoInicial(metas: MetaAno[], hoje: string) {
  const abertos = metas.filter((m) => !m.encerrada_em && m.ano).map((m) => m.ano!);
  const atual = Number(hoje.slice(0, 4));
  if (!abertos.length) return atual;
  const futuros = abertos.filter((a) => a >= atual);
  return futuros.length ? Math.min(...futuros) : Math.max(...abertos);
}

export function balanco<T extends MetaAno>(metas: T[]) {
  return { batidas: metas.filter(batida), falharam: metas.filter((m) => !batida(m)) };
}
