// Respostas do chat para perguntas de relatório ("quanto eu gastei esse mês?", "quanto gastei com bolos e quanto vendi?").
// Mesmas regras dos Relatórios: cartão conta no mês da fatura; Pix para pessoa é gasto; Pix entre contas, ajuste e fatura não.
import { brl, centavos, type Centavos } from './dinheiro';
import { ehPixPessoa, resumo, type Lancamento, type ParcelaMes } from './financas';
import { ganhosPorCategoria, gastosPorGrupo } from './relatorios';
import type { Categoria } from './categorias';
import type { Pergunta } from './chat';

export interface DadosPergunta {
  lancs: Lancamento[];
  parcelas: ParcelaMes[];
  cats: Categoria[];
  pessoasPix: ReadonlyMap<string, string>;
  membros: { id: string; nome: string }[];
  uid: string;
  /** dia ou semana: cartão pela data da compra (lib/lancados.ts) */
  curto?: boolean;
}

const quemDe = (l: { responsavel_id?: string; user_id: string }) => l.responsavel_id ?? l.user_id;

/** a categoria e as subcategorias dela */
function familia(cats: Categoria[], id: string): Set<string> {
  return new Set([id, ...cats.filter((c) => c.pai_id === id).map((c) => c.id)]);
}

function filtrar(d: DadosPergunta, pessoa: string | 'casal') {
  const ls = d.lancs.filter((l) => !l.estornado_em && (pessoa === 'casal' || quemDe(l) === pessoa));
  const pc = d.parcelas.filter((p) => p.card_purchases && !p.card_purchases.estornado_em && (pessoa === 'casal' || quemDe(p.card_purchases) === pessoa));
  return { ls, pc };
}

function gastoNaFamilia(ls: Lancamento[], pc: ParcelaMes[], ids: Set<string>): Centavos {
  let t = 0;
  for (const l of ls) if (l.tipo === 'saida' && l.categoria_id && ids.has(l.categoria_id)) t += -centavos(l.valor);
  for (const p of pc) if (p.card_purchases?.categoria_id && ids.has(p.card_purchases.categoria_id)) t += centavos(p.valor);
  return t;
}
function entradaNaFamilia(ls: Lancamento[], ids: Set<string>): Centavos {
  let t = 0;
  for (const l of ls) if (l.tipo === 'entrada' && l.categoria_id && ids.has(l.categoria_id)) t += centavos(l.valor);
  return t;
}

export function responder(q: Pergunta, d: DadosPergunta): string {
  const nome = q.pessoa === 'casal' ? 'Vocês dois' : q.pessoa === d.uid ? 'Você' : (d.membros.find((m) => m.id === q.pessoa)?.nome.split(' ')[0] ?? 'Essa pessoa');
  const { ls, pc } = filtrar(d, q.pessoa);
  const ids = new Set(d.pessoasPix.keys());
  const top = (linhas: { nome: string; total: Centavos }[]) => linhas.slice(0, 5).map((g) => `• ${g.nome}: ${brl(g.total)}`).join('\n');

  if (q.assunto === 'confeitaria') {
    const grupo = d.cats.find((c) => c.tipo === 'despesa' && !c.pai_id && c.nome.toLowerCase() === 'confeitaria');
    const vendas = d.cats.filter((c) => c.tipo === 'receita' && /confeitaria|bolo/i.test(c.nome));
    const gasto = grupo ? gastoNaFamilia(ls, pc, familia(d.cats, grupo.id)) : 0;
    const vendido = vendas.reduce((t, c) => t + entradaNaFamilia(ls, familia(d.cats, c.id)), 0);
    const lucro = vendido - gasto;
    let txt = `${nome} ${q.rotulo}: gastou ${brl(gasto)} com a confeitaria e as vendas trouxeram ${brl(vendido)}. ${lucro >= 0 ? `Sobrou ${brl(lucro)} de lucro.` : `Faltou ${brl(-lucro)} para cobrir os gastos.`}`;
    if (q.pessoa !== 'casal') {
      const c = filtrar(d, 'casal');
      const g2 = grupo ? gastoNaFamilia(c.ls, c.pc, familia(d.cats, grupo.id)) : 0;
      const v2 = vendas.reduce((t, x) => t + entradaNaFamilia(c.ls, familia(d.cats, x.id)), 0);
      if (g2 !== gasto || v2 !== vendido) txt += `\nO casal todo: gastou ${brl(g2)} e vendeu ${brl(v2)}.`;
    }
    return txt;
  }

  if (q.assunto === 'gastos' && q.categoriaId) {
    const c = d.cats.find((x) => x.id === q.categoriaId);
    const total = gastoNaFamilia(ls, pc, familia(d.cats, q.categoriaId));
    return `${nome} ${q.rotulo}: ${brl(total)} em ${c?.nome ?? 'essa categoria'}.`;
  }
  if (q.assunto === 'entradas' && q.categoriaId) {
    const c = d.cats.find((x) => x.id === q.categoriaId);
    return `${nome} ${q.rotulo}: entrou ${brl(entradaNaFamilia(ls, familia(d.cats, q.categoriaId)))} em ${c?.nome ?? 'essa categoria'}.`;
  }

  const r = resumo(ls, pc, ids);
  const pend = ls.reduce((t, l) => t + (l.conta === 'pendente' ? -centavos(l.valor) : 0), 0);
  const credito = d.curto && pc.length ? '\nCompra no crédito entra inteira no dia em que foi feita.' : '';
  const nota = pend ? ` (${brl(pend)} são contas que ainda não foram pagas)` : '';
  if (q.assunto === 'gastos') {
    const grupos = gastosPorGrupo(ls, pc, d.cats, d.pessoasPix);
    if (!r.saidas) return `${nome} não ${q.pessoa === 'casal' ? 'tiveram' : 'teve'} gastos ${q.rotulo}.`;
    return `${nome} ${q.pessoa === 'casal' ? 'gastaram' : 'gastou'} ${brl(r.saidas)} ${q.rotulo}${nota}. Onde mais foi:\n${top(grupos)}${credito}`;
  }
  if (q.assunto === 'entradas') {
    const grupos = ganhosPorCategoria(ls, d.cats);
    if (!r.entradas) return `Não entrou dinheiro para ${nome.toLowerCase() === 'você' ? 'você' : nome} ${q.rotulo}.`;
    return `Entrou ${brl(r.entradas)} ${q.rotulo} (${nome.toLowerCase()}).\n${top(grupos)}`;
  }
  if (q.assunto === 'pagamentos') {
    // o que saiu de verdade das contas: gastos à vista, contas pagas, faturas pagas e Pix para pessoas
    const saidas = ls.filter((l) => l.tipo === 'saida' || l.tipo === 'fatura' || ehPixPessoa(l, ids))
      .map((l) => ({ dia: l.dia, nome: l.tipo === 'fatura' ? `Fatura: ${l.descricao}` : ehPixPessoa(l, ids) ? `Pix para ${d.pessoasPix.get(l.conta_id) ?? 'pessoa'}` : l.descricao, valor: Math.abs(centavos(l.valor)) }))
      .sort((a, b) => b.dia.localeCompare(a.dia));
    if (!saidas.length) return `${nome} não ${q.pessoa === 'casal' ? 'pagaram' : 'pagou'} nada ${q.rotulo}.`;
    const total = saidas.reduce((t, x) => t + x.valor, 0);
    const lista = saidas.slice(0, 8).map((x) => `• ${x.dia.slice(8)}/${x.dia.slice(5, 7)} ${x.nome}: ${brl(x.valor)}`).join('\n');
    return `${nome} ${q.pessoa === 'casal' ? 'pagaram' : 'pagou'} ${brl(total)} ${q.rotulo} (${saidas.length} ${saidas.length === 1 ? 'pagamento' : 'pagamentos'}). Os mais recentes:\n${lista}${saidas.length > 8 ? '\n…veja todos em Relatórios › Detalhado.' : ''}`;
  }
  if (r.entradas === 0) return `${nome} ${q.rotulo}: ${q.pessoa === 'casal' ? 'gastaram' : 'gastou'} ${brl(r.saidas)}${nota}. Nenhuma entrada foi lançada, então ainda não dá para dizer quanto sobra.${credito}`;
  return `${nome} ${q.rotulo}: entrou ${brl(r.entradas)}, ${q.pessoa === 'casal' ? 'gastaram' : 'gastou'} ${brl(r.saidas)}${nota} e ${r.economia >= 0 ? `sobrou ${brl(r.economia)}` : `faltou ${brl(-r.economia)}`}.${credito}`;
}
