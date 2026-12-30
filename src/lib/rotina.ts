// Respostas do assistente sobre rotina e situação de hoje: treino, estudo, água, peso, saldo, faturas e o que vence.
import { brl, centavos } from './dinheiro';
import { diasEntre } from './datas';
import { resumo, somaSaldos, type ContaPagar, type Lancamento, type ParcelaMes, type Saldo } from './financas';
import { duracao } from './relatorios';
import type { AssuntoRotina, Pergunta } from './chat';
import type { Agua, Checkin, Perfil } from './tipos';

export interface DadosRotina {
  hoje: string; uid: string; membros: Perfil[];
  checkins?: Pick<Checkin, 'user_id' | 'dia' | 'treino' | 'treino_tipo' | 'treino_kcal' | 'cardio' | 'cardios' | 'dieta_kcal'>[];
  agua?: Pick<Agua, 'user_id' | 'dia' | 'ml'>[];
  /** histórico da meta de água: cada troca vale a partir de 'desde' */
  metasAgua?: { user_id: string; desde: string; ml: number }[];
  estudos?: { user_id: string; dia: string; minutos: number | null }[];
  pesos?: { user_id: string; dia: string; peso_kg: number | string }[];
  saldos?: Saldo[];
  cartoes?: { nome: string; utilizado: number | string }[];
  contas?: ContaPagar[];
  lancs?: Lancamento[]; lancsAntes?: Lancamento[]; parcelas?: ParcelaMes[]; parcelasAntes?: ParcelaMes[]; idsPessoas?: ReadonlySet<string>;
}

const ROTINA: readonly string[] = ['treinos', 'cardio', 'estudos', 'agua', 'peso', 'calorias', 'saldo', 'cartoes', 'vencer', 'comparar'] satisfies AssuntoRotina[];
export const ehRotina = (q: Pergunta): q is Pergunta & { assunto: AssuntoRotina } => ROTINA.includes(q.assunto);

const num = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
const br = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const plural = (n: number, um: string, mais: string) => `${n} ${n === 1 ? um : mais}`;

export function responderRotina(q: Pergunta & { assunto: AssuntoRotina }, d: DadosRotina): string {
  if (q.assunto === 'saldo') {
    const ativas = (d.saldos ?? []).filter((s) => s.ativa);
    if (!ativas.length) return 'Vocês ainda não têm conta cadastrada.';
    return `Vocês têm ${brl(somaSaldos(ativas))} nas contas hoje.\n${ativas.map((s) => `• ${s.nome}: ${brl(centavos(s.saldo))}`).join('\n')}`;
  }
  if (q.assunto === 'cartoes') {
    const com = (d.cartoes ?? []).filter((c) => centavos(c.utilizado) > 0);
    if (!com.length) return 'Nada em aberto nos cartões.';
    return `Em aberto nos cartões: ${brl(com.reduce((t, c) => t + centavos(c.utilizado), 0))}, contando as parcelas futuras.\n${com.map((c) => `• ${c.nome}: ${brl(centavos(c.utilizado))}`).join('\n')}`;
  }
  if (q.assunto === 'vencer') {
    const atrasadas = (d.contas ?? []).filter((c) => c.status === 'pendente' && c.vencimento < d.hoje);
    const lista = (d.contas ?? []).filter((c) => c.status === 'pendente' && c.vencimento >= q.de && c.vencimento >= d.hoje && c.vencimento <= q.ate).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const linha = (c: ContaPagar) => `• ${br(c.vencimento)} ${c.descricao}: ${c.variavel ? 'valor a confirmar' : brl(centavos(c.valor))}`;
    const cortar = (l: ContaPagar[]) => l.slice(0, 10).map(linha).join('\n') + (l.length > 10 ? `\n…e mais ${l.length - 10}.` : '');
    const total = lista.filter((c) => !c.variavel).reduce((t, c) => t + centavos(c.valor), 0);
    let txt = lista.length ? `${plural(lista.length, 'conta vence', 'contas vencem')} ${q.rotulo}, somando ${brl(total)}.\n${cortar(lista)}` : `Nenhuma conta a pagar ${q.rotulo}.`;
    if (atrasadas.length) txt += `\n\nAtrasadas:\n${cortar(atrasadas)}`;
    return txt;
  }
  if (q.assunto === 'comparar') {
    const meu = <T extends { responsavel_id?: string; user_id: string }>(x: T) => q.pessoa === 'casal' || (x.responsavel_id ?? x.user_id) === q.pessoa;
    const soma = (l: Lancamento[] = [], p: ParcelaMes[] = []) => resumo(l.filter(meu), p.filter((x) => x.card_purchases && meu(x.card_purchases)), d.idsPessoas).saidas;
    const agora = soma(d.lancs, d.parcelas), antes = soma(d.lancsAntes, d.parcelasAntes), dif = agora - antes;
    return `Até o dia ${Number(d.hoje.slice(8))}: ${brl(agora)} neste mês e ${brl(antes)} no mês passado. ${dif === 0 ? 'Deu igual.' : `${brl(Math.abs(dif))} a ${dif > 0 ? 'mais' : 'menos'}.`}\nAs parcelas do cartão entram inteiras nos dois meses.`;
  }

  const pessoas = q.pessoa === 'casal' ? d.membros : d.membros.filter((m) => m.id === q.pessoa);
  const nome = (m: Perfil) => (m.id === d.uid ? 'Você' : m.nome.split(' ')[0]);
  const dentro = (x: { dia: string }) => x.dia >= q.de && x.dia <= q.ate;
  const cap = q.rotulo[0].toUpperCase() + q.rotulo.slice(1);
  const semana = q.rotulo === 'nesta semana';
  const falta = (feito: number, meta: number | undefined, texto: (n: number) => string) => !semana || !meta ? '' : feito >= meta ? ' Meta da semana batida!' : ` Faltam ${texto(meta - feito)} para a meta.`;

  return `${q.assunto === 'peso' ? 'Peso' : cap}:\n${pessoas.map((m) => {
    const cs = (d.checkins ?? []).filter((c) => c.user_id === m.id && dentro(c));
    if (q.assunto === 'treinos') {
      const t = cs.filter((c) => c.treino);
      const tipos = new Map<string, number>();
      for (const c of t) if (c.treino_tipo) tipos.set(c.treino_tipo, (tipos.get(c.treino_tipo) ?? 0) + 1);
      const det = [...tipos].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} (${n})`).join(', ');
      return `• ${nome(m)}: ${plural(t.length, 'treino', 'treinos')}${det ? `, ${det}` : ''}.${falta(t.length, m.meta_treinos_semana ?? 4, (n) => plural(n, 'treino', 'treinos'))}`;
    }
    if (q.assunto === 'cardio') {
      const l = cs.flatMap((c) => (c.cardio ? c.cardios ?? [] : []));
      const min = l.reduce((t, c) => t + (c.minutos ?? 0), 0);
      return `• ${nome(m)}: ${plural(l.length, 'cardio', 'cardios')}${min ? `, ${duracao(min)} no total` : ''}.`;
    }
    if (q.assunto === 'calorias') {
      const g = cs.reduce((t, c) => t + (c.treino_kcal ?? 0) + (c.cardios ?? []).reduce((s, x) => s + (x.kcal ?? 0), 0), 0);
      const comeu = cs.filter((c) => c.dieta_kcal);
      const media = comeu.length ? Math.round(comeu.reduce((t, c) => t + (c.dieta_kcal ?? 0), 0) / comeu.length) : 0;
      return `• ${nome(m)}: gastou ${num(g, 0)} kcal em treinos e cardio${media ? ` e comeu em média ${num(media, 0)} kcal por dia (${plural(comeu.length, 'dia informado', 'dias informados')})` : ''}.`;
    }
    if (q.assunto === 'estudos') {
      const min = (d.estudos ?? []).filter((s) => s.user_id === m.id && dentro(s)).reduce((t, s) => t + (s.minutos ?? 0), 0);
      return `• ${nome(m)}: ${min ? `${duracao(min)} de estudo` : 'nenhum estudo registrado'}.${falta(min, m.meta_estudo_semana_min ?? 300, duracao)}`;
    }
    if (q.assunto === 'agua') {
      const porDia = new Map<string, number>();
      for (const a of d.agua ?? []) if (a.user_id === m.id && dentro(a)) porDia.set(a.dia, (porDia.get(a.dia) ?? 0) + a.ml);
      const total = [...porDia.values()].reduce((t, n) => t + n, 0);
      if (q.de === q.ate) return `• ${nome(m)}: ${num(total / 1000, 2)} L de ${num(m.meta_agua_ml / 1000, 2)} L.`;
      const bateu = [...porDia.entries()].filter(([dia, n]) => n >= metaNoDia(d.metasAgua ?? [], m.id, dia, m.meta_agua_ml)).length;
      const corridos = diasEntre(q.de, q.ate < d.hoje ? q.ate : d.hoje).length;
      return `• ${nome(m)}: ${num(total / 1000)} L. Bateu a meta em ${bateu} de ${plural(corridos, 'dia', 'dias')}.`;
    }
    // peso: o último registro, quanto mudou no período e quanto falta
    const ps = (d.pesos ?? []).filter((p) => p.user_id === m.id).sort((a, b) => a.dia.localeCompare(b.dia));
    const u = ps[ps.length - 1];
    if (!u) return `• ${nome(m)}: nenhum peso registrado.`;
    const antes = ps.filter((p) => p.dia < q.de).pop() ?? ps[0];
    const dif = Number(u.peso_kg) - Number(antes.peso_kg);
    const meta = m.peso_meta ? Math.abs(Number(u.peso_kg) - Number(m.peso_meta)) : null;
    return `• ${nome(m)}: ${num(Number(u.peso_kg))} kg em ${br(u.dia)}${antes !== u && Math.abs(dif) >= 0.05 ? `, ${num(Math.abs(dif))} kg ${dif < 0 ? 'a menos' : 'a mais'} que em ${br(antes.dia)}` : ''}.${meta === null ? '' : meta < 0.05 ? ' Está na meta!' : ` Faltam ${num(meta)} kg para a meta.`}`;
  }).join('\n')}`;
}

/** A meta de água que valia naquele dia (a nova meta não muda os dias que passaram). */
export function metaNoDia(metas: { user_id: string; desde: string; ml: number }[], pessoa: string, dia: string, atual: number): number {
  return metas.filter((x) => x.user_id === pessoa && x.desde <= dia).sort((a, b) => b.desde.localeCompare(a.desde))[0]?.ml ?? atual;
}
