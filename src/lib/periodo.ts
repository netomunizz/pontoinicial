// Lembrete que dura vários dias: quando começa a próxima vez e o que dizer.
import { diasAte, proximaData, somarDias } from './datas';

/** Começo e fim da vez atual (ou da próxima). Anual: a vez que ainda não acabou. */
export function ocorrencia(dia: string, ate: string | null | undefined, anual: boolean, hoje: string): { inicio: string; fim: string | null } {
  if (!ate) return { inicio: proximaData(dia, anual, hoje), fim: null };
  const dur = Math.max(0, diasAte(dia, ate));
  const inicio = anual ? proximaData(dia, true, somarDias(hoje, -dur)) : dia;
  return { inicio, fim: somarDias(inicio, dur) };
}

const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

/** "faltam 5 dias", "começa hoje", "faltam 3 dias para acabar", "acaba hoje", "acabou há 2 dias". */
export function textoPeriodo(inicio: string, fim: string, hoje: string): string {
  const n = diasAte(hoje, inicio), r = diasAte(hoje, fim);
  if (n > 1) return `faltam ${dias(n)}`;
  if (n === 1) return 'começa amanhã';
  if (r < 0) return `acabou há ${dias(-r)}`;
  if (r === 0) return 'acaba hoje';
  if (n === 0) return `começa hoje · ${dias(r + 1)}`;
  return r === 1 ? 'acaba amanhã' : `faltam ${dias(r)} para acabar`;
}

/** Hoje está dentro do período? */
export const acontecendo = (inicio: string, fim: string, hoje: string) => inicio <= hoje && hoje <= fim;
