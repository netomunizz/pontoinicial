// Treino na academia: peso em kg ou placas, quanto mudou desde a última vez.
export type Unidade = 'kg' | 'placas';

const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** "200 kg", "8 placas", "1 placa". */
export function fmtCarga(n: number, u: Unidade | string | null | undefined = 'kg'): string {
  if (u === 'placas') return `${num(n)} ${n === 1 ? 'placa' : 'placas'}`;
  return `${num(n)} kg`;
}

/** Lê "22,5" ou "8"; vazio ou absurdo = null. */
export function lerPeso(t: string): number | null {
  const n = Number(t.replace(',', '.').trim());
  return t.trim() && Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null;
}

/** Quanto o + e o − mudam: placa de 1 em 1; kg de 2 em 2 até 20, depois de 5 em 5. */
export function passo(n: number, u: Unidade): number {
  if (u === 'placas') return 1;
  return n < 20 ? 2 : 5;
}

export interface Anterior { valor: number; unidade: string }

/** Compara o peso de hoje com a última vez (só se for a mesma unidade). */
export function evolucao(hoje: number | null, anterior: Anterior | undefined, u: Unidade): { tipo: 'subiu' | 'igual' | 'caiu' | 'primeira' | 'sem'; texto: string } {
  if (hoje === null) return { tipo: 'sem', texto: 'Sem peso anotado' };
  if (!anterior || anterior.unidade !== u) return { tipo: 'primeira', texto: `Primeira vez: ${fmtCarga(hoje, u)} anotado` };
  const d = Math.round((hoje - anterior.valor) * 100) / 100;
  if (d > 0) return { tipo: 'subiu', texto: `Evoluiu! +${fmtCarga(d, u)} desde a última vez` };
  if (d < 0) return { tipo: 'caiu', texto: `${fmtCarga(-d, u)} a menos que a última vez` };
  return { tipo: 'igual', texto: 'Mesmo peso da última vez' };
}

/** Próximo exercício ainda não terminado, a partir de "de" (dá a volta). -1 = acabou tudo. */
export function proximo(ids: string[], feitos: Set<string>, de: number): number {
  for (let k = 0; k < ids.length; k++) {
    const i = (de + k) % ids.length;
    if (!feitos.has(ids[i])) return i;
  }
  return -1;
}

/** 90 → "1:30". */
export const relogio = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
