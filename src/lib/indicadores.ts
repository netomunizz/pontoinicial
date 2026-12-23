import type { Checkin } from './tipos';

/** % da dieta: parcial vale meio. Dias sem registro NÃO contam como descumprimento. */
export function percentualDieta(cs: Pick<Checkin, 'dieta'>[]): number | null {
  const reg = cs.filter((c) => c.dieta);
  if (!reg.length) return null;
  const pts = reg.reduce((s, c) => s + (c.dieta === 'seguiu' ? 1 : c.dieta === 'parcial' ? 0.5 : 0), 0);
  return Math.round((pts / reg.length) * 100);
}

export function contar<T>(xs: T[], f: (x: T) => boolean): number {
  return xs.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
}

export function percentual(valor: number, meta: number): number {
  if (meta <= 0) return 0;
  return Math.min(100, Math.round((valor / meta) * 100));
}

/** Dias seguidos (até hoje ou ontem) com check-in registrado. */
export function sequencia(diasComRegistro: Set<string>, hoje: string, somarDias: (d: string, n: number) => string): number {
  let d = diasComRegistro.has(hoje) ? hoje : somarDias(hoje, -1);
  let n = 0;
  while (diasComRegistro.has(d)) { n++; d = somarDias(d, -1); }
  return n;
}
