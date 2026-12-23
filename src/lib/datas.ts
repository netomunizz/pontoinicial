// Datas locais em ISO (AAAA-MM-DD), sem fuso UTC trocando o dia.
export function isoLocal(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  return isoLocal(new Date(a, m - 1, d + n));
}
/** Segunda-feira da semana do dia informado. */
export function inicioSemana(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dow = (new Date(a, m - 1, d).getDay() + 6) % 7;
  return somarDias(iso, -dow);
}
export function diasEntre(inicio: string, fim: string): string[] {
  const out: string[] = [];
  for (let x = inicio; x <= fim; x = somarDias(x, 1)) out.push(x);
  return out;
}
export function rotuloDia(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}
/** Último dia do mês "AAAA-MM". */
export function ultimoDiaMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return isoLocal(new Date(a, m, 0));
}
/** Dia D do mês "AAAA-MM", limitado ao último dia (31 em fevereiro vira 28/29). */
export function diaNoMes(mes: string, dia: number): string {
  const fim = ultimoDiaMes(mes);
  return Math.min(dia, Number(fim.slice(8))) === Number(fim.slice(8)) ? fim : `${mes}-${String(dia).padStart(2, '0')}`;
}
/** Próxima vez que a data cai, se repete todo ano (aniversários); senão, a própria data. */
export function proximaData(dia: string, anual: boolean, hoje: string): string {
  if (!anual) return dia;
  const d = Number(dia.slice(8)), m = dia.slice(5, 7), a = Number(hoje.slice(0, 4));
  const deste = diaNoMes(`${a}-${m}`, d);
  return deste >= hoje ? deste : diaNoMes(`${a + 1}-${m}`, d);
}
/** "a primeira em 10/01/2027 e a última em 10/05/2027": uma por mês, no mesmo dia. */
export function primeiraEUltima(venc: string, vezes: number): string {
  const [a, m, d] = venc.split('-').map(Number), t = a * 12 + m - 2 + vezes;
  const fim = diaNoMes(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`, d), br = (x: string) => x.split('-').reverse().join('/');
  return `a primeira em ${br(venc)} e a última em ${br(fim)}`;
}
/** Data que já vem preenchida: hoje, ou o mesmo dia no mês aberto se ele ainda não chegou. */
export const diaSugerido = (hoje: string, de: string) => aPartirDoComeco(hoje < de ? diaNoMes(de.slice(0, 7), Number(hoje.slice(8))) : hoje);
/** Quantos dias de hoje até a data (negativo = já passou). */
export function diasAte(hoje: string, dia: string): number {
  const [a1, m1, d1] = hoje.split('-').map(Number), [a2, m2, d2] = dia.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

/** "1 ano, 10 meses e 26 dias" entre duas datas, pelo calendário. */
export function tempoEntre(de: string, ate: string): string {
  const [a, m, d] = de.split('-').map(Number), [a2, m2, d2] = ate.split('-').map(Number);
  let meses = (a2 - a) * 12 + m2 - m;
  // dia 31 num mês de 30: vale o último dia do mês
  const marco = (n: number) => { const t = a * 12 + m - 1 + n; return diaNoMes(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`, d); };
  if (d2 < d && marco(meses) > ate) meses--;
  const anos = Math.floor(meses / 12), resto = meses % 12, dias = diasAte(marco(meses), ate);
  const p = [[anos, 'ano', 'anos'], [resto, 'mês', 'meses'], [dias, 'dia', 'dias']].filter(([n]) => n).map(([n, um, varios]) => `${n} ${n === 1 ? um : varios}`);
  return p.length > 1 ? `${p.slice(0, -1).join(', ')} e ${p[p.length - 1]}` : p[0] ?? 'hoje é o dia';
}
const DO_CASAL = /casament|namoro/i;
/** Desde quando estão juntos: a data de casamento ou namoro mais antiga das Datas especiais. */
export function juntosDesde(itens: { titulo: string; dia: string; tipo: string; repete_anual: boolean; compartilhado: boolean }[], hoje: string): string | null {
  return itens.filter((x) => x.tipo === 'data' && x.repete_anual && x.compartilhado && DO_CASAL.test(x.titulo) && x.dia <= hoje).map((x) => x.dia).sort()[0] ?? null;
}
/** "Aniversário de casamento" vira "Aniversário de casamento: 2 anos" na data que vem. */
export function comAnos(titulo: string, dia: string, prox: string): string {
  const n = Number(prox.slice(0, 4)) - Number(dia.slice(0, 4));
  return DO_CASAL.test(titulo) && n > 0 ? `${titulo}: ${n} ${n === 1 ? 'ano' : 'anos'}` : titulo;
}

/** O casal começou a usar para valer em janeiro de 2027: antes disso, o dinheiro já abre nesse mês. */
export const PRIMEIRO_MES = '2027-01';
/** Conta a pagar nunca vence antes do começo: 22/12/2026 vira 22/01/2027. */
export const aPartirDoComeco = (dia: string) => (dia && dia.slice(0, 7) < PRIMEIRO_MES ? diaNoMes(PRIMEIRO_MES, Number(dia.slice(8))) : dia);
export const mesDoDinheiro = (hoje: string) => (hoje.slice(0, 7) < PRIMEIRO_MES ? PRIMEIRO_MES : hoje.slice(0, 7));
