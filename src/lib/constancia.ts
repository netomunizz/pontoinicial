// Dias seguidos com check-in, sem castigo: uma falta isolada não zera (vira "folga"),
// desde que existam pelo menos 6 dias registrados entre uma folga e outra.
import { somarDias } from './datas';

export const DIAS_ENTRE_FOLGAS = 6;

export function caminho(dias: ReadonlySet<string>, hoje: string): { dias: number; folgas: string[] } {
  let d = dias.has(hoje) ? hoje : somarDias(hoje, -1);
  let n = 0, desdeFolga = DIAS_ENTRE_FOLGAS;
  const folgas: string[] = [];
  for (;;) {
    if (dias.has(d)) { n++; desdeFolga++; }
    else if (desdeFolga >= DIAS_ENTRE_FOLGAS && dias.has(somarDias(d, -1))) { folgas.push(d); desdeFolga = 0; }
    else break;
    d = somarDias(d, -1);
  }
  return { dias: n, folgas };
}
