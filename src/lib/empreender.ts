// Datas de clientes: aniversário (todo ano), bebê (todo mês até 1 ano, depois todo ano) e outras.
import { diaNoMes, diasAte, somarDias } from './datas';

export interface DataCliente {
  id: string; nome: string; tipo: 'aniversario' | 'bebe' | 'outra'; ocasiao: string | null; dia: string; com_ano: boolean; repete: boolean; telefone: string | null;
  a_cada?: 'ano' | 'mes' | 'semana';
  comprou: 'pessoa' | 'parente' | 'ninguem'; comprador_nome: string | null; comprador_relacao: string | null; comprador_telefone: string | null; pedido: string | null; avisar_dias: number; falado_ate: string | null;
}
export interface Tarefa { id: string; titulo: string; dia: string | null; feito_em: string | null }
export interface Vez { dia: string; meses: number }

const somarMeses = (dia: string, n: number) => { const [a, m, d] = dia.split('-').map(Number), t = a * 12 + m - 1 + n; return diaNoMes(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`, d); };

/** A próxima vez (hoje conta) e a última que passou. */
export function vezes(x: Pick<DataCliente, 'tipo' | 'dia' | 'repete' | 'a_cada'>, hoje: string): { proxima: Vez | null; ultima: Vez | null } {
  if (!x.repete) { const v = { dia: x.dia, meses: 0 }; return x.dia >= hoje ? { proxima: v, ultima: null } : { proxima: null, ultima: v }; }
  const cada = x.tipo === 'outra' ? x.a_cada ?? 'ano' : 'ano';
  if (cada === 'semana') {
    const k = x.dia >= hoje ? 0 : Math.ceil(diasAte(x.dia, hoje) / 7);
    const em = (n: number): Vez => ({ dia: somarDias(x.dia, n * 7), meses: 0 });
    return { proxima: em(k), ultima: k > 0 ? em(k - 1) : null };
  }
  const passos = (n: number) => (cada === 'mes' ? n : x.tipo === 'bebe' && n <= 12 ? n : x.tipo === 'bebe' ? (n - 11) * 12 : n * 12);
  let n = x.dia >= hoje && x.tipo !== 'bebe' ? 0 : 1;
  // pula direto para perto de hoje
  const anos = Number(hoje.slice(0, 4)) - Number(x.dia.slice(0, 4)) - 2;
  if (anos > 1) n = cada === 'mes' ? anos * 12 : x.tipo === 'bebe' ? anos + 11 : anos;
  while (somarMeses(x.dia, passos(n)) < hoje) n++;
  const v = (k: number): Vez => ({ dia: somarMeses(x.dia, passos(k)), meses: passos(k) });
  return { proxima: v(n), ultima: n > 1 ? v(n - 1) : null };
}

/** "7 anos", "5 meses", "1 ano"; sem o ano de nascimento, vazio. */
export function quanto(x: Pick<DataCliente, 'com_ano' | 'repete' | 'a_cada'>, v: Vez | null): string {
  if (!v || !x.com_ano || !x.repete || !v.meses || (x.a_cada && x.a_cada !== 'ano')) return '';
  if (v.meses < 12) return v.meses === 1 ? '1 mês' : `${v.meses} meses`;
  const a = v.meses / 12;
  return a === 1 ? '1 ano' : `${a} anos`;
}

/** Dia e mês + quantos anos fez da última vez = data de nascimento. */
export function nascimento(mes: number, dia: number, idade: number | null, hoje: string): string {
  const mm = String(mes).padStart(2, '0');
  if (idade === null) return diaNoMes(`2000-${mm}`, dia);
  const ano = Number(hoje.slice(0, 4));
  return diaNoMes(`${(diaNoMes(`${ano}-${mm}`, dia) <= hoje ? ano : ano - 1) - idade}-${mm}`, dia);
}

export const jaFalei = (x: DataCliente, v: Vez | null) => !!v && !!x.falado_ate && x.falado_ate >= v.dia;
/** Está na hora de falar com a pessoa. */
export function naHora(x: DataCliente, hoje: string): boolean {
  const v = vezes(x, hoje).proxima;
  return !!v && diasAte(hoje, v.dia) <= x.avisar_dias && !jaFalei(x, v);
}
export const emQuantos = (hoje: string, dia: string) => { const n = diasAte(hoje, dia); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`; };

/** Com quem falar: o parente que comprou, ou a própria pessoa. */
export const contato = (x: DataCliente) => (x.comprou === 'parente' ? { nome: x.comprador_nome || 'quem comprou', telefone: x.comprador_telefone ?? x.telefone } : { nome: x.nome, telefone: x.telefone });
export const soNumeros = (t: string) => t.replace(/\D/g, '');
export function telefoneBr(t: string): string {
  const d = t.length > 11 && t.startsWith('55') ? t.slice(2) : t;
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d.length === 9 ? `${d.slice(0, 5)}-${d.slice(5)}` : d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4)}` : t;
}
export function mensagem(x: DataCliente, v: Vez): string {
  const quem = contato(x).nome.split(' ')[0], dia = v.dia.split('-').reverse().slice(0, 2).join('/'), q = quanto(x, v), dele = x.comprou === 'parente';
  const fato = x.tipo === 'outra' ? `${x.ocasiao} ${dele ? `(${x.nome}) ` : ''}é dia ${dia}` : dele ? (q ? `${x.nome} faz ${q} dia ${dia}` : `O aniversário de ${x.nome} é dia ${dia}`) : x.tipo === 'bebe' ? `${x.nome} faz ${q} dia ${dia}` : `Seu aniversário é dia ${dia}`;
  return `Oi${dele || x.tipo !== 'bebe' ? `, ${quem}` : ''}! ${fato}. Já quer deixar encomendado?`;
}
