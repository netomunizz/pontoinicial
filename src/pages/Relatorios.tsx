import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CampoData } from '../components/CampoData';
import { ArrowLeft, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Share2, TrendingDown, TrendingUp, Zap, FileDown } from 'lucide-react';
import { IconeCardio, IconePeso, IconePrato, IconeTreino } from '../components/Icones';
import { supabase } from '../lib/supabase';
import { buscarContas } from '../lib/buscarContas';
import { comContas } from '../lib/custo';
import { mensagemErro, useSessao } from '../lib/sessao';
import { diasEntre, isoLocal, mesDoDinheiro, somarDias, ultimoDiaMes } from '../lib/datas';
import { brl, centavos } from '../lib/dinheiro';
import { resumo, type Lancamento, type ParcelaMes } from '../lib/financas';
import { CAMPOS_CATEGORIA, type Categoria } from '../lib/categorias';
import { NOMES_MES, useAoMudar } from '../lib/eventos';
import { duracao, entradasPorGrupo, estudosDoPeriodo, ganhosPorCategoria, gastosPorGrupo, saudeDoPeriodo, type CheckinRel, type LinhaGrupo, type PesoRel, type SessaoEstudo } from '../lib/relatorios';
import { Abas } from '../components/ui';
import { Evolucao, Exercicios, MaioresGastos } from '../components/RelatoriosNovos';
import { MENU, SAUDE, type TipoRelatorio } from '../components/MenuRelatorios';
import { Numero } from '../components/Numero';
import { RelatorioDetalhado } from '../components/RelatorioDetalhado';
import { RelatorioMetas } from '../components/RelatorioMetas';

type Modo = 'mes' | 'ano' | 'livre';
type Visao = 'eu' | 'nos';
interface Periodo { de: string; ate: string; rotulo: string; antes: { de: string; ate: string; rotulo: string } }

function periodo(modo: Modo, ref: string): Periodo {
  const a = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7));
  if (modo === 'ano') return { de: `${a}-01-01`, ate: `${a}-12-31`, rotulo: String(a), antes: { de: `${a - 1}-01-01`, ate: `${a - 1}-12-31`, rotulo: String(a - 1) } };
  const mes = `${a}-${String(m).padStart(2, '0')}`;
  const pa = m === 1 ? a - 1 : a, pm = m === 1 ? 12 : m - 1;
  const ant = `${pa}-${String(pm).padStart(2, '0')}`;
  return { de: `${mes}-01`, ate: ultimoDiaMes(mes), rotulo: `${NOMES_MES[m - 1]} de ${a}`, antes: { de: `${ant}-01`, ate: ultimoDiaMes(ant), rotulo: NOMES_MES[pm - 1] } };
}
const mover = (modo: Modo, ref: string, n: number) => {
  const a = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7));
  if (modo === 'ano') return `${a + n}-${ref.slice(5)}`;
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};
const kg = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });

const dataCurta = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** Datas livres: compara com o mesmo número de dias logo antes. */
function periodoLivre(de: string, ate: string): Periodo {
  const n = diasEntre(de, ate).length, fim = somarDias(de, -1);
  return { de, ate, rotulo: `${dataCurta(de)} a ${dataCurta(ate)}`, antes: { de: somarDias(de, -n), ate: fim, rotulo: `${n} ${n === 1 ? 'dia' : 'dias'} antes` } };
}

/** Primeiro escolhe o relatório; depois ele abre com o período e as pessoas. */
export function Relatorios() {
  const [busca] = useSearchParams();
  const tipo = MENU.find((m) => m.id === busca.get('r'));
  if (tipo?.id === 'metas') return <RelatorioMetas />;
  if (tipo) return <Relatorio key={tipo.id} tela={tipo.id} titulo={tipo.titulo} />;
  return (
    <div className="space-y-5">
      <header><h1 className="text-3xl">Relatórios</h1><p className="text-suave mt-1">O que você quer ver?</p></header>
      <ul className="grid sm:grid-cols-2 gap-3">
        {MENU.map(({ id, titulo, dica, I }) => (
          <li key={id}>
            <Link to={`/relatorios?r=${id}`} className="card flex items-center gap-4 h-full hover:border-destaque/50">
              <span className="grid place-items-center size-11 shrink-0 rounded-2xl bg-destaque-suave text-apoio"><I size={22} /></span>
              <span className="flex-1 min-w-0"><span className="block font-bold text-lg leading-tight">{titulo}</span><span className="block text-sm text-suave mt-0.5">{dica}</span></span>
              <ChevronRight size={18} className="text-suave shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Relatorio({ tela, titulo }: { tela: TipoRelatorio; titulo: string }) {
  const { membros, sessao } = useSessao();
  const uid = sessao!.user.id;
  const hoje = isoLocal();
  // exercícios e evolução olham para trás (dias que já passaram); dinheiro abre no mês do dinheiro
  const saudavel = SAUDE.includes(tela);
  const [modo, setModo] = useState<Modo>(saudavel ? 'livre' : 'mes');
  const [ref, setRef] = useState(`${saudavel ? hoje.slice(0, 7) : mesDoDinheiro(hoje)}-01`);
  const [datas, setDatas] = useState(() => ({ de: tela === 'evolucao' ? `${somarDias(hoje, -92).slice(0, 7)}-01` : somarDias(hoje, -29), ate: hoje }));
  const p = useMemo(() => (modo === 'livre' ? periodoLivre(datas.de, datas.ate) : periodo(modo, ref)), [modo, ref, datas]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [lancs, setLancs] = useState<Lancamento[]>([]); // com as contas no mês em que vencem
  const [brutos, setBrutos] = useState<Lancamento[]>([]); // só o que entrou e saiu das contas
  const [parcelas, setParcelas] = useState<(ParcelaMes & { competencia: string })[]>([]);
  const [checkins, setCheckins] = useState<CheckinRel[]>([]);
  const [pesos, setPesos] = useState<PesoRel[]>([]);
  const [estudo, setEstudo] = useState<SessaoEstudo[]>([]);
  const [materias, setMaterias] = useState<{ id: string; nome: string }[]>([]);
  const [pessoasPix, setPessoasPix] = useState<{ conta_id: string; nome: string }[]>([]);
  const [visao, setVisao] = useState<Visao>('nos');
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const de = p.antes.de, ate = p.ate; // período atual + o anterior, para comparar
    const [c, l, i, ck, ps, es, mt, pp, ct] = await Promise.all([
      supabase.from('categories').select(CAMPOS_CATEGORIA),
      supabase.from('transactions').select('id,user_id,responsavel_id,conta_id,tipo,valor,dia,categoria_id,descricao,transferencia_id,estornado_em').gte('dia', de).lte('dia', ate),
      supabase.from('installments').select('valor, numero, competencia, card_purchases(categoria_id, estornado_em, user_id, responsavel_id, descricao, parcelas)').gte('competencia', de).lte('competencia', ate),
      supabase.from('daily_checkins').select('user_id,dia,treino,treino_tipo,treino_kcal,treino_min,feriado,dieta_kcal,cardio,cardio_tipo,cardios,dieta').gte('dia', p.de).lte('dia', p.ate),
      supabase.from('body_metrics').select('user_id,dia,peso_kg').lte('dia', p.ate).order('dia'),
      supabase.from('study_sessions').select('user_id,dia,minutos,materia_id').gte('dia', p.de).lte('dia', p.ate),
      supabase.from('study_subjects').select('id,nome'),
      supabase.from('pessoas').select('conta_id,nome'),
      buscarContas(de, ate),
    ]);
    const e = c.error ?? l.error ?? i.error ?? ck.error ?? ps.error ?? es.error ?? mt.error ?? pp.error ?? ct.error;
    if (e) { setErro(mensagemErro(e)); setEstado('erro'); return; }
    setCats(c.data ?? []); setBrutos((l.data ?? []) as Lancamento[]); setLancs(comContas((l.data ?? []) as Lancamento[], ct.contas, ct.ligadas));
    setParcelas((i.data ?? []) as unknown as (ParcelaMes & { competencia: string })[]);
    setCheckins((ck.data ?? []) as CheckinRel[]); setPesos((ps.data ?? []) as PesoRel[]); setEstudo((es.data ?? []) as SessaoEstudo[]); setMaterias(mt.data ?? []); setPessoasPix(pp.data ?? []);
    setEstado('pronto');
  }, [p]);
  useEffect(() => { setEstado('carregando'); void carregar(); }, [carregar]);
  useAoMudar(carregar);

  const fin = useMemo(() => {
    const no = (d: string, x: { de: string; ate: string }) => d >= x.de && d <= x.ate;
    // "Eu": só o que eu recebi/paguei (responsável); "Nós dois": tudo do casal
    const meuL = (l: Lancamento) => visao === 'nos' || (l.responsavel_id ?? l.user_id) === uid;
    const meuP = (x: ParcelaMes) => visao === 'nos' || (x.card_purchases?.responsavel_id ?? x.card_purchases?.user_id) === uid;
    const ls = lancs.filter((l) => meuL(l) && no(l.dia, p)), lsAntes = lancs.filter((l) => meuL(l) && no(l.dia, p.antes));
    const pc = parcelas.filter((x) => meuP(x) && no(x.competencia, p)), pcAntes = parcelas.filter((x) => meuP(x) && no(x.competencia, p.antes));
    const nomes = new Map(pessoasPix.map((x) => [x.conta_id, x.nome]));
    const ids = new Set(nomes.keys());
    return {
      ls, pc, nomes, r: resumo(ls, pc, ids), pendente: ls.reduce((t, l) => t + (l.conta === 'pendente' ? -centavos(l.valor) : 0), 0),
      grupos: gastosPorGrupo(ls, pc, cats, nomes), antes: new Map(gastosPorGrupo(lsAntes, pcAntes, cats, nomes).map((g) => [g.id, g.total])),
      ganhos: ganhosPorCategoria(ls, cats, visao === 'nos' ? new Map(membros.map((m) => [m.id, m.nome.split(' ')[0]])) : undefined), ganhosAntes: new Map(ganhosPorCategoria(lsAntes, cats).map((g) => [g.id, g.total])),
      entradas: entradasPorGrupo(ls, cats), entradasAntes: new Map(entradasPorGrupo(lsAntes, cats).map((g) => [g.id, g.total])),
    };
  }, [lancs, parcelas, cats, p, visao, uid, pessoasPix, membros]);

  const quem = visao === 'eu' ? membros.filter((m) => m.id === uid) : membros;
  const ids = new Set(quem.map((m) => m.id));
  const saude = saudeDoPeriodo(checkins.filter((c) => ids.has(c.user_id)), visao === 'eu' ? pesos.filter((x) => x.user_id === uid) : [], p.de, p.ate);
  const pesosCasal = visao === 'nos' ? membros.map((m) => ({ nome: m.id === uid ? 'Você' : m.nome.split(' ')[0], s: saudeDoPeriodo([], pesos.filter((x) => x.user_id === m.id), p.de, p.ate) })) : null;
  const est = estudosDoPeriodo(estudo.filter((x) => ids.has(x.user_id)), materias);
  const eu = visao === 'eu';
  const [aviso, setAviso] = useState('');

  const porPessoa = quem.map((m) => {
    const meus = pesos.filter((x) => x.user_id === m.id);
    return { id: m.id, nome: m.id === uid ? 'Você' : m.nome.split(' ')[0], pesou: meus.some((x) => x.dia >= p.de && x.dia <= p.ate), s: saudeDoPeriodo(checkins.filter((c) => c.user_id === m.id), meus, p.de, p.ate) };
  });
  function textoExercicios() {
    return [`*Exercícios · ${p.rotulo}*`, ...porPessoa.flatMap(({ id, nome, s, pesou }) => ['', `*${id === uid ? membros.find((m) => m.id === uid)?.nome.split(' ')[0] ?? 'Eu' : nome}*`,
      `Treinos: ${s.treinos}${s.minutosTreino ? ` (${duracao(s.minutosTreino)})` : ''}`, `Cardio: ${s.cardios}${s.minutosCardio ? ` (${duracao(s.minutosCardio)})` : ''}`,
      ...(s.kcal.total ? [`Calorias gastas: ${s.kcal.total.toLocaleString('pt-BR')} kcal`] : []), ...(pesou && s.diferenca ? [`${s.diferenca < 0 ? 'Perdeu' : 'Ganhou'} ${kg(Math.abs(s.diferenca))} kg`] : [])])].join('\n');
  }

  /** Resumo em texto, pronto para mandar no WhatsApp. */
  function texto() {
    if (tela === 'exercicios') return textoExercicios();
    if (tela === 'gastos') return [`*Onde ${eu ? 'gastei' : 'gastamos'} mais · ${p.rotulo}*`, `Total: ${brl(fin.r.saidas)}`, '', ...fin.grupos.slice(0, 10).map((g, i) => `${i + 1}. ${g.nome}: ${brl(g.total)}`)].join('\n');
    if (tela === 'ganhos') return [`*Quanto ${eu ? 'ganhei' : 'ganhamos'} · ${p.rotulo}*`, `Total: ${brl(fin.r.entradas)}`, '', ...fin.ganhos.map((g) => `• ${g.nome}: ${brl(g.total)}`)].join('\n');
    const l: string[] = [`*Ponto Inicial · ${p.rotulo}* (${eu ? 'eu' : 'nós dois'})`, '',
      `💰 *Dinheiro*`, `Entrou: ${brl(fin.r.entradas)}`, `${eu ? 'Gastei' : 'Gastamos'}: ${brl(fin.r.saidas)}`, ...(fin.r.entradas ? [`${fin.r.economia < 0 ? 'Faltaram' : 'Sobrou'}: ${brl(Math.abs(fin.r.economia))}`] : [])];
    if (fin.grupos.length) l.push('', '*Gastos por categoria*', ...fin.grupos.slice(0, 8).map((g) => `• ${g.nome}: ${brl(g.total)}`));
    if (fin.entradas.length) l.push('', '*Entradas*', ...fin.entradas.slice(0, 5).map((g) => `• ${g.nome}: ${brl(g.total)}`));
    l.push('', '🏋️ *Rotina*', `Treinos: ${saude.treinos}`, `Cardio: ${saude.cardios}${saude.minutosCardio ? ` (${duracao(saude.minutosCardio)})` : ''}`);
    if (saude.acertoDieta !== null) l.push(`Dieta: ${saude.acertoDieta}% de acerto`);
    if (saude.kcal.total) l.push(`Calorias gastas: ${saude.kcal.total.toLocaleString('pt-BR')} kcal`);
    if (saude.comida.dias) l.push(`Calorias que comi: média de ${saude.comida.media.toLocaleString('pt-BR')} kcal/dia`);
    if (eu && saude.pesoFim !== null) l.push(`Peso: ${kg(saude.pesoFim)} kg${saude.diferenca ? ` (${saude.diferenca > 0 ? '+' : '−'}${kg(Math.abs(saude.diferenca))})` : ''}`);
    if (est.total) l.push('', '📚 *Estudos*', `${duracao(est.total)} em ${est.dias} ${est.dias === 1 ? 'dia' : 'dias'}`, ...est.porMateria.slice(0, 5).map((m) => `• ${m.nome}: ${duracao(m.minutos)}`));
    return l.join('\n');
  }
  // compartilhar pelo próprio celular (abre WhatsApp e outros); sem compartilhar, copia o texto
  async function whatsapp() {
    const t = texto();
    try {
      if (navigator.share) { await navigator.share({ text: t }); return; }
      await navigator.clipboard.writeText(t); setAviso('Copiado! Cole na conversa do WhatsApp.');
    } catch (e) { if ((e as Error).name !== 'AbortError') setAviso('Não deu para compartilhar.'); }
    setTimeout(() => setAviso(''), 4000);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/relatorios" className="no-print inline-flex items-center gap-1.5 py-1 text-sm text-suave hover:text-tinta"><ArrowLeft size={15} /> Todos os relatórios</Link>
          <h1 className="text-3xl">{titulo}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tela !== 'detalhado' && <Abas itens={[['eu', 'Eu'], ['nos', 'Nós dois']] as const} atual={visao} mudar={setVisao} />}
          <Abas itens={[['mes', 'Mês'], ['ano', 'Ano'], ['livre', 'Datas']] as const} atual={modo} mudar={setModo} />
          {modo === 'livre' ? (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 text-sm text-suave w-full sm:w-auto no-print">
              <CampoData valor={datas.de} mudar={(v) => v && setDatas({ de: v, ate: v > datas.ate ? v : datas.ate })} rotulo="De" />
              até
              <CampoData valor={datas.ate} mudar={(v) => v && setDatas({ de: v < datas.de ? v : datas.de, ate: v })} rotulo="Até" />
            </div>
          ) : <div className="flex items-center gap-1 rounded-full bg-black/40 border border-white/10 p-1">
            <button className="p-1.5 rounded-full hover:bg-white/10" aria-label="Período anterior" onClick={() => setRef(mover(modo, ref, -1))}><ChevronLeft size={18} /></button>
            <span className="min-w-36 text-center text-sm font-medium first-letter:uppercase">{p.rotulo}</span>
            <button className="p-1.5 rounded-full hover:bg-white/10" aria-label="Próximo período" onClick={() => setRef(mover(modo, ref, 1))}><ChevronRight size={18} /></button>
          </div>}
        </div>
      </header>
      {estado === 'pronto' && (
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button className="btn-claro" onClick={() => window.print()}><FileDown size={16} /> PDF</button>
          {(tela === 'resumo' || tela === 'exercicios' || tela === 'gastos' || tela === 'ganhos') && <button className="btn-claro" onClick={whatsapp}><Share2 size={16} /> WhatsApp</button>}
          {aviso && <span className="text-sm text-emerald-400" role="status">{aviso}</span>}
        </div>
      )}
      <p className="hidden print:block text-sm">Ponto Inicial · {p.rotulo} · {eu ? 'Eu' : 'Nós dois'}</p>

      {estado === 'erro' && <p className="text-sm text-red-400">{erro}</p>}
      {estado === 'carregando' && <p className="text-suave">Carregando…</p>}
      {estado === 'pronto' && tela === 'detalhado' && (
        <RelatorioDetalhado lancs={lancs} brutos={brutos} parcelas={parcelas} cats={cats} membros={membros} uid={uid}
          pessoasPix={new Map(pessoasPix.map((x) => [x.conta_id, x.nome]))} de={p.de} ate={p.ate} />
      )}
      {estado === 'pronto' && tela === 'exercicios' && <Exercicios pessoas={porPessoa} />}
      {estado === 'pronto' && tela === 'evolucao' && <Evolucao de={p.de} ate={p.ate} quem={quem} uid={uid} checkins={checkins} pesos={pesos} lancs={fin.ls} parcelas={fin.pc} pessoasPix={new Set(fin.nomes.keys())} />}
      {estado === 'pronto' && tela === 'gastos' && (
        <div className="grid lg:grid-cols-2 gap-5 items-start">
          <section className="card space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Numero titulo={eu ? 'Gastei no total' : 'Gastamos no total'} valor={brl(fin.r.saidas)} />
              <Numero titulo="Maior área" valor={fin.grupos[0]?.nome ?? '—'} />
            </div>
            <Grupos titulo="Da maior para a menor" vazio="Nenhum gasto neste período." grupos={fin.grupos} antes={fin.antes} rotuloAntes={p.antes.rotulo} total={fin.r.saidas} />
            {fin.pendente > 0 && <p className="text-sm text-suave">Inclui <b className="text-tinta tabular-nums">{brl(fin.pendente)}</b> de contas que ainda não foram pagas.</p>}
            <p className="text-xs text-suave">Toque numa área para ver por dentro. Conta entra no mês em que vence. A fatura do cartão conta no dia 1 do mês dela.</p>
          </section>
          <MaioresGastos lancs={fin.ls} parcelas={fin.pc} cats={cats} pessoasPix={fin.nomes} />
        </div>
      )}
      {estado === 'pronto' && tela === 'ganhos' && (
        <div className="grid lg:grid-cols-2 gap-5 items-start">
          <section className="card space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Numero titulo={eu ? 'Ganhei no total' : 'Ganhamos no total'} valor={brl(fin.r.entradas)} />
              <Numero titulo="De onde veio mais" valor={fin.ganhos[0]?.nome ?? '—'} />
            </div>
            <Grupos titulo="Por categoria" vazio="Nenhuma entrada lançada neste período." grupos={fin.ganhos} antes={fin.ganhosAntes} rotuloAntes={p.antes.rotulo} total={fin.r.entradas} cor="bg-emerald-400" />
            <p className="text-xs text-suave">{!eu && fin.ganhos.length > 0 && 'Toque numa categoria para ver quem recebeu. '}Passar dinheiro de uma conta de vocês para outra não conta como ganho.</p>
          </section>
          <MaioresGastos tipo="entradas" lancs={fin.ls} parcelas={fin.pc} cats={cats} pessoasPix={fin.nomes} />
        </div>
      )}
      {estado === 'pronto' && tela === 'resumo' && (
        <>
          <section className="card space-y-5">
            <h2 className="font-bold text-lg">{eu ? 'Meu dinheiro' : 'Dinheiro do casal'}</h2>
            <div className="grid grid-cols-3 max-[359px]:grid-cols-1 gap-1.5 sm:gap-3">
              <Numero titulo="Entrou" valor={brl(fin.r.entradas)} />
              <Numero titulo={eu ? 'Gastei' : 'Gastamos'} valor={brl(fin.r.saidas)} />
              <Numero titulo={fin.r.entradas > 0 && fin.r.economia < 0 ? 'Faltaram' : 'Sobrou'} valor={fin.r.entradas === 0 ? '—' : brl(Math.abs(fin.r.economia))} tom={fin.r.entradas > 0 && fin.r.economia < 0 ? 'ruim' : 'bom'} />
            </div>
            <div className="grid lg:grid-cols-2 gap-6">
              <Grupos titulo="Gastos por categoria" vazio="Nenhum gasto neste período." grupos={fin.grupos} antes={fin.antes} rotuloAntes={p.antes.rotulo} total={fin.r.saidas} />
              <Grupos titulo="Entradas por categoria" vazio="Nenhuma entrada neste período." grupos={fin.entradas} antes={fin.entradasAntes} rotuloAntes={p.antes.rotulo} total={fin.r.entradas} cor="bg-emerald-400" />
            </div>
            {fin.pendente > 0 && <p className="text-sm text-suave">Inclui <b className="text-tinta tabular-nums">{brl(fin.pendente)}</b> de contas que ainda não foram pagas.</p>}
            <p className="text-xs text-suave">Toque no grupo para detalhar. Conta entra no mês em que vence. Cartão conta no mês da fatura.{eu && ' Só o que você pagou ou recebeu.'}</p>
          </section>

          <Pessoa nome={eu ? 'Minha rotina' : 'Rotina do casal'} s={saude} pesosCasal={pesosCasal} />

          <section className="card space-y-3">
            <h2 className="font-bold text-lg flex items-center gap-2"><BookOpen size={18} className="text-apoio" /> {eu ? 'Meus estudos' : 'Estudos do casal'}</h2>
            {est.total === 0 ? <p className="text-sm text-suave">Nenhum estudo registrado neste período. Use o cronômetro em Estudos.</p> : (
              <>
                <div className="grid grid-cols-3 max-[359px]:grid-cols-1 gap-1.5 sm:gap-3">
                  <Numero titulo="Tempo total" valor={duracao(est.total)} />
                  <Numero titulo="Dias estudando" valor={String(est.dias)} />
                  <Numero titulo="Média por dia" valor={duracao(Math.round(est.total / Math.max(1, est.dias)))} />
                </div>
                <ul className="space-y-2">
                  {est.porMateria.map((m) => (
                    <li key={m.nome} className="text-sm">
                      <div className="flex justify-between gap-3"><span className="truncate">{m.nome}</span><span className="tabular-nums font-semibold">{duracao(m.minutos)}</span></div>
                      <div className="mt-1 h-2 rounded-full bg-white/[0.06] overflow-hidden"><div className="h-full rounded-full bg-apoio" style={{ width: `${Math.max(2, (m.minutos / est.porMateria[0].minutos) * 100)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** Gastos por grupo em barras horizontais (uma cor só: aqui a cor mede tamanho, não identidade). Toque abre as subcategorias. */
function Grupos({ titulo, vazio, grupos, antes, rotuloAntes, total, cor = 'bg-destaque' }: { titulo: string; vazio: string; grupos: LinhaGrupo[]; antes: Map<string | null, number>; rotuloAntes: string; total: number; cor?: string }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const max = grupos[0]?.total ?? 1;
  return (
    <div>
      <p className="rotulo">{titulo}</p>
      {grupos.length === 0 && <p className="text-sm text-suave">{vazio}</p>}
      <ul className="space-y-1">
        {grupos.map((g) => {
          const chave = g.id ?? 'sem';
          const ant = antes.get(g.id) ?? 0;
          const dif = g.total - ant;
          return (
            <li key={chave}>
              <button className="w-full text-left rounded-xl px-2 py-2 hover:bg-white/[0.04]" onClick={() => setAberto(aberto === chave ? null : chave)} aria-expanded={aberto === chave}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="flex items-center gap-1.5 font-medium min-w-0">
                    {g.subs.length > 0 && <ChevronDown size={14} className={`shrink-0 text-suave transition ${aberto === chave ? 'rotate-180' : ''}`} />}
                    <span className="truncate">{g.nome}</span>
                  </span>
                  <span className="tabular-nums font-semibold whitespace-nowrap">{brl(g.total)} <span className="text-xs font-normal text-suave">{total ? Math.round((g.total / total) * 100) : 0}%</span></span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className={`h-full rounded-full ${cor}`} style={{ width: `${Math.max(2, (g.total / max) * 100)}%` }} />
                </div>
                <p className="mt-1 text-xs text-suave">
                  {ant === 0 ? `nada em ${rotuloAntes}` : `${rotuloAntes}: ${brl(ant)} · ${dif === 0 ? 'igual' : dif > 0 ? `${brl(dif)} a mais` : `${brl(-dif)} a menos`}`}
                </p>
              </button>
              {aberto === chave && g.subs.length > 0 && (
                <ul className="ml-7 mr-2 mb-2 divide-y divide-white/6 text-sm">
                  {g.subs.map((s) => (
                    <li key={s.id ?? s.nome} className="flex justify-between gap-3 py-1.5"><span className="text-suave truncate">{s.nome}</span><span className="tabular-nums">{brl(s.total)}</span></li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Pessoa({ nome, s, pesosCasal }: { nome: string; s: ReturnType<typeof saudeDoPeriodo>; pesosCasal: { nome: string; s: ReturnType<typeof saudeDoPeriodo> }[] | null }) {
  const peso = s.diferenca === null ? null : s.diferenca < 0 ? { t: `emagreceu ${kg(-s.diferenca)} kg`, I: TrendingDown, c: 'text-emerald-400' }
    : s.diferenca > 0 ? { t: `engordou ${kg(s.diferenca)} kg`, I: TrendingUp, c: 'text-amber-300' } : { t: 'peso igual', I: IconePeso, c: 'text-suave' };
  return (
    <section className="card space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold text-lg">{nome}</h2>
        <p className="text-xs text-suave">{s.diasCheckin} {s.diasCheckin === 1 ? 'dia' : 'dias'} com check-in{pesosCasal ? ' (somando os dois)' : ''}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Bloco I={IconeTreino} titulo="Treinos" grande={String(s.treinos)} extra={s.minutosTreino ? duracao(s.minutosTreino) : undefined}>
          {s.treinosPorTipo.map(([k, n]) => <Linha key={k} a={k} b={`${n}x`} />)}
          {s.feriados > 0 && <Linha a="Academia fechada" b={`${s.feriados} d`} />}
        </Bloco>
        <Bloco I={IconeCardio} titulo="Cardio" grande={String(s.cardios)} extra={s.minutosCardio ? duracao(s.minutosCardio) : undefined}>
          {s.cardioPorTipo.map((c) => <Linha key={c.tipo} a={c.tipo} b={`${c.vezes}x${c.minutos ? ` · ${duracao(c.minutos)}` : ''}`} />)}
        </Bloco>
        <Bloco I={IconePrato} titulo="Dieta" grande={s.acertoDieta === null ? '—' : `${s.acertoDieta}%`} extra={s.acertoDieta === null ? undefined : 'de acerto'}>
          <Linha a="Seguiu" b={`${s.dieta.seguiu} d`} /><Linha a="Refeição livre" b={`${s.dieta.livre} d`} />
          <Linha a="Parcial" b={`${s.dieta.parcial} d`} /><Linha a="Não seguiu" b={`${s.dieta.nao} d`} />
          {s.comida.dias > 0 && <div className="pt-1 mt-1 border-t border-white/8"><Linha a="Comi (média/dia)" b={`${s.comida.media.toLocaleString('pt-BR')} kcal`} /></div>}
        </Bloco>
        {pesosCasal ? (
          <Bloco I={IconePeso} titulo="Peso" grande="">
            {pesosCasal.map((x) => <Linha key={x.nome} a={x.nome} b={x.s.pesoFim === null ? 'sem registro' : `${kg(x.s.pesoFim)} kg${x.s.diferenca ? ` (${x.s.diferenca > 0 ? '+' : '−'}${kg(Math.abs(x.s.diferenca))})` : ''}`} />)}
          </Bloco>
        ) : (
          <Bloco I={IconePeso} titulo="Peso" grande={s.pesoFim === null ? '—' : `${kg(s.pesoFim)} kg`}>
            {s.pesoInicio !== null && <Linha a="No começo" b={`${kg(s.pesoInicio)} kg`} />}
            {peso && <p className={`flex items-center gap-1 text-sm font-medium ${peso.c}`}><peso.I size={15} /> {peso.t}</p>}
            {s.pesoFim === null && <p className="text-xs text-suave">Registre o peso em Saúde.</p>}
          </Bloco>
        )}
        <div className="col-span-2">
          <Bloco I={Zap} titulo="Calorias gastas" grande={s.kcal.total ? `${s.kcal.total.toLocaleString('pt-BR')} kcal` : '—'}>
            {s.kcal.total > 0 ? <>
              <Linha a="Treino" b={`${s.kcal.treino.toLocaleString('pt-BR')} kcal`} /><Linha a="Cardio" b={`${s.kcal.cardio.toLocaleString('pt-BR')} kcal`} />
              {s.kcal.porPeriodo.length > 1 && <div className="pt-1 mt-1 border-t border-white/8">{s.kcal.porPeriodo.map((x) => <Linha key={x.rotulo} a={x.rotulo} b={`${x.kcal.toLocaleString('pt-BR')} kcal`} />)}</div>}
            </> : <p className="text-xs text-suave">Informe as calorias no check-in (opcional).</p>}
          </Bloco>
        </div>
      </div>
    </section>
  );
}

function Bloco({ I, titulo, grande, extra, children }: { I: React.ComponentType<{ size?: number; className?: string }>; titulo: string; grande: string; extra?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-black/25 border border-white/8 p-3">
      <p className="flex items-center gap-1.5 text-xs text-suave"><I size={14} className="text-apoio" /> {titulo}</p>
      <p className="text-2xl font-bold tabular-nums leading-tight">{grande}{extra && <span className="text-sm font-normal text-suave"> {extra}</span>}</p>
      <div className="mt-1 space-y-0.5">{children}</div>
    </div>
  );
}

const Linha = ({ a, b }: { a: string; b: string }) => (
  <p className="flex justify-between gap-2 text-xs"><span className="text-suave truncate">{a}</span><span className="tabular-nums whitespace-nowrap">{b}</span></p>
);
