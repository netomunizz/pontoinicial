import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, BookOpen, ChevronRight, CircleCheck, CreditCard, Droplet, Lightbulb, Receipt, TriangleAlert } from 'lucide-react';
import { IconeCardio, IconePeso, IconeTreino } from '../components/Icones';
import { useAoMudar } from '../lib/eventos';

const Graficos = lazy(() => import('../components/Graficos').then((m) => ({ default: m.Graficos })));
import { supabase } from '../lib/supabase';
import { itensAPagar, type FaturaCartao } from '../lib/apagar';
import { custoDoPeriodo } from '../lib/custo';
import { buscarLigadas, CAMPOS_CONTA } from '../lib/buscarContas';
import { ParcelasDoCusto } from '../components/CustoMes';
import { mensagemErro, useSessao } from '../lib/sessao';
import { ocorrencia } from '../lib/periodo';
import { comAnos, diaNoMes, diasAte, inicioSemana, isoLocal, juntosDesde, tempoEntre, mesDoDinheiro, somarDias, ultimoDiaMes } from '../lib/datas';
import { contar, percentual } from '../lib/indicadores';
import { caminho } from '../lib/constancia';
import { percepcoes } from '../lib/percepcoes';
import { CAMPOS_CATEGORIA, type Categoria } from '../lib/categorias';
import { Caminho } from '../components/Caminho';
import { Ritual } from '../components/Ritual';
import { NovoValor } from '../components/ValeAte';
import type { Agua, Checkin } from '../lib/tipos';
import { brl, centavos } from '../lib/dinheiro';
import { perguntarJuros } from '../lib/juros';
import { nDeN, resumo, somaSaldos, type ContaPagar, type Lancamento, type ParcelaMes, type Saldo } from '../lib/financas';
import { Abas, Marcar } from '../components/ui';
import { confirmarValorVariavel } from '../components/Escolhas';
import { diasParaAniversario } from '../components/Agenda';
import { emQuantos, jaFalei, naHora, quanto, vezes, type DataCliente } from '../lib/empreender';
import { aEntregar, pagamento, type Venda } from '../lib/vendas';
import { Lembretes, type Lembrete } from '../components/Lembretes';

interface ItemAgenda { id: string; user_id: string; compartilhado: boolean; tipo: 'lembrete' | 'data'; titulo: string; dia: string; repete_anual: boolean; feito_em: string | null; aniversario_de?: string | null; ate?: string | null }
interface Cartao { cartao_id: string; nome: string; user_id: string; compartilhada: boolean; dia_vencimento: number | null }
interface Peso { user_id: string; dia: string; peso_kg: number | string }
interface CheckinAno { user_id: string; dia: string; treino: boolean | null; treino_tipo: string | null; cardio: boolean | null; cardio_tipo: string | null; cardios?: { tipo: string; minutos: number | null }[]; dieta: string | null }
interface Proximo {
  chave: string; tipo: 'conta' | 'fatura'; titulo: string; dia: string; valor?: number;
  userId: string; casal: boolean; feito: boolean; marcar?: () => void; pagar?: (conta: string | null) => void;
}

const ICONES = { conta: Receipt, fatura: CreditCard };

function saudacao() {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export function Painel() {
  const { membros, sessao, eu, casal } = useSessao();
  const uid = sessao!.user.id;
  const [visao, setVisao] = useState<'casal' | string>(uid);
  const [todos, setTodos] = useState(false);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [agua, setAgua] = useState<Agua[]>([]);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando');
  const [erro, setErro] = useState('');
  const [lancs2, setLancs2] = useState<Lancamento[]>([]); // mês passado e este
  const [parcelas2, setParcelas2] = useState<(ParcelaMes & { competencia: string })[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [contas, setContas] = useState<ContaPagar[]>([]);
  const [agenda, setAgenda] = useState<ItemAgenda[]>([]);
  const [emp, setEmp] = useState<{ datas: (DataCliente & { dono_id: string | null; user_id: string })[]; tarefas: { id: string; titulo: string; dia: string | null; feito_em: string | null; dono_id: string | null; user_id: string; cliente_id: string | null }[]; vendas: (Venda & { user_id: string })[]; clientes: { id: string; nome: string }[] }>({ datas: [], tarefas: [], vendas: [], clientes: [] });
  const [faturas, setFaturas] = useState<FaturaCartao[]>([]);
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [pesos, setPesos] = useState<Peso[]>([]);
  const [treinosSemana, setTreinosSemana] = useState<{ user_id: string; dia: string; concluido: boolean }[]>([]);
  const [estudoSemana, setEstudoSemana] = useState<{ user_id: string; minutos: number }[]>([]);
  const [saldos, setSaldos] = useState<Saldo[]>([]);
  const [ligadas, setLigadas] = useState<ReadonlyMap<string, string>>(new Map());
  const [ano, setAno] = useState<CheckinAno[]>([]);
  const [pagando, setPagando] = useState<string | null>(null);

  const hoje = isoLocal();
  const semana = inicioSemana(hoje);
  const desde = somarDias(hoje, -89);
  const esteMes = `${hoje.slice(0, 7)}-01`;
  const mesPassado = `${somarDias(esteMes, -1).slice(0, 7)}-01`;
  const mesFin = mesDoDinheiro(hoje); // o dinheiro do Início: o mês atual (ou janeiro/2027, enquanto ele não chega)
  const lancs = useMemo(() => lancs2.filter((l) => l.dia.startsWith(mesFin)), [lancs2, mesFin]);
  const nomeDe = (id: string) => membros.find((m) => m.id === id)?.nome ?? '—';

  const carregar = useCallback(async () => {
    // as contas esperam o gerar_contas; o resto vai junto
    const contas = supabase.rpc('gerar_contas', { p_ate: somarDias(hoje, 35) }).then(() => supabase.from('bills').select(CAMPOS_CONTA)
      .neq('status', 'cancelada').or(`vencimento.gte.${somarDias(hoje, -60)},status.eq.pendente`).lte('vencimento', [somarDias(hoje, 15), ultimoDiaMes(mesFin)].sort()[1]).order('vencimento'));
    const empreender = Promise.all([
      supabase.from('empreender_datas').select('*'), supabase.from('empreender_tarefas').select('id,titulo,dia,feito_em,dono_id,user_id,cliente_id').not('dia', 'is', null),
      supabase.from('vendas').select('*,venda_itens(produto_id,nome,valor,qtd)').or(`status.neq.entregue,entregue_em.gte.${somarDias(hoje, -7)},recebido_em.is.null`),
      supabase.from('clientes').select('id,nome'),
    ]);
    const [c, a, l, b, p, ag, f, cc, pe, tr, es, sd, an, ct, lg] = await Promise.all([
      supabase.from('daily_checkins').select('*').gte('dia', desde).order('dia'),
      supabase.from('water_logs').select('id, user_id, dia, ml, criado_em').gte('dia', semana),
      supabase.from('transactions').select('id,user_id,responsavel_id,conta_id,tipo,valor,dia,categoria_id,descricao,transferencia_id,estornado_em').gte('dia', mesPassado),
      contas,
      supabase.from('installments').select('valor, competencia, card_purchases(categoria_id, estornado_em, user_id, responsavel_id, descricao)').gte('competencia', mesPassado).lte('competencia', `${mesFin}-01`),
      supabase.from('agenda').select('*').order('dia'),
      supabase.from('faturas').select('cartao_id,competencia,total,pago,restante').lte('competencia', [somarDias(hoje, 45), `${mesFin}-01`].sort()[1]).order('competencia', { ascending: false }).limit(300),
      supabase.from('limites').select('cartao_id,nome,user_id,compartilhada,dia_vencimento'),
      supabase.from('body_metrics').select('user_id,dia,peso_kg').order('dia', { ascending: false }).limit(60),
      supabase.from('workout_sessions').select('user_id,dia,concluido').gte('dia', semana),
      supabase.from('study_sessions').select('user_id,minutos').gte('dia', semana).not('minutos', 'is', null),
      supabase.from('saldos').select('*').order('nome'),
      supabase.from('daily_checkins').select('user_id,dia,treino,treino_tipo,cardio,cardio_tipo,cardios,dieta').gte('dia', `${hoje.slice(0, 4)}-01-01`).lte('dia', hoje),
      supabase.from('categories').select(CAMPOS_CATEGORIA),
      buscarLigadas(),
    ]);
    // Empreender dos dois: datas de clientes, tarefas e pedidos para entregar (se a tabela ainda não existir, só não aparece)
    const [ed, et, ev, ec] = await empreender;
    setEmp({ datas: (ed.data ?? []) as never, tarefas: (et.data ?? []) as never, vendas: (ev.data ?? []) as never, clientes: ec.data ?? [] });
    const e = c.error ?? a.error ?? l.error ?? b.error ?? p.error ?? ag.error ?? f.error ?? cc.error ?? pe.error ?? tr.error ?? es.error ?? sd.error ?? an.error ?? ct.error ?? lg.error;
    if (e) { setErro(mensagemErro(e)); setEstado('erro'); return; }
    setCheckins(c.data ?? []); setAgua(a.data ?? []); setLancs2(l.data ?? []); setContas(b.data ?? []);
    setParcelas2((p.data ?? []) as unknown as (ParcelaMes & { competencia: string })[]); setCats(ct.data ?? []); setAgenda(ag.data ?? []); setFaturas(f.data ?? []); setCartoes(cc.data ?? []);
    setPesos(pe.data ?? []); setTreinosSemana(tr.data ?? []); setEstudoSemana(es.data ?? []);
    setSaldos(sd.data ?? []); setAno(an.data ?? []); setLigadas(lg.ligadas); setEstado('pronto');
  }, [desde, semana, hoje, mesPassado, mesFin]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>) {
    const { error } = await fn();
    if (error) setErro(mensagemErro(error)); else { setErro(''); await carregar(); }
  }

  const pessoas = visao === 'casal' ? membros : membros.filter((m) => m.id === visao);
  const ids = new Set(pessoas.map((p) => p.id));
  // "Nós dois" = tudo; uma pessoa = só o que é dela. Dinheiro é sempre do casal.
  const contasAtivas = saldos.filter((s) => s.ativa);

  const proximos = useMemo<Proximo[]>(() => {
    const out: Proximo[] = [];
    for (const c of contas) {
      if ((c.status === 'paga' && c.vencimento < hoje) || diasAte(hoje, c.vencimento) > 15) continue;
      const chave = `c${c.id}`;
      out.push({ chave, tipo: 'conta', titulo: c.variavel && c.status === 'pendente' ? `${c.descricao} (valor a confirmar)` : [c.descricao, nDeN(c.parcela, c.parcelas)].filter(Boolean).join(' · '), dia: c.vencimento, valor: c.variavel && c.status === 'pendente' ? 0 : centavos(c.valor), userId: c.responsavel_id ?? c.user_id, casal: false,
        feito: c.status === 'paga',
        marcar: () => c.status === 'paga'
          ? confirm(c.pago_sem_conta ? 'Desmarcar como paga?' : 'Desfazer o pagamento? O valor volta para a conta.') && rodar(() => supabase.rpc('desfazer_pagamento', { p_bill: c.id }))
          : setPagando(pagando === chave ? null : chave),
        pagar: (conta) => { setPagando(null); void (async () => {
          const r = await confirmarValorVariavel(c);
          if (!r) return;
          await rodar(async () => r.error ? r : await supabase.rpc('pagar_conta', { p_bill: c.id, p_conta: conta, p_dia: hoje }));
        })(); } });
    }
    for (const f of faturas) {
      const k = cartoes.find((x) => x.cartao_id === f.cartao_id);
      if (!k || !k.dia_vencimento || centavos(f.restante) <= 0) continue;
      const dia = diaNoMes(f.competencia.slice(0, 7), k.dia_vencimento);
      if (diasAte(hoje, dia) > 15) continue;
      const chave = `f${f.cartao_id}${f.competencia}`;
      out.push({ chave, tipo: 'fatura', titulo: `Fatura ${k.nome}`, dia, valor: centavos(f.restante), userId: k.user_id, casal: true,
        feito: false, marcar: () => setPagando(pagando === chave ? null : chave),
        pagar: (conta) => {
          const valor = centavos(f.restante), j = conta ? perguntarJuros(valor, dia, hoje) : 0;
          if (j === null) return;
          setPagando(null);
          void rodar(() => j ? supabase.rpc('pagar_fatura_juros', { p_cartao: f.cartao_id, p_competencia: f.competencia, p_conta: conta, p_pago: (valor + j) / 100, p_dia: hoje })
            : supabase.rpc('pagar_fatura', { p_cartao: f.cartao_id, p_competencia: f.competencia, p_conta: conta, p_dia: hoje }));
        } });
    }
    return out.sort((x, y) => Number(x.feito) - Number(y.feito) || x.dia.localeCompare(y.dia));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contas, faturas, cartoes, hoje, pagando, uid]);

  // lembretes e datas especiais: aparecem a partir de 20 dias antes; o lembrete feito some no dia seguinte
  const lembretes = useMemo<Lembrete[]>(() => {
    const out: Lembrete[] = [];
    const mais30 = somarDias(hoje, -30), agora = () => new Date().toISOString();
    for (const a of agenda) {
      const { inicio: dia, fim } = ocorrencia(a.dia, a.ate, a.repete_anual, hoje), n = diasAte(hoje, dia);
      if (a.feito_em && a.feito_em.slice(0, 10) < mais30) continue;
      if (!a.feito_em && (n > 20 || (diasAte(hoje, fim ?? dia) < 0 && a.tipo === 'data'))) continue;
      out.push({ chave: a.id, tipo: a.tipo, titulo: a.repete_anual ? comAnos(a.titulo, a.dia, dia) : a.titulo, dia, ate: fim ?? undefined, n, feito: !!a.feito_em, dono: a.user_id, casal: a.compartilhado,
        marcar: a.tipo === 'lembrete' ? () => void rodar(async () => await supabase.from('agenda').update({ feito_em: a.feito_em ? null : new Date().toISOString() }).eq('id', a.id)) : undefined,
        apagar: a.user_id === uid ? { pergunta: `Apagar "${a.titulo}"${a.repete_anual ? ' (todos os anos)' : ''}?`, fazer: () => void rodar(async () => await supabase.from('agenda').delete().eq('id', a.id)) } : undefined });
    }
    for (const m of membros) {
      const n = m.nascimento ? diasParaAniversario(m.nascimento, hoje) : 99;
      if (n <= 20 && !agenda.some((a) => a.aniversario_de === m.id)) out.push({ chave: `n${m.id}`, tipo: 'aniversario', titulo: m.id === uid ? 'Seu aniversário' : `Aniversário de ${m.nome.split(' ')[0]}`, dia: somarDias(hoje, n), n, feito: false, dono: m.id, casal: true });
    }
    // Empreender: falar com o cliente, tarefas com dia e pedidos para entregar
    for (const x of emp.datas) {
      const v = vezes(x, hoje).proxima, dono = x.dono_id ?? x.user_id;
      if (!v) continue;
      const falado = jaFalei(x, v);
      if (!falado && !naHora(x, hoje)) continue;
      // já tem pedido desse cliente para o mesmo dia: o lembrete do pedido basta
      const cid = (x as { cliente_id?: string | null }).cliente_id;
      if (cid && emp.vendas.some((p) => p.cliente_id === cid && p.entrega === v.dia && p.status !== 'entregue')) continue;
      const q = quanto(x, v);
      out.push({ chave: `d${x.id}`, tipo: 'empreender', titulo: `Falar com ${x.nome}: ${x.tipo === 'outra' ? x.ocasiao : q ? `faz ${q}` : 'aniversário'} ${emQuantos(hoje, v.dia)}`, dia: v.dia, n: diasAte(hoje, v.dia), feito: falado, dono, casal: false,
        marcar: () => void rodar(async () => await supabase.from('empreender_datas').update({ falado_ate: falado ? null : v.dia }).eq('id', x.id)),
        apagar: { pergunta: `Apagar a data "${x.tipo === 'outra' ? x.ocasiao : 'aniversário'}" de ${x.nome}? Ela sai de vez${x.repete ? ' (todas as próximas vezes)' : ''}. O cliente continua cadastrado.`, fazer: () => void rodar(async () => await supabase.from('empreender_datas').delete().eq('id', x.id)) } });
    }
    for (const t of emp.tarefas) {
      const n = diasAte(hoje, t.dia!);
      if (t.feito_em ? t.feito_em.slice(0, 10) < mais30 : n > 20) continue;
      const cli = emp.clientes.find((c) => c.id === t.cliente_id)?.nome;
      out.push({ chave: `t${t.id}`, tipo: 'empreender', titulo: cli ? `${t.titulo} (${cli})` : t.titulo, dia: t.dia!, n, feito: !!t.feito_em, dono: t.dono_id ?? t.user_id, casal: false,
        marcar: () => void rodar(async () => await supabase.from('empreender_tarefas').update({ feito_em: t.feito_em ? null : agora() }).eq('id', t.id)),
        apagar: { pergunta: `Apagar "${t.titulo}"?`, fazer: () => void rodar(async () => await supabase.from('empreender_tarefas').delete().eq('id', t.id)) } });
    }
    const abertos = aEntregar(emp.vendas, hoje, somarDias(hoje, 20)).map((x) => x.v), entregues = emp.vendas.filter((v) => v.status === 'entregue' && v.recebido_em && v.entrega && (v.entregue_em ?? '') >= somarDias(hoje, -7)); // não recebido aparece só como "Cobrar"
    for (const v of [...abertos, ...entregues]) {
      const cli = emp.clientes.find((c) => c.id === v.cliente_id)?.nome, feito = v.status === 'entregue';
      const oque = (v.venda_itens ?? []).map((i) => i.nome).join(', ');
      out.push({ chave: `v${v.id}`, tipo: 'pedido', titulo: `${v.entrega_tipo === 'delivery' ? 'Entregar' : v.entrega_tipo === 'retirada' ? 'Retirada' : 'Pedido'}: ${[cli, oque].filter(Boolean).join(' – ') || 'pedido'}`, dia: v.entrega!, n: diasAte(hoje, v.entrega!), feito, dono: v.dono_id, casal: false,
        marcar: () => void rodar(async () => await supabase.from('vendas').update(feito ? { status: 'pronto', entregue_em: null } : { status: 'entregue', entregue_em: hoje }).eq('id', v.id)) });
    }
    // entregue e ainda não pago: cobrar até tocar em Receber (no Empreender)
    for (const v of emp.vendas.filter((x) => x.status === 'entregue' && !x.recebido_em)) {
      const cli = emp.clientes.find((c) => c.id === v.cliente_id)?.nome, dia = v.entregue_em ?? v.entrega ?? v.dia;
      out.push({ chave: `c${v.id}`, tipo: 'cobrar', titulo: `Cobrar ${cli ?? 'pedido'}: ${brl(pagamento(v).clientePaga)}`, dia, n: diasAte(hoje, dia), feito: false, dono: v.dono_id, casal: false, ir: '/empreender' });
    }
    return out.sort((x, y) => x.dia.localeCompare(y.dia));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenda, membros, hoje, uid, emp]);

  const r = useMemo(() => {
    const cs = checkins.filter((c) => ids.has(c.user_id));
    const sem = cs.filter((c) => c.dia >= semana);
    const aguaHoje = agua.filter((x) => ids.has(x.user_id) && x.dia === hoje).reduce((s, x) => s + x.ml, 0);
    const metaAgua = pessoas.reduce((s, p) => s + p.meta_agua_ml, 0);
    const metaTreinos = pessoas.reduce((s, p) => s + (p.meta_treinos_semana ?? 4), 0);
    const metaEstudoMin = pessoas.reduce((s, p) => s + (p.meta_estudo_semana_min ?? 300), 0);
    const treinos = treinosSemana.filter((t) => ids.has(t.user_id) && t.concluido).length + contar(sem.filter((c) => !treinosSemana.some((t) => t.user_id === c.user_id && t.dia === c.dia && t.concluido)), (c) => c.treino === true);
    const estudoMin = estudoSemana.filter((s) => ids.has(s.user_id)).reduce((t, s) => t + s.minutos, 0) + sem.reduce((t, c) => t + (c.estudo_min ?? 0), 0);
    const porPessoa = pessoas.map((p) => {
      const ultimo = pesos.find((x) => x.user_id === p.id);
      return { p, peso: ultimo ? Number(ultimo.peso_kg) : null, pesoDia: ultimo?.dia ?? null };
    });
    return { treinos, estudoMin, aguaHoje, metaAgua, metaTreinos, metaEstudoMin, porPessoa };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkins, agua, visao, membros, hoje, semana, pesos, treinosSemana, estudoSemana]);

  // contas de pessoas não estão em saldos: perna de Pix que caiu fora das nossas contas = Pix para pessoa
  const idsPessoas = new Set(lancs2.filter((l) => l.tipo === 'transferencia' && !saldos.some((x) => x.conta_id === l.conta_id)).map((l) => l.conta_id));
  const { entradas } = resumo(lancs, [], idsPessoas);
  const custo = custoDoPeriodo(itensAPagar(contas, faturas, cartoes), lancs2, ligadas, idsPessoas, `${mesFin}-01`, ultimoDiaMes(mesFin), hoje);
  const sobra = entradas - custo.total;
  const nomeMesFin = new Date(`${mesFin}-15T12:00`).toLocaleDateString('pt-BR', { month: 'long' });
  const fmt = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
  const meu = r.porPessoa.find((x) => x.p.id === uid) ?? { pesoDia: null };
  const freq = eu?.frequencia_peso_dias ?? 7;
  const pesoAtrasado = eu?.configurado && (!meu.pesoDia || diasAte(meu.pesoDia, hoje) >= freq);
  const aPagar = proximos.filter((x) => (x.tipo === 'conta' || x.tipo === 'fatura') && !x.feito).reduce((t, x) => t + (x.valor ?? 0), 0);

  // o que é só meu, para o ritual e as percepções
  const par = membros.find((m) => m.id !== uid);
  const juntos = casal.juntos ?? casal.casados ?? juntosDesde(agenda, hoje);
  const casados = casal.casados && casal.casados <= hoje ? casal.casados : null;
  const nomeCurto = (n: string) => n.split(' ')[0];
  const meuDia = checkins.find((c) => c.user_id === uid && c.dia === hoje) ?? null;
  const minhaAgua = agua.filter((x) => x.user_id === uid && x.dia === hoje).reduce((t, x) => t + x.ml, 0);
  const meusTreinos = new Set([...checkins.filter((c) => c.user_id === uid && c.dia >= semana && c.treino).map((c) => c.dia), ...treinosSemana.filter((t) => t.user_id === uid && t.concluido).map((t) => t.dia)]).size;
  const avisos = percepcoes({
    hoje, lancs: lancs2, parcelas: parcelas2, cats, idsPessoas, checkins, uid, treinosSemana: meusTreinos, metaTreinos: eu?.meta_treinos_semana ?? 4,
    nasContas: somaSaldos(contasAtivas), aPagar, pesos, pesoMeta: eu?.peso_meta ? Number(eu.peso_meta) : null,
  });
  const TOM = { atencao: [TriangleAlert, 'text-amber-300'], bom: [CircleCheck, 'text-emerald-400'], info: [Lightbulb, 'text-apoio'] } as const;

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-3xl md:text-4xl leading-tight">{saudacao()}, {nomeCurto(eu?.nome ?? '')}.</h1>
        <p className="text-suave first-letter:uppercase mt-0.5">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        {juntos && <p className="mt-1 flex items-start gap-1.5 text-sm text-suave"><Heart size={15} className="mt-0.5 shrink-0 text-par" /> <span>{juntos === hoje ? 'O primeiro dia de vocês' : <>Juntos há <b className="text-tinta font-semibold">{tempoEntre(juntos, hoje)}</b></>}{casados && <> · {casados === hoje ? 'casaram hoje' : <>casados há <b className="text-tinta font-semibold">{tempoEntre(casados, hoje)}</b></>}</>}</span></p>}
      </header>

      {estado === 'carregando' && <Esqueleto />}
      {erro && <div role="alert" className="card text-red-400">{erro}</div>}
      {estado === 'pronto' && (
        <div className="grid lg:grid-cols-2 gap-4 items-start">
          <div className="space-y-4 min-w-0">
            <Lembretes itens={lembretes} hoje={hoje} uid={uid} nomeDe={nomeDe} recarregar={carregar} />

            <Link to="/financeiro" className="card block transition-colors hover:border-white/20">
              <div className="flex items-baseline justify-between gap-2"><h2 className="font-bold text-lg">Dinheiro de {nomeMesFin}</h2><ChevronRight size={18} className="text-suave self-center" /></div>
              <p className="mt-2 text-sm text-suave first-letter:uppercase">{nomeMesFin} vai custar</p>
              <p className="font-titulo text-3xl font-extrabold tabular-nums">{brl(custo.total)}</p>
              <ParcelasDoCusto c={custo} />
              <div className="mt-3 pt-3 border-t border-white/8 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm tabular-nums">
                <span><span className="text-suave">Entrou</span> <b className={entradas ? 'text-emerald-400' : 'font-medium text-suave'}>{entradas ? brl(entradas) : 'nada lançado'}</b></span>
                {entradas > 0 && <span><span className="text-suave">{sobra < 0 ? 'Faltam' : 'Sobra'}</span> <b className={sobra < 0 ? 'text-red-400' : 'text-emerald-400'}>{brl(Math.abs(sobra))}</b></span>}
                <span><span className="text-suave">Nas contas</span> <b>{brl(somaSaldos(contasAtivas))}</b></span>
              </div>
            </Link>

            <Caminho checkins={checkins} pessoas={membros} uid={uid} hoje={hoje} />

          </div>

          <div className="space-y-4 min-w-0">
            <Ritual uid={uid} hoje={hoje} checkin={meuDia} historico={checkins.filter((c) => c.user_id === uid)} agua={minhaAgua} metaAgua={eu?.meta_agua_ml ?? 2000}
              dias={caminho(new Set(checkins.filter((c) => c.user_id === uid).map((c) => c.dia)), hoje).dias}
              parAcendeu={par && checkins.some((c) => c.user_id === par.id && c.dia === hoje) ? nomeCurto(par.nome) : null} recarregar={carregar} />

            <NovoValor cats={cats} />

            {/* próximos dias: contas e faturas (para pagar com um toque) */}
            <section className="card space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-lg">Contas dos próximos dias</h2>
              </div>
              {proximos.length === 0 ? <p className="text-sm text-suave py-2">Nada para pagar nos próximos 15 dias.</p> : (
                <ul className="divide-y divide-white/8">
                  {(todos ? proximos : proximos.slice(0, 4)).map((x) => {
                    const Icone = ICONES[x.tipo];
                    const n = diasAte(hoje, x.dia);
                    const quando = n < 0 ? `atrasada ${-n}d` : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`;
                    return (
                      <li key={x.chave} className={`py-2.5 ${x.feito ? 'opacity-50' : ''}`}>
                        <div className="flex items-center gap-3">
                          {x.marcar ? <Marcar feito={x.feito} onClick={x.marcar} rotulo={x.feito ? 'Desmarcar' : 'Marcar como paga'} />
                            : <span className="grid place-items-center size-7 shrink-0 rounded-full bg-pink-400/15 text-pink-300"><Icone size={14} /></span>}
                          <div className="flex-1 min-w-0">
                            <p className={`break-words leading-snug ${x.feito ? 'line-through' : ''}`}>{x.titulo}</p>
                            <p className="text-xs text-suave flex flex-wrap items-center gap-1.5">
                              <Icone size={11} /> <span className={!x.feito && n < 0 ? 'text-red-400' : n <= 1 && !x.feito ? 'text-amber-300' : ''}>{quando} · {x.dia.split('-').reverse().slice(0, 2).join('/')}</span>
                            </p>
                          </div>
                          {!!x.valor && <span className="tabular-nums font-semibold">{brl(x.valor)}</span>}
                        </div>
                        {pagando === x.chave && x.pagar && <PagarCom contas={contasAtivas} valor={x.valor ?? 0} pagar={x.pagar} cancelar={() => setPagando(null)} />}
                      </li>
                    );
                  })}
                </ul>
              )}
              {proximos.length > 4 && <button className="text-sm text-suave hover:text-destaque" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver todos (${proximos.length})`}</button>}
            </section>
            {(avisos.length > 0 || pesoAtrasado) && (
              <section className="card py-4">
                <h2 className="font-bold text-lg mb-1">Percebi aqui</h2>
                <ul className="divide-y divide-white/8">
                  {avisos.map((x) => { const [Icone, cor] = TOM[x.tom]; return <Aviso key={x.chave} para={x.para} icone={<Icone size={18} className={cor} />}>{x.texto}</Aviso>; })}
                  {pesoAtrasado && <Aviso para="/saude?aba=peso" icone={<IconePeso size={18} className="text-apoio" />}>{meu.pesoDia ? `Faz ${diasAte(meu.pesoDia, hoje)} dias que você não se pesa.` : 'Registre seu primeiro peso para ver a evolução.'}</Aviso>}
                </ul>
              </section>
            )}

            <section className="card">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="font-bold text-lg">Metas da semana</h2>
                <Abas itens={[[uid, 'Eu'], ['casal', 'Nós dois']]} atual={visao} mudar={setVisao} />
              </div>
              <ul className="divide-y divide-white/8">
                <Meta Icone={IconeTreino} titulo="Treinos" valor={`${r.treinos} de ${r.metaTreinos}`} sub={falta(r.metaTreinos - r.treinos, (n) => (n === 1 ? 'falta 1' : `faltam ${n}`), r.metaTreinos)} pct={percentual(r.treinos, r.metaTreinos)} para="/saude" />
                <Meta Icone={BookOpen} titulo="Estudo" valor={horas(r.estudoMin)} sub={falta(r.metaEstudoMin - r.estudoMin, (n) => `faltam ${horas(n)}`, r.metaEstudoMin)} pct={percentual(r.estudoMin, r.metaEstudoMin)} para="/estudos" />
                <Meta Icone={Droplet} titulo="Água hoje" valor={`${fmt(r.aguaHoje / 1000, 2)} L`} sub={falta(r.metaAgua - r.aguaHoje, (n) => `faltam ${fmt(n / 1000, 2)} L`, r.metaAgua)} pct={percentual(r.aguaHoje, r.metaAgua)} para="/hoje" />
                {r.porPessoa.map(({ p, peso }) => (
                  <Meta key={p.id} Icone={IconePeso} titulo={pessoas.length > 1 ? `Peso, ${p.id === uid ? 'você' : nomeCurto(p.nome)}` : 'Peso'} valor={peso === null ? '—' : `${fmt(peso)} kg`}
                    sub={peso !== null && p.peso_meta ? (Math.abs(peso - Number(p.peso_meta)) < 0.05 ? 'na meta!' : `${fmt(Math.abs(peso - Number(p.peso_meta)))} kg até a meta`) : 'sem meta'} para="/saude?aba=peso" />
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
      {estado === 'pronto' && (
        <details className="group">
          <summary className="btn-claro w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden">Ver o ano e os gráficos <ChevronRight size={16} className="transition group-open:rotate-90" /></summary>
          <div className="mt-4 space-y-4">
            <AnoEmNumeros checkins={ano.filter((c) => ids.has(c.user_id))} pessoas={pessoas} ano={hoje.slice(0, 4)} />
            <Suspense fallback={<div className="card text-suave">Carregando gráficos…</div>}>
              <Graficos pessoas={pessoas} />
            </Suspense>
          </div>
        </details>
      )}
    </div>
  );
}

/** Enquanto carrega: o desenho da tela, sem texto pulando. */
function Esqueleto() {
  return (
    <div className="grid lg:grid-cols-2 gap-4 animate-pulse" role="status" aria-label="Carregando">
      <div className="card h-64" /><div className="card h-80" /><div className="card h-40" />
    </div>
  );
}

function Aviso({ para, icone, children }: { para: string; icone: React.ReactNode; children: React.ReactNode }) {
  return <li><Link to={para} className="flex items-start gap-3 py-3 text-[15px] leading-snug hover:text-destaque-forte transition-colors"><span className="mt-0.5 shrink-0">{icone}</span><span className="flex-1 text-pretty">{children}</span><ChevronRight size={16} className="text-suave shrink-0 mt-0.5" /></Link></li>;
}

const horas = (min: number) => min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(Math.round(min % 60)).padStart(2, '0') : ''}` : `${Math.round(min)} min`;
/** "faltam X" ou "meta batida!" */
const falta = (resta: number, texto: (n: number) => string, meta = 1) => meta <= 0 ? 'sem meta (Perfil)' : resta > 0 ? texto(resta) : 'meta batida!';

/** Escolher de qual conta sai o pagamento (padrão: a primeira). "Por fora" não mexe em saldo. */
function PagarCom({ contas, valor, pagar, cancelar }: { contas: Saldo[]; valor: number; pagar: (conta: string | null) => void; cancelar: () => void }) {
  const [conta, setConta] = useState(contas[0]?.conta_id ?? '');
  return (
    <div className="mt-2 ml-10 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/25 p-2.5 text-sm">
      <span className="text-suave">Pagar {brl(valor)} com</span>
      <select className="campo w-auto py-1.5 text-sm" value={conta} onChange={(e) => setConta(e.target.value)} aria-label="Conta do pagamento">
        {contas.map((s) => <option key={s.conta_id} value={s.conta_id}>{s.nome}</option>)}
        <option value="">já paguei por fora (não mexe no saldo)</option>
      </select>
      <button className="btn-primario px-4 py-1.5" onClick={() => pagar(conta || null)}>Pagar</button>
      <button className="text-suave hover:text-tinta px-2" onClick={cancelar}>Cancelar</button>
    </div>
  );
}

/** O ano em números: treinos, cardio e alimentação, para os relatórios (eu / casal). */
function AnoEmNumeros({ checkins, pessoas, ano }: { checkins: CheckinAno[]; pessoas: { id: string; nome: string }[]; ano: string }) {
  const contarPor = (fil: (c: CheckinAno) => boolean, chave: (c: CheckinAno) => string | null) => {
    const m = new Map<string, number>();
    for (const c of checkins) if (fil(c)) { const k = chave(c) ?? 'Sem tipo'; m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const treinos = contarPor((c) => c.treino === true, (c) => c.treino_tipo);
  // cada cardio do dia conta (corrida + bicicleta = 2), com os minutos somados
  const mc = new Map<string, number>(); let minCardio = 0;
  for (const c of checkins) {
    if (c.cardio !== true) continue;
    const l = c.cardios?.length ? c.cardios : [{ tipo: c.cardio_tipo ?? 'Sem tipo', minutos: null }];
    for (const x of l) { mc.set(x.tipo, (mc.get(x.tipo) ?? 0) + 1); minCardio += x.minutos ?? 0; }
  }
  const cardios = [...mc.entries()].sort((a, b) => b[1] - a[1]);
  const total = (l: [string, number][]) => l.reduce((s, [, n]) => s + n, 0);
  const dieta = { seguiu: 0, parcial: 0, livre: 0, nao: 0 } as Record<string, number>;
  for (const c of checkins) if (c.dieta) dieta[c.dieta] = (dieta[c.dieta] ?? 0) + 1;
  const quem = pessoas.length === 1 ? pessoas[0].nome : 'nós dois';
  return (
    <section className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h2 className="font-bold text-lg">{ano} em números</h2>
        <p className="text-xs text-suave">Pelos check-ins de {quem}</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {([['Treinos', treinos, IconeTreino], ['Cardio', cardios, IconeCardio]] as const).map(([titulo, lista, Icone]) => (
          <div key={titulo}>
            <p className="flex items-center gap-2 text-sm text-suave"><Icone size={15} className="text-apoio" /> {titulo}</p>
            <p className="text-3xl font-bold tabular-nums">{total(lista)}{titulo === 'Cardio' && minCardio > 0 && <span className="text-sm font-normal text-suave"> · {minCardio >= 120 ? `${Math.floor(minCardio / 60)}h${String(minCardio % 60).padStart(2, '0')}` : `${minCardio} min`}</span>}</p>
            <ul className="mt-1 space-y-0.5 text-sm">
              {lista.map(([k, n]) => <li key={k} className="flex justify-between gap-2"><span className="text-suave">{k}</span><span className="tabular-nums">{n}</span></li>)}
            </ul>
          </div>
        ))}
        <div className="col-span-2 sm:col-span-1">
          <p className="flex items-center gap-2 text-sm text-suave"><Receipt size={15} className="text-apoio" /> Alimentação (dias)</p>
          <ul className="mt-1 space-y-0.5 text-sm">
            {([['seguiu', 'Seguiu a dieta'], ['parcial', 'Parcial'], ['livre', 'Refeição livre'], ['nao', 'Não seguiu']] as const).map(([k, r]) => (
              <li key={k} className="flex justify-between gap-2"><span className="text-suave">{r}</span><span className="tabular-nums">{dieta[k]}</span></li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Meta({ Icone, titulo, valor, sub, para, pct }: { Icone: React.ComponentType<{ size?: number; className?: string }>; titulo: string; valor: string; sub: string; para: string; pct?: number }) {
  return (
    <li><Link to={para} className="flex items-center gap-3 py-3 hover:text-destaque-forte transition-colors">
      <Icone size={20} className="text-apoio shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="flex justify-between gap-2"><span>{titulo}</span><b className="tabular-nums">{valor}</b></span>
        {pct !== undefined && <span className="block mt-1.5 h-1.5 rounded-full bg-vazio overflow-hidden"><span className={`block h-full rounded-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-destaque-forte'}`} style={{ width: `${pct}%` }} /></span>}
        <span className={`block text-xs mt-1 ${sub.startsWith('meta batida') || sub === 'na meta!' ? 'text-emerald-400' : 'text-suave'}`}>{sub}</span>
      </span>
    </Link></li>
  );
}
