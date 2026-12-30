import { inicioSemana, somarDias, ultimoDiaMes } from './datas';
// Contas dos relatórios: gastos por grupo de categoria e números de saúde de um período.
import { centavos, type Centavos } from './dinheiro';
import { nDeN, type Lancamento , type ParcelaMes } from './financas';
import type { Categoria } from './categorias';

export interface LinhaGrupo { id: string | null; nome: string; total: Centavos; subs: { id: string | null; nome: string; total: Centavos }[] }

/** Gastos somados por grupo (Moradia, Lazer...), com o detalhe por subcategoria. Mesmas regras do resumo:
 *  saídas e parcelas do cartão; Pix para pessoas vira o grupo "Pix para pessoas" (uma linha por pessoa);
 *  transferência entre contas nossas, ajuste, fatura e estornados ficam de fora. */
export function gastosPorGrupo(ls: Lancamento[], parcelas: ParcelaMes[], cats: Categoria[], pessoas: ReadonlyMap<string, string> = new Map()): LinhaGrupo[] {
  const porCat = new Map<string | null, Centavos>();
  const somar = (id: string | null, v: Centavos) => porCat.set(id, (porCat.get(id) ?? 0) + v);
  for (const p of parcelas) if (p.card_purchases && !p.card_purchases.estornado_em) somar(p.card_purchases.categoria_id, centavos(p.valor));
  const pix = new Map<string, Centavos>();
  for (const l of ls) {
    if (l.estornado_em) continue;
    if (l.tipo === 'saida') somar(l.categoria_id, -centavos(l.valor));
    else if (l.tipo === 'transferencia' && centavos(l.valor) > 0 && pessoas.has(l.conta_id)) pix.set(l.conta_id, (pix.get(l.conta_id) ?? 0) + centavos(l.valor));
  }
  const lista = agrupar(porCat, cats);
  if (pix.size) {
    const subs = [...pix.entries()].map(([id, total]) => ({ id, nome: pessoas.get(id) ?? 'Pessoa', total })).sort((a, b) => b.total - a.total);
    lista.push({ id: 'pix', nome: 'Pix para pessoas', total: subs.reduce((t, x) => t + x.total, 0), subs });
  }
  return lista.sort((a, b) => b.total - a.total);
}

/** Entradas por grupo (Dinheiro › Salário, Vendas Confeitaria...). Só entradas de verdade: Pix entre contas e ajustes não contam. */
export function entradasPorGrupo(ls: Lancamento[], cats: Categoria[]): LinhaGrupo[] {
  const porCat = new Map<string | null, Centavos>();
  for (const l of ls) if (!l.estornado_em && l.tipo === 'entrada') porCat.set(l.categoria_id, (porCat.get(l.categoria_id) ?? 0) + centavos(l.valor));
  return agrupar(porCat, cats).sort((a, b) => b.total - a.total);
}

/** O que ganhamos, categoria por categoria (Salário, Vendas Confeitaria...). Por dentro, quem recebeu. */
export function ganhosPorCategoria(ls: Lancamento[], cats: Categoria[], pessoas: ReadonlyMap<string, string> = new Map()): LinhaGrupo[] {
  const m = new Map<string | null, LinhaGrupo>();
  for (const l of ls) {
    const v = centavos(l.valor);
    if (l.estornado_em || l.tipo !== 'entrada' || !v) continue;
    const c = cats.find((x) => x.id === l.categoria_id), id = c?.id ?? null, quem = l.responsavel_id ?? l.user_id;
    const g = m.get(id) ?? { id, nome: c?.nome ?? 'Sem categoria', total: 0, subs: [] };
    g.total += v;
    const s = g.subs.find((x) => x.id === quem);
    if (s) s.total += v; else if (pessoas.has(quem)) g.subs.push({ id: quem, nome: pessoas.get(quem)!, total: v });
    m.set(id, g);
  }
  for (const g of m.values()) g.subs.sort((a, b) => b.total - a.total);
  return [...m.values()].sort((a, b) => b.total - a.total);
}

function agrupar(porCat: Map<string | null, Centavos>, cats: Categoria[]): LinhaGrupo[] {
  const grupos = new Map<string | null, LinhaGrupo>();
  for (const [catId, total] of porCat) {
    if (total === 0) continue;
    const c = cats.find((x) => x.id === catId);
    const g = c?.pai_id ? cats.find((x) => x.id === c.pai_id) : c;
    const gid = g?.id ?? null;
    const linha = grupos.get(gid) ?? { id: gid, nome: g?.nome ?? 'Sem categoria', total: 0, subs: [] };
    linha.total += total;
    if (c?.pai_id) linha.subs.push({ id: c.id, nome: c.nome, total });
    else if (c) linha.subs.push({ id: c.id, nome: `${c.nome} (sem subcategoria)`, total });
    grupos.set(gid, linha);
  }
  const lista = [...grupos.values()];
  for (const g of lista) {
    g.subs.sort((a, b) => b.total - a.total);
    if (g.subs.length === 1 && g.subs[0].id === g.id) g.subs = [];
  }
  return lista;
}

export interface SessaoEstudo { user_id: string; dia: string; minutos: number | null; materia_id: string }
/** Tempo de estudo por matéria, dias estudados e total. */
export function estudosDoPeriodo(ss: SessaoEstudo[], materias: { id: string; nome: string }[]) {
  const validas = ss.filter((x) => (x.minutos ?? 0) > 0);
  const por = new Map<string, number>();
  for (const x of validas) por.set(x.materia_id, (por.get(x.materia_id) ?? 0) + (x.minutos ?? 0));
  return {
    total: validas.reduce((t, x) => t + (x.minutos ?? 0), 0),
    dias: new Set(validas.map((x) => x.dia)).size,
    sessoes: validas.length,
    porMateria: [...por.entries()].map(([id, minutos]) => ({ nome: materias.find((m) => m.id === id)?.nome ?? 'Matéria', minutos })).sort((a, b) => b.minutos - a.minutos),
  };
}

export interface CheckinRel {
  user_id: string; dia: string; treino: boolean | null; treino_tipo?: string | null; treino_kcal?: number | null; treino_min?: number | null; feriado?: boolean; dieta_kcal?: number | null;
  cardio: boolean | null; cardio_tipo?: string | null; cardios?: { tipo: string; minutos: number | null; kcal?: number | null }[]; dieta: string | null;
}
export interface PesoRel { user_id: string; dia: string; peso_kg: number | string }

export interface Saude {
  diasCheckin: number;
  treinos: number; minutosTreino: number; feriados: number; treinosPorTipo: [string, number][];
  cardios: number; minutosCardio: number; cardioPorTipo: { tipo: string; vezes: number; minutos: number }[];
  /** calorias informadas (opcionais): treino, cardio e por semana (segunda-feira) ou por mês */
  kcal: { treino: number; cardio: number; total: number; porPeriodo: { rotulo: string; kcal: number }[] };
  /** calorias que comeu (opcional): total e média dos dias em que informou */
  comida: { total: number; dias: number; media: number };
  dieta: { seguiu: number; parcial: number; livre: number; nao: number }; acertoDieta: number | null;
  pesoInicio: number | null; pesoFim: number | null; diferenca: number | null;
}

/** Números de saúde de UMA pessoa no período [de, ate]. Peso: o último registro até o começo e até o fim. */
export function saudeDoPeriodo(cs: CheckinRel[], pesos: PesoRel[], de: string, ate: string): Saude {
  const doPeriodo = cs.filter((c) => c.dia >= de && c.dia <= ate);
  const tipos = new Map<string, number>();
  const cardio = new Map<string, { vezes: number; minutos: number }>();
  let minutosTreino = 0, feriados = 0, treinos = 0, cardios = 0, minutosCardio = 0, kTreino = 0, kCardio = 0, comidaTotal = 0, comidaDias = 0;
  // muitas semanas viram meses, para a lista não ficar enorme
  const porMes = diasEntreIso(de, ate) > 70;
  const kPor = new Map<string, number>();
  const somaK = (dia: string, n: number) => { if (!n) return; const k = porMes ? dia.slice(0, 7) : inicioSemana(dia); kPor.set(k, (kPor.get(k) ?? 0) + n); };
  const dieta = { seguiu: 0, parcial: 0, livre: 0, nao: 0 };
  for (const c of doPeriodo) {
    if (c.feriado) feriados++;
    if (c.treino) { treinos++; minutosTreino += c.treino_min ?? 0; const k = c.treino_tipo || 'Sem tipo'; tipos.set(k, (tipos.get(k) ?? 0) + 1); kTreino += c.treino_kcal ?? 0; somaK(c.dia, c.treino_kcal ?? 0); }
    if (c.cardio) {
      const l = c.cardios?.length ? c.cardios : [{ tipo: c.cardio_tipo || 'Sem tipo', minutos: null }];
      for (const x of l) {
        cardios++; minutosCardio += x.minutos ?? 0;
        const e = cardio.get(x.tipo) ?? { vezes: 0, minutos: 0 };
        e.vezes++; e.minutos += x.minutos ?? 0; cardio.set(x.tipo, e);
        kCardio += x.kcal ?? 0; somaK(c.dia, x.kcal ?? 0);
      }
    }
    if (c.dieta && c.dieta in dieta) dieta[c.dieta as keyof typeof dieta]++;
    if (c.dieta_kcal) { comidaTotal += c.dieta_kcal; comidaDias++; }
  }
  const comDieta = dieta.seguiu + dieta.parcial + dieta.livre + dieta.nao;
  // refeição livre planejada conta como dia certo; parcial vale meio
  const acertoDieta = comDieta ? Math.round(((dieta.seguiu + dieta.livre + dieta.parcial / 2) / comDieta) * 100) : null;
  const ordenados = [...pesos].sort((a, b) => a.dia.localeCompare(b.dia));
  const ultimoAte = (d: string) => { const p = ordenados.filter((x) => x.dia <= d).pop(); return p ? Number(p.peso_kg) : null; };
  const primeiroNoPeriodo = ordenados.find((x) => x.dia >= de && x.dia <= ate);
  const pesoInicio = ultimoAte(de) ?? (primeiroNoPeriodo ? Number(primeiroNoPeriodo.peso_kg) : null);
  const pesoFim = ultimoAte(ate);
  const diferenca = pesoInicio !== null && pesoFim !== null ? Math.round((pesoFim - pesoInicio) * 100) / 100 : null;
  return {
    diasCheckin: new Set(doPeriodo.map((c) => c.dia)).size,
    treinos, minutosTreino, feriados, treinosPorTipo: [...tipos.entries()].sort((a, b) => b[1] - a[1]),
    cardios, minutosCardio, cardioPorTipo: [...cardio.entries()].map(([tipo, e]) => ({ tipo, ...e })).sort((a, b) => b.vezes - a.vezes),
    dieta, acertoDieta, pesoInicio, pesoFim, diferenca,
    comida: { total: comidaTotal, dias: comidaDias, media: comidaDias ? Math.round(comidaTotal / comidaDias) : 0 },
    kcal: { treino: kTreino, cardio: kCardio, total: kTreino + kCardio,
      porPeriodo: [...kPor.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, kcal]) => ({
        rotulo: porMes ? `${MESES[Number(k.slice(5)) - 1]}/${k.slice(2, 4)}` : `semana de ${k.slice(8)}/${k.slice(5, 7)}`, kcal })) },
  };
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const diasEntreIso = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00`) - Date.parse(`${a}T12:00`)) / 86400000);

/** 95 -> "1h35"; 40 -> "40 min" */
export function duracao(min: number) {
  return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`;
}

/** Linhas do relatório detalhado (item por item) de UMA pessoa ou do casal. Mesmas regras do resumo. */
export type TipoDetalhe = 'gastos' | 'entradas' | 'pagamentos';
export interface ItemDetalhe { chave: string; dia: string; descricao: string; categoriaId: string | null; quem: string; valor: Centavos; origem: 'conta' | 'cartao' | 'pix' | 'fatura'; parcela?: string; transacaoId?: string; conta?: Lancamento['conta'] }
export function itensDetalhados(tipo: TipoDetalhe, ls: Lancamento[], parcelas: (ParcelaMes & { competencia: string })[], pessoa: string | 'casal',
  pessoasPix: ReadonlyMap<string, string>): ItemDetalhe[] {
  const quemDe = (x: { responsavel_id?: string; user_id: string }) => x.responsavel_id ?? x.user_id;
  const minha = (x: { responsavel_id?: string; user_id: string }) => pessoa === 'casal' || quemDe(x) === pessoa;
  const out: ItemDetalhe[] = [];
  for (const l of ls) {
    if (l.estornado_em || !minha(l)) continue;
    const pix = l.tipo === 'transferencia' && centavos(l.valor) > 0 && pessoasPix.has(l.conta_id);
    const base = { chave: l.id, dia: l.dia, categoriaId: l.categoria_id, quem: quemDe(l), transacaoId: l.id, conta: l.conta, parcela: l.parcela };
    if (tipo === 'entradas' && l.tipo === 'entrada') out.push({ ...base, descricao: l.descricao, valor: centavos(l.valor), origem: 'conta' });
    if (tipo !== 'entradas' && l.tipo === 'saida') out.push({ ...base, descricao: l.descricao, valor: -centavos(l.valor), origem: 'conta' });
    if (tipo !== 'entradas' && pix) out.push({ ...base, descricao: `Pix para ${pessoasPix.get(l.conta_id)}`, valor: centavos(l.valor), origem: 'pix' });
    if (tipo === 'pagamentos' && l.tipo === 'fatura') out.push({ ...base, descricao: l.descricao || 'Fatura do cartão', valor: -centavos(l.valor), origem: 'fatura' });
  }
  if (tipo === 'gastos') {
    parcelas.forEach((p, i) => {
      const c = p.card_purchases;
      if (!c || c.estornado_em || !minha(c)) return;
      out.push({ chave: `p${i}`, dia: p.competencia, descricao: c.descricao, categoriaId: c.categoria_id, quem: quemDe(c), valor: centavos(p.valor), origem: 'cartao', parcela: nDeN(p.numero, c.parcelas) });
    });
  }
  return out.sort((a, b) => b.dia.localeCompare(a.dia) || b.valor - a.valor);
}

export interface Trecho { chave: string; rotulo: string; de: string; ate: string }
/** Divide o período em semanas (até 70 dias) ou meses, para mostrar a evolução. */
export function trechos(de: string, ate: string): { por: 'semana' | 'mes'; lista: Trecho[] } {
  const por = diasEntreIso(de, ate) > 70 ? 'mes' : 'semana', lista: Trecho[] = [];
  for (let d = de; d <= ate && lista.length < 60;) {
    const fim = por === 'mes' ? ultimoDiaMes(d.slice(0, 7)) : somarDias(inicioSemana(d), 6), f = fim > ate ? ate : fim;
    lista.push({ chave: d, de: d, ate: f, rotulo: por === 'mes' ? `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(2, 4)}` : `${d.slice(8)}/${d.slice(5, 7)} a ${f.slice(8)}/${f.slice(5, 7)}` });
    d = somarDias(f, 1);
  }
  return { por, lista };
}
/** Último peso registrado DENTRO do trecho (sem registro = null, não repete o anterior). */
export function pesoNoTrecho(pesos: PesoRel[], pessoa: string, x: Trecho): number | null {
  const p = pesos.filter((w) => w.user_id === pessoa && w.dia >= x.de && w.dia <= x.ate).sort((a, b) => a.dia.localeCompare(b.dia)).pop();
  return p ? Number(p.peso_kg) : null;
}

// calorias gastas (treino + cardio) nesta semana e na passada, de uma pessoa
export function kcalDaSemana(cs: CheckinRel[], pessoa: string, hoje: string) {
  const ini = inicioSemana(hoje), meus = cs.filter((c) => c.user_id === pessoa);
  const de = (a: string, b: string) => saudeDoPeriodo(meus, [], a, b).kcal;
  const esta = de(ini, somarDias(ini, 6)), passada = de(somarDias(ini, -7), somarDias(ini, -1));
  return { de: ini, treino: esta.treino, cardio: esta.cardio, total: esta.total, passada: passada.total };
}
