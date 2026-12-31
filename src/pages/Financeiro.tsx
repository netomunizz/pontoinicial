import { CampoData } from '../components/CampoData';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronLeft, ChevronRight, CreditCard, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { IconeIA } from '../components/Icones';
import { abrirAssistente, mesAno, NOMES_MES, useAoMudar } from '../lib/eventos';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { isoLocal, mesDoDinheiro, somarDias, ultimoDiaMes } from '../lib/datas';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { ehPixPessoa, resumo, situacao, somaSaldos, type ContaPagar, type Lancamento, type ParcelaMes, type Pessoa, type Saldo } from '../lib/financas';
import { Cartoes, type Limite } from '../components/Cartoes';
import { Abas, dataCurta } from '../components/ui';
import { CustoMes } from '../components/CustoMes';
import { EscolheFornecedor, Responsavel, SeletorCategoria } from '../components/Escolhas';
import { CAMPOS_CATEGORIA, nomeCompleto, nomeGrupo, type Categoria, trocarDescricao, trocarValor } from '../lib/categorias';
import { buscarLigadas, CAMPOS_CONTA } from '../lib/buscarContas';
import { comContas, custoDoPeriodo } from '../lib/custo';
import { ContasPagar } from '../components/ContasPagar';
import { doPeriodo, itensAPagar, somaPendente, type FaturaCartao, type ItemPagar } from '../lib/apagar';
import { EditarCompra, EditarLancamento, EditarTransferencia } from '../components/Editar';

export type { Categoria };
type Aba = 'resumo' | 'lancar' | 'contas' | 'extrato' | 'carteiras';
export type Enviar = (fn: () => PromiseLike<{ error: unknown }>, ok: string) => Promise<boolean>;

export function Financeiro() {
  const { membros, sessao } = useSessao();
  const uid = sessao!.user.id;
  const hoje = isoLocal();
  const [params] = useSearchParams();
  const pedida = params.get('aba') as Aba | null;
  const [aba, setAba] = useState<Aba>(pedida ?? 'contas');
  useEffect(() => { if (pedida) setAba(pedida); }, [pedida]);
  const [per, setPer] = useState<Periodo>(() => periodoMes(mesDoDinheiro(hoje)));
  const [saldos, setSaldos] = useState<Saldo[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [lancs, setLancs] = useState<Lancamento[]>([]);
  const [contas, setContas] = useState<ContaPagar[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [cartoes, setCartoes] = useState<Limite[]>([]);
  const [parcelas, setParcelas] = useState<ParcelaExt[]>([]);
  const [faturas, setFaturas] = useState<FaturaCartao[]>([]);
  const [ligadas, setLigadas] = useState<ReadonlyMap<string, string>>(new Map());
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando');
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null);

  const { de, ate } = per;
  const umMes = per.preset === 'mes';

  const carregar = useCallback(async () => {
    const contasAte = [ate, somarDias(hoje, 35)].sort()[1];
    await supabase.rpc('gerar_contas', { p_ate: [contasAte, somarDias(hoje, 730)].sort()[0] });
    const [s, l, c, k, p, cc, pe, ft, lg] = await Promise.all([
      supabase.from('saldos').select('*').order('nome'),
      supabase.from('transactions').select('id,user_id,responsavel_id,conta_id,tipo,valor,dia,categoria_id,descricao,transferencia_id,estornado_em,divisao_id')
        .gte('dia', de).lte('dia', ate).order('dia', { ascending: false }).order('criado_em', { ascending: false }),
      supabase.from('bills').select(CAMPOS_CONTA)
        // o que está atrasado aparece sempre, por mais antigo que seja
        .neq('status', 'cancelada').or(`vencimento.gte.${[de, somarDias(hoje, -120)].sort()[0]},status.eq.pendente`).lte('vencimento', contasAte).order('vencimento'),
      supabase.from('categories').select(CAMPOS_CATEGORIA).order('nome'),
      supabase.from('installments').select('id, numero, valor, competencia, cartao_id, card_purchases(id, categoria_id, estornado_em, user_id, responsavel_id, descricao, parcelas, valor_total, dia_compra, divisao_id)')
        .gte('competencia', `${de.slice(0, 7)}-01`).lte('competencia', `${ate.slice(0, 7)}-01`).order('competencia', { ascending: false }),
      supabase.from('limites').select('*').order('nome'),
      supabase.from('pessoas').select('*').order('nome'),
      supabase.from('faturas').select('cartao_id,competencia,total,pago,restante').gte('competencia', `${[de, somarDias(hoje, -120), '2024-01-01'].sort()[0].slice(0, 7)}-01`).lte('competencia', contasAte).order('competencia', { ascending: false }).limit(500),
      buscarLigadas(),
    ]);
    const err = s.error ?? l.error ?? c.error ?? k.error ?? p.error ?? cc.error ?? pe.error ?? ft.error ?? lg.error;
    if (err) { setMsg({ tipo: 'erro', texto: mensagemErro(err) }); setEstado('erro'); return; }
    setSaldos(s.data ?? []); setLancs(l.data ?? []); setContas(c.data ?? []); setCats(k.data ?? []);
    setParcelas((p.data ?? []) as unknown as ParcelaExt[]); setCartoes(cc.data ?? []); setPessoas(pe.data ?? []); setFaturas(ft.data ?? []); setLigadas(lg.ligadas); setEstado('pronto');
  }, [de, ate, hoje]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  const acao: Enviar = async (fn, ok) => {
    setMsg(null);
    const { error } = await fn();
    if (error) { setMsg({ tipo: 'erro', texto: mensagemErro(error) }); return false; }
    setMsg({ tipo: 'ok', texto: ok }); await carregar(); return true;
  };

  const nomeDe = (id: string) => membros.find((m) => m.id === id)?.nome ?? '—';
  const contaNome = (id: string) => saldos.find((s) => s.conta_id === id)?.nome ?? pessoas.find((x) => x.conta_id === id)?.nome ?? '—';
  const idsPessoas = useMemo(() => new Set(pessoas.map((x) => x.conta_id)), [pessoas]);
  const catNome = (id: string | null) => nomeCompleto(cats, id);
  const grupoNome = (id: string | null) => nomeGrupo(cats, id);
  const cartaoNome = (id: string) => cartoes.find((c) => c.cartao_id === id)?.nome ?? 'Cartão';
  // tudo é do casal: qualquer conta ou cartão ativo pode ser usado pelos dois
  const aPagar = useMemo(() => itensAPagar(contas, faturas, cartoes), [contas, faturas, cartoes]);
  const usaveis = saldos.filter((s) => s.ativa);
  const cartoesUsaveis = cartoes.filter((c) => c.ativo);

  const abas = [['contas', 'Contas a pagar'], ['lancar', 'Lançar e cartões'], ['resumo', 'Resumo'],
    ['extrato', 'Extrato'], ['carteiras', 'Contas e pessoas']] as const;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Finanças</h1>
        </div>
        <SeletorPeriodo per={per} mudar={setPer} hoje={hoje} />
      </header>
      <Abas itens={abas} atual={aba} mudar={(k) => { setAba(k); setMsg(null); }} />
      {msg && <p role="status" className={`text-sm ${msg.tipo === 'erro' ? 'text-red-400' : 'text-emerald-400'}`}>{msg.texto}</p>}
      {estado === 'carregando' && <div className="card text-suave">Carregando…</div>}

      {estado === 'pronto' && aba === 'resumo' && (
        <Resumo saldos={saldos} lancs={lancs} parcelas={parcelas} contas={contas} ligadas={ligadas} aPagar={aPagar} idsPessoas={idsPessoas} membros={membros} hoje={hoje} de={de} ate={ate} catNome={grupoNome} nomeDe={nomeDe} irPara={setAba} noPeriodo={umMes ? 'no mês' : 'no período'} titulo={umMes ? nomeMes(de) : 'O período'} />
      )}
      {estado === 'pronto' && aba === 'lancar' && (
        <div className="space-y-6">
          <Lancar usaveis={usaveis} pessoas={pessoas.filter((x) => x.ativa)} cartoes={cartoesUsaveis} cats={cats} hoje={hoje} uid={uid}
            membros={membros} enviar={acao} irPara={setAba} />
          <div className="space-y-3">
            <h2 id="cartoes" className="text-xl font-semibold flex items-center gap-2"><CreditCard size={18} className="text-apoio" /> Cartões de crédito</h2>
            <Cartoes uid={uid} usaveis={usaveis} cats={cats} membros={membros} hoje={hoje} nomeDe={nomeDe} enviar={acao} />
          </div>
        </div>
      )}
      {estado === 'pronto' && aba === 'extrato' && (
        <Extrato cartoes={cartoes} aPagar={doPeriodo(aPagar, de, ate, hoje).filter((c) => c.status === 'pendente')} hoje={hoje} irPagar={() => setAba('contas')} ligadas={ligadas} saldos={saldos} lancs={lancs} parcelas={parcelas} idsPessoas={idsPessoas} cats={cats} membros={membros} contaNome={contaNome} cartaoNome={cartaoNome} catNome={catNome} nomeDe={nomeDe} enviar={acao} />
      )}
      {estado === 'pronto' && aba === 'contas' && (
        <ContasPagar itens={aPagar} parcelas={parcelas} usaveis={usaveis} cats={cats} hoje={hoje} de={de} ate={ate} noPeriodo={umMes ? `em ${nomeMes(de).toLowerCase()}` : 'no período'} membros={membros} nomeDe={nomeDe} enviar={acao} verCartoes={() => setAba('lancar')} />
      )}
      {estado === 'pronto' && aba === 'carteiras' && <Carteiras saldos={saldos} pessoas={pessoas} enviar={acao} />}
    </div>
  );
}

const nomeMes = (d: string) => { const n = new Date(`${d.slice(0, 7)}-15T12:00`).toLocaleDateString('pt-BR', { month: 'long' }); return n[0].toUpperCase() + n.slice(1); };

function Resumo({ saldos, lancs: brutos, parcelas, contas, ligadas, aPagar: itens, idsPessoas, membros, hoje, de, ate, catNome, nomeDe, irPara, noPeriodo, titulo }: {
  saldos: Saldo[]; lancs: Lancamento[]; parcelas: ParcelaMes[]; contas: ContaPagar[]; ligadas: ReadonlyMap<string, string>; aPagar: ItemPagar[]; idsPessoas: ReadonlySet<string>;
  membros: { id: string; nome: string }[]; hoje: string; de: string; ate: string;
  catNome: (id: string | null) => string; nomeDe: (id: string) => string; irPara: (a: Aba) => void; noPeriodo: string; titulo: string;
}) {
  const lancs = useMemo(() => comContas(brutos, contas.filter((c) => c.vencimento >= de && c.vencimento <= ate), ligadas), [brutos, contas, ligadas, de, ate]);
  const c = custoDoPeriodo(itens, brutos, ligadas, idsPessoas, de, ate, hoje);
  const { entradas, pix } = resumo(brutos, [], idsPessoas);
  const sobra = entradas - c.total;
  const pend = itens.filter((x) => ['atrasada', 'vence-logo'].includes(situacao(x, hoje)));
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    const somar = (n: string, v: number) => m.set(n, (m.get(n) ?? 0) + v);
    for (const l of lancs) {
      if (!l.estornado_em && l.tipo === 'saida') somar(catNome(l.categoria_id) || 'Sem categoria', -centavos(l.valor));
      else if (ehPixPessoa(l, idsPessoas)) somar('Pix para pessoas', centavos(l.valor));
    }
    for (const p of parcelas) if (p.card_purchases && !p.card_purchases.estornado_em) somar(catNome(p.card_purchases.categoria_id) || 'Sem categoria', centavos(p.valor));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [lancs, parcelas, catNome, idsPessoas]);
  const maxCat = cats[0]?.[1] ?? 1;
  const ativas = saldos.filter((s) => s.ativa);
  const nasContas = somaSaldos(ativas);
  const falta = c.falta + c.atrasadas;
  const mes = titulo === 'O período' ? 'o período' : titulo.toLowerCase(), quando = titulo === 'O período' ? 'no período' : `em ${mes}`, alvo = `${mes}${c.atrasadas ? ' e as atrasadas' : ''}`;
  return (
    <div className="space-y-4">
      <CustoMes c={c} titulo={titulo} passado={ate < hoje} />
      <section className="grid grid-cols-2 gap-3">
        <Bloco titulo={`Entrou ${noPeriodo}`} valor={entradas ? brl(entradas) : 'nada lançado'} cor={entradas ? 'text-emerald-400' : 'text-suave'} />
        <Bloco titulo={`${entradas > 0 && sobra < 0 ? 'Faltam' : 'Sobra'} ${noPeriodo}`} valor={entradas === 0 ? '—' : brl(Math.abs(sobra))} cor={entradas === 0 || sobra >= 0 ? 'text-apoio' : 'text-red-400'} />
      </section>
      <section className="card space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-sm:[&>:last-child]:col-span-2">
          <Total rotulo="Nas contas hoje" valor={nasContas} />
          <Total rotulo={`Falta pagar ${quando}`} valor={-c.falta} />
          {c.atrasadas > 0 && <Total rotulo="Atrasado de antes" valor={-c.atrasadas} />}
          <Total rotulo={nasContas < falta ? `Para pagar ${alvo}, ainda precisa de` : `Depois de pagar ${alvo}, fica`} valor={Math.abs(nasContas - falta)} ruim={nasContas < falta} forte />
        </div>
        {ativas.length > 0 && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-suave border-t border-white/8 pt-3">
            {ativas.map((s) => <span key={s.conta_id}>{s.nome}: <b className={`tabular-nums ${centavos(s.saldo) < 0 ? 'text-red-400' : 'text-tinta'}`}>{brl(centavos(s.saldo))}</b></span>)}
          </div>
        )}
        {pix > 0 && <p className="text-sm text-suave">Pix para pessoas {noPeriodo}: <b className="text-tinta tabular-nums">{brl(pix)}</b></p>}
      </section>
      <div className="grid md:grid-cols-2 gap-3">
        <section className="card">
          <h2 className="font-bold text-lg mb-3">Para pagar logo</h2>
          {pend.length === 0 ? <p className="text-sm text-suave">Nada atrasado nem vencendo nos próximos 5 dias.</p> : (
            <ul className="space-y-2">{pend.map((c) => (
              <li key={c.chave} className="flex justify-between gap-2 text-sm">
                <span className="truncate">{c.descricao}{c.parcela && <span className="text-suave"> · {c.parcela}</span>} {membros.length > 1 && <span className="text-suave">· {nomeDe(c.dono)}</span>}</span>
                <span className={`shrink-0 ${situacao(c, hoje) === 'atrasada' ? 'text-red-400' : 'text-amber-300'}`}>{c.variavel ? 'a confirmar' : brl(c.valor)} · {dataCurta(c.vencimento)}</span>
              </li>))}</ul>
          )}
          <button className="btn-claro mt-3" onClick={() => irPara('contas')}>Ver contas</button>
        </section>
        <section className="card">
          <h2 className="font-bold text-lg mb-3">Para onde vai o dinheiro</h2>
          {cats.length === 0 ? <p className="text-sm text-suave">Sem saídas {noPeriodo}.</p> : (
            <ul className="space-y-2.5">{cats.map(([n, v]) => (
              <li key={n} className="text-sm">
                <div className="flex justify-between"><span>{n}</span><span className="tabular-nums">{brl(v)}</span></div>
                <div className="h-1.5 rounded-full bg-vazio mt-1"><div className="h-full rounded-full bg-destaque-forte" style={{ width: `${Math.max(3, (v / maxCat) * 100)}%` }} /></div>
              </li>))}</ul>
          )}
          <Link to="/relatorios?r=gastos" className="btn-claro mt-3">Relatório por categoria</Link>
        </section>
      </div>
    </div>
  );
}

function Total({ rotulo, valor, forte = false, ruim = false }: { rotulo: string; valor: number; forte?: boolean; ruim?: boolean }) {
  return (
    <div>
      <p className="text-xs text-suave">{rotulo}</p>
      <p className={`tabular-nums font-bold ${forte ? "text-2xl" : "text-xl"} ${valor < 0 || ruim ? 'text-rose-300' : forte ? 'text-apoio' : ''}`}>{brl(valor || 0)}</p>
    </div>
  );
}

function Bloco({ titulo, valor, cor = '' }: { titulo: string; valor: string; cor?: string }) {
  return <div className="card"><p className="rotulo">{titulo}</p><p className={`text-2xl font-bold tracking-tight tabular-nums ${cor}`}>{valor}</p></div>;
}

type TipoLanc = 'saida' | 'entrada' | 'cartao' | 'transferencia';

function Lancar({ usaveis, pessoas, cartoes, cats, hoje, uid, membros, enviar, irPara }: {
  usaveis: Saldo[]; pessoas: Pessoa[]; cartoes: Limite[]; cats: Categoria[]; hoje: string; uid: string;
  membros: { id: string; nome: string }[]; enviar: Enviar; irPara: (a: Aba) => void;
}) {
  const [tipo, setTipo] = useState<TipoLanc>('saida');
  const [valor, setValor] = useState('');
  const [desc, setDesc] = useState('');
  const [conta, setConta] = useState(usaveis[0]?.conta_id ?? '');
  const [destino, setDestino] = useState('');
  const [novaPessoa, setNovaPessoa] = useState('');
  const [cartao, setCartao] = useState(cartoes[0]?.cartao_id ?? '');
  const [parc, setParc] = useState('1');
  const [fech, setFech] = useState('');
  const [venc, setVenc] = useState('');
  const [cat, setCat] = useState('');
  const [dia, setDia] = useState(hoje);
  const [quem, setQuem] = useState(uid);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const cartaoSel = cartoes.find((c) => c.cartao_id === cartao);
  const semDias = tipo === 'cartao' && cartaoSel && (!cartaoSel.dia_fechamento || !cartaoSel.dia_vencimento);
  const rotuloConta = (s: Saldo) => s.nome;

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const c = lerValorDigitado(valor);
    if (!c || c <= 0) return setErro('Valor inválido. Ex.: 1.234,56');
    setEnviando(true);
    let ok: boolean;
    if (tipo === 'cartao') {
      if (semDias) {
        const f = Number(fech), v = Number(venc);
        if (!(f >= 1 && f <= 31 && v >= 1 && v <= 31)) { setEnviando(false); return setErro('Informe o dia em que a fatura fecha e o dia em que vence (1 a 31).'); }
        const { error } = await supabase.from('credit_cards').update({ dia_fechamento: f, dia_vencimento: v }).eq('id', cartao);
        if (error) { setEnviando(false); return setErro(mensagemErro(error)); }
      }
      ok = await enviar(() => supabase.rpc('comprar_por', { p_pessoa: quem, p_cartao: cartao, p_descricao: desc || 'Compra', p_valor: paraDecimal(c), p_parcelas: Number(parc) || 1, p_dia: dia, p_categoria: cat || null }),
        'Compra lançada na fatura do cartão.');
    } else if (tipo === 'transferencia') {
      let para = destino;
      if (destino === 'nova') {
        const nome = novaPessoa.trim();
        if (!nome) { setEnviando(false); return setErro('Escreva o nome da pessoa.'); }
        const r = await supabase.from('accounts').insert({ nome, tipo: 'pessoa' }).select('id').single();
        if (r.error) { setEnviando(false); return setErro(mensagemErro(r.error)); }
        para = r.data.id;
      }
      const praPessoa = destino === 'nova' || pessoas.some((x) => x.conta_id === destino);
      ok = await enviar(() => supabase.rpc('transferir', { p_origem: conta, p_destino: para, p_valor: paraDecimal(c), p_dia: dia, p_descricao: desc || 'Pix' }),
        praPessoa ? 'Pix para a pessoa registrado: saiu da conta e conta como gasto.' : 'Pix registrado: saiu de uma conta e entrou na outra.');
      if (ok) { setDestino(''); setNovaPessoa(''); }
    } else {
      ok = await enviar(() => supabase.rpc('lancar_por', { p_pessoa: tipo === 'entrada' ? quem : uid, p_conta: conta, p_tipo: tipo, p_valor: paraDecimal(c), p_dia: dia, p_descricao: desc, p_categoria: cat || null }),
        tipo === 'entrada' ? 'Entrada registrada: o saldo da conta subiu.' : 'Saída registrada: o saldo da conta desceu.');
    }
    setEnviando(false);
    if (ok) { setValor(''); setDesc(''); setParc('1'); }
  }

  const precisaConta = tipo !== 'cartao' && usaveis.length === 0;
  const precisaCartao = tipo === 'cartao' && cartoes.length === 0;

  return (
    <div className="max-w-2xl">
      <form onSubmit={salvar} className="card space-y-4">
        <button type="button" onClick={abrirAssistente} className="w-full flex items-center gap-3 rounded-2xl border border-destaque/30 bg-destaque-suave px-4 py-3 text-left hover:border-destaque/70 transition">
          <IconeIA size={18} className="text-apoio shrink-0" />
          <span className="text-sm"><b>Prefere escrever?</b> <span className="text-suave">"comprei 13 reais no digio com comida" e pronto.</span></span>
        </button>
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-black/40 border border-white/10 p-1">
          {([['saida', 'Gasto', ArrowUpRight], ['entrada', 'Entrada', ArrowDownLeft], ['cartao', 'Crédito', CreditCard], ['transferencia', 'Pix / Transf.', ArrowLeftRight]] as const).map(([k, r, Icone]) => (
            <button type="button" key={k} onClick={() => { setTipo(k); setValor(trocarValor(cats, cat, '', valor)); setCat(''); }}
              className={`flex flex-col items-center gap-0.5 py-2 rounded-xl text-xs font-medium transition ${tipo === k ? 'bg-destaque text-sobre' : 'text-suave hover:text-tinta'}`}>
              <Icone size={17} /> {r}
            </button>
          ))}
        </div>

        {precisaConta ? (
          <div className="space-y-3 text-sm">
            <p>Para lançar no débito, Pix ou entrada, cadastre antes uma conta (ex.: Banco do Brasil, Nubank) com o saldo de hoje.</p>
            <button type="button" className="btn-primario" onClick={() => irPara('carteiras')}><Wallet size={16} /> Cadastrar conta</button>
            <p className="text-suave">Gastou no cartão de crédito? Escolha <b className="text-tinta">Crédito</b>: não precisa de conta.</p>
          </div>
        ) : precisaCartao ? (
          <div className="space-y-3 text-sm"><p>Nenhum cartão que você possa usar.</p>
            <button type="button" className="btn-primario" onClick={() => document.getElementById('cartoes')?.scrollIntoView({ behavior: 'smooth' })}><CreditCard size={16} /> Ver cartões</button></div>
        ) : (
          <>
            <label className="block"><span className="rotulo">Valor</span>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-suave text-lg">R$</span>
                <input className="campo pl-12 text-2xl font-bold py-3 tabular-nums" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} required />
              </div></label>

            {tipo === 'cartao' && (
              <div className="grid grid-cols-[1fr_6rem] gap-3">
                <label className="block"><span className="rotulo">Cartão</span>
                  <select className="campo" value={cartao} onChange={(e) => setCartao(e.target.value)} required>
                    {cartoes.map((c) => <option key={c.cartao_id} value={c.cartao_id}>{c.nome}</option>)}
                  </select></label>
                <label className="block"><span className="rotulo">Parcelas</span>
                  <input className="campo" type="number" min={1} max={48} value={parc} onChange={(e) => setParc(e.target.value)} /></label>
              </div>
            )}
            {semDias && (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-300/5 p-3 space-y-2">
                <p className="text-sm">Primeira compra no {cartaoSel?.nome}: em que dia a fatura <b>fecha</b> e em que dia <b>vence</b>? (fica salvo)</p>
                <div className="grid grid-cols-2 gap-2">
                  <input className="campo" type="number" min={1} max={31} placeholder="Fecha dia" value={fech} onChange={(e) => setFech(e.target.value)} />
                  <input className="campo" type="number" min={1} max={31} placeholder="Vence dia" value={venc} onChange={(e) => setVenc(e.target.value)} />
                </div>
              </div>
            )}

            <label className="block"><span className="rotulo">{tipo === 'cartao' ? 'O que comprou (opcional)' : 'Descrição'}</span>
              <input className="campo" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} required={tipo === 'saida' || tipo === 'entrada'}
                placeholder={tipo === 'cartao' ? 'Compra' : tipo === 'transferencia' ? 'Pix' : ''} /></label>

            <div className="grid grid-cols-2 gap-3">
              {tipo !== 'cartao' && (
                <label className="block"><span className="rotulo">{tipo === 'transferencia' ? 'Sai de' : tipo === 'entrada' ? 'Entra em' : 'Sai de'}</span>
                  <select className="campo" value={conta} onChange={(e) => setConta(e.target.value)} required>
                    {usaveis.map((s) => <option key={s.conta_id} value={s.conta_id}>{rotuloConta(s)}</option>)}
                  </select></label>
              )}
              {tipo === 'transferencia' ? (
                <label className="block"><span className="rotulo">Vai para</span>
                  <select className="campo" value={destino} onChange={(e) => setDestino(e.target.value)} required>
                    <option value="">Escolha…</option>
                    <optgroup label="Nossas contas">
                      {usaveis.filter((s) => s.conta_id !== conta).map((s) => <option key={s.conta_id} value={s.conta_id}>{rotuloConta(s)}</option>)}
                    </optgroup>
                    <optgroup label="Pessoas (só recebem)">
                      {pessoas.map((x) => <option key={x.conta_id} value={x.conta_id}>{x.nome}</option>)}
                      <option value="nova">+ Outra pessoa…</option>
                    </optgroup>
                  </select>
                  {destino === 'nova' && <input className="campo mt-2" placeholder="Nome (ex.: Mãe)" value={novaPessoa} onChange={(e) => setNovaPessoa(e.target.value)} maxLength={40} />}
                </label>
              ) : (
                <div className="col-span-full order-last"><span className="rotulo">Categoria</span>
                  <SeletorCategoria cats={cats} tipo={tipo === 'entrada' ? 'receita' : 'despesa'} valor={cat} mudar={(v) => { setValor(trocarValor(cats, cat, v, valor, desc)); setDesc(trocarDescricao(cats, cat, v, desc)); setCat(v); }} />
                  <EscolheFornecedor cats={cats} cat={cat} desc={desc} usar={(d, v) => { setDesc(d); if (v) setValor(v); }} /></div>
              )}
              <label className={`block ${tipo === 'cartao' ? 'col-span-full' : ''}`}><span className="rotulo">Data</span>
                <CampoData valor={dia} mudar={(v) => setDia(v)} required /></label>
            </div>
            {/* "quem" só faz sentido no crédito (quem usou o cartão) e na entrada (quem recebeu) */}
            {(tipo === 'cartao' || tipo === 'entrada') && <Responsavel membros={membros} valor={quem} mudar={setQuem}
              pergunta={tipo === 'entrada' ? 'Quem recebeu?' : 'Quem usou o cartão?'} />}
            {tipo === 'transferencia' && <p className="text-xs text-suave">Entre nossas contas: não é gasto. Para uma pessoa: é gasto.</p>}
            {tipo === 'saida' && <p className="text-xs text-suave">Sai na hora da conta escolhida.</p>}
            {tipo === 'cartao' && <p className="text-xs text-suave">A compra entra na fatura do cartão. O saldo da conta só muda quando vocês pagarem a fatura (em Contas a pagar).</p>}
            {erro && <p className="text-sm text-red-400">{erro}</p>}
            <button className="btn-primario w-full py-3" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar'}</button>
          </>
        )}
      </form>
    </div>
  );
}

interface ParcelaExt extends ParcelaMes {
  id: string; numero: number; competencia: string; cartao_id: string;
  card_purchases: { id: string; categoria_id: string | null; estornado_em: string | null; user_id: string; responsavel_id?: string; descricao: string; parcelas: number; valor_total: number | string; dia_compra: string; divisao_id?: string | null } | null;
}

interface Periodo { de: string; ate: string; preset: 'mes' | 'prox3' | '3m' | '6m' | 'ano' | 'livre' }
function somarMes(ym: string, n: number) {
  const [a, m] = ym.split('-').map(Number); const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
function periodoMes(ym: string): Periodo { return { de: `${ym}-01`, ate: ultimoDiaMes(ym), preset: 'mes' }; }

function SeletorPeriodo({ per, mudar, hoje }: { per: Periodo; mudar: (p: Periodo) => void; hoje: string }) {
  const ym = per.de.slice(0, 7);
  const ano = Number(per.de.slice(0, 4));
  function preset(p: Periodo['preset']) {
    const atual = mesDoDinheiro(hoje);
    if (p === 'mes') mudar(periodoMes(atual));
    else if (p === 'prox3') mudar({ de: `${atual}-01`, ate: ultimoDiaMes(somarMes(atual, 2)), preset: 'prox3' });
    else if (p === '3m' || p === '6m') mudar({ de: `${somarMes(atual, p === '3m' ? -2 : -5)}-01`, ate: ultimoDiaMes(atual), preset: p });
    else if (p === 'ano') mudar({ de: `${atual.slice(0, 4)}-01-01`, ate: `${atual.slice(0, 4)}-12-31`, preset: 'ano' });
    else mudar({ ...per, preset: 'livre' });
  }
  const seta = 'grid place-items-center size-9 rounded-full border border-white/10 bg-black/30 text-suave hover:text-tinta';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className="campo w-auto py-1.5" value={per.preset} onChange={(e) => preset(e.target.value as Periodo['preset'])} aria-label="Período">
        <option value="mes">Um mês</option><option value="prox3">Próximos 3 meses</option><option value="3m">Últimos 3 meses</option><option value="6m">Últimos 6 meses</option>
        <option value="ano">Um ano</option><option value="livre">Escolher datas</option>
      </select>
      {per.preset === 'mes' && (
        <div className="flex items-center gap-1">
          <button className={seta} onClick={() => mudar(periodoMes(somarMes(ym, -1)))} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
          <span className="min-w-32 text-center font-medium first-letter:uppercase">{NOMES_MES[Number(ym.slice(5)) - 1]} {ym.slice(0, 4)}</span>
          <button className={seta} onClick={() => mudar(periodoMes(somarMes(ym, 1)))} aria-label="Próximo mês"><ChevronRight size={16} /></button>
        </div>
      )}
      {per.preset === 'ano' && (
        <div className="flex items-center gap-1">
          <button className={seta} onClick={() => mudar({ de: `${ano - 1}-01-01`, ate: `${ano - 1}-12-31`, preset: 'ano' })} aria-label="Ano anterior"><ChevronLeft size={16} /></button>
          <span className="min-w-16 text-center font-medium">{ano}</span>
          <button className={seta} onClick={() => mudar({ de: `${ano + 1}-01-01`, ate: `${ano + 1}-12-31`, preset: 'ano' })} aria-label="Próximo ano"><ChevronRight size={16} /></button>
        </div>
      )}
      {per.preset === 'livre' && (
        <div className="flex items-center gap-1.5 text-sm text-suave">
          <CampoData valor={per.de} mudar={(v) => v && mudar({ ...per, de: v })} max={per.ate} rotulo="De" className="w-40" />
          até
          <CampoData valor={per.ate} mudar={(v) => v && mudar({ ...per, ate: v })} min={per.de} rotulo="Até" className="w-40" />
        </div>
      )}
    </div>
  );
}

type ItemExtrato = { chave: string; data: string; l?: Lancamento; p?: ParcelaExt };

function Extrato({ aPagar, hoje, irPagar, ligadas, saldos, lancs, parcelas, idsPessoas, cats, membros, contaNome, cartaoNome, catNome, nomeDe, enviar, cartoes }: {
  cartoes: Limite[];
  aPagar: ItemPagar[]; hoje: string; irPagar: () => void; ligadas: ReadonlyMap<string, string>; saldos: Saldo[]; lancs: Lancamento[]; parcelas: ParcelaExt[]; idsPessoas: ReadonlySet<string>; cats: Categoria[]; membros: { id: string; nome: string }[]; contaNome: (id: string) => string; cartaoNome: (id: string) => string;
  catNome: (id: string | null) => string; nomeDe: (id: string) => string; enviar: Enviar;
}) {
  const [filtro, setFiltro] = useState<'tudo' | 'contas' | 'cartao'>('tudo');
  const [editando, setEditando] = useState<string | null>(null);
  const [verApagados, setVerApagados] = useState(false);
  const [todas, setTodas] = useState(false);
  // uma compra repartida em categorias: cada parte diz de quanto foi a compra toda
  const compras = useMemo(() => {
    const m = new Map<string, number>(), vistas = new Set<string>();
    const soma = (id: string | null | undefined, chave: string, v: number) => { if (id && !vistas.has(chave)) { vistas.add(chave); m.set(id, (m.get(id) ?? 0) + v); } };
    for (const l of lancs) if (!l.estornado_em) soma(l.divisao_id, l.id, Math.abs(centavos(l.valor)));
    for (const { card_purchases: c } of parcelas) if (c && !c.estornado_em) soma(c.divisao_id, c.id, centavos(c.valor_total));
    return m;
  }, [lancs, parcelas]);
  const parteDe = (id: string | null | undefined, v: number) => (id && (compras.get(id) ?? 0) > v ? ` · parte de ${brl(compras.get(id)!)}` : '');
  const itens = useMemo<ItemExtrato[]>(() => {
    const out: ItemExtrato[] = [];
    if (filtro !== 'cartao') for (const l of lancs) {
      if (l.tipo === 'transferencia' && centavos(l.valor) > 0 && lancs.some((x) => x.transferencia_id === l.transferencia_id && x.id !== l.id)) continue;
      if (l.estornado_em && !verApagados) continue;
      out.push({ chave: `t${l.id}`, data: l.dia, l });
    }
    if (filtro !== 'contas') for (const p of parcelas) {
      if (!p.card_purchases || (p.card_purchases.estornado_em && !verApagados)) continue;
      out.push({ chave: `p${p.id}`, data: p.numero === 1 ? p.card_purchases.dia_compra : p.competencia, p });
    }
    return out.sort((a, b) => b.data.localeCompare(a.data));
  }, [lancs, parcelas, filtro, verApagados]);

  return (
    <div className="space-y-4">
    {aPagar.length > 0 && (
      <section className="card">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="font-bold text-lg">Ainda vai sair</h2>
          <span className="font-semibold tabular-nums">{brl(somaPendente(aPagar))}</span></div>
        <p className="text-sm text-suave">Contas e faturas que ainda não foram pagas.</p>
        <ul className="divide-y divide-white/8 mt-2">
          {(todas ? aPagar : aPagar.slice(0, 5)).map((c) => {
            const s = situacao(c, hoje);
            return (
              <li key={c.chave} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0"><p className="break-words leading-snug">{c.descricao}{c.parcela && <span className="text-suave"> · {c.parcela}</span>}</p>
                  <p className={`text-xs ${s === 'atrasada' ? 'text-red-400' : s === 'vence-logo' ? 'text-amber-300' : 'text-suave'}`}>{s === 'atrasada' ? 'venceu' : 'vence'} {dataCurta(c.vencimento)}</p></div>
                <span className={c.variavel ? 'text-xs text-amber-300' : 'tabular-nums whitespace-nowrap'}>{c.variavel ? 'a confirmar' : brl(c.valor)}</span>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-2 mt-2"><button className="btn-claro" onClick={irPagar}>Pagar ou editar</button>
          {aPagar.length > 5 && <button className="px-2 text-sm text-suave" onClick={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Ver todas (${aPagar.length})`}</button>}</div>
      </section>
    )}
    <section className="card space-y-3">
      <h2 className="font-bold text-lg">Já aconteceu</h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-full bg-black/40 border border-white/10 p-1 gap-1 text-sm">
          {([['tudo', 'Tudo'], ['contas', 'Contas'], ['cartao', 'Cartões']] as const).map(([k, r]) => (
            <button key={k} onClick={() => setFiltro(k)} className={`px-3.5 py-1 rounded-full ${filtro === k ? 'bg-destaque text-sobre' : 'text-suave'}`}>{r}</button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs text-suave">
          <span>Lápis = editar · lixeira = apagar</span>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={verApagados} onChange={(e) => setVerApagados(e.target.checked)} /> ver apagados</label>
        </div>
      </div>
      {itens.length === 0 ? <p className="text-suave">Nenhum lançamento neste período.</p> : (
        <ul className="divide-y divide-white/8">
          {itens.map((it) => {
            if (it.l) {
              const l = it.l; const v = centavos(l.valor);
              const par = l.transferencia_id ? lancs.find((x) => x.transferencia_id === l.transferencia_id && x.id !== l.id) : null;
              const conta = ligadas.get(l.id); // é o pagamento de uma conta: editar é em Contas a pagar, apagar aqui desfaz o pagamento
              const podeEditar = !l.estornado_em && !conta && (l.tipo === 'entrada' || l.tipo === 'saida' || (l.tipo === 'transferencia' && !!par));
              return (
                <li key={it.chave} className="py-3">
                  <div className={`flex items-center gap-3 ${l.estornado_em ? 'opacity-40 line-through' : ''}`}>
                    <span className="grid place-items-center size-9 rounded-xl bg-black/40 border border-white/10 shrink-0">
                      {l.tipo === 'fatura' ? <CreditCard size={16} className="text-suave" /> : l.tipo === 'transferencia' ? <ArrowLeftRight size={16} className="text-suave" /> : v > 0 ? <ArrowDownLeft size={16} className="text-emerald-400" /> : <ArrowUpRight size={16} className="text-rose-300" />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="truncate">{l.descricao}</p>
                      <p className="text-xs text-suave truncate">
                        {dataCurta(l.dia)}{parteDe(l.divisao_id, Math.abs(v))}{conta && ' · conta paga'} · {par ? `${contaNome(l.conta_id)} → ${contaNome(par.conta_id)}` : contaNome(l.conta_id)}
                        {l.categoria_id && ` · ${catNome(l.categoria_id)}`}{membros.length > 1 && ` · ${nomeDe(l.responsavel_id ?? l.user_id)}`}{membros.length > 1 && l.responsavel_id && l.responsavel_id !== l.user_id && ` (pago por ${nomeDe(l.user_id)})`}
                      </p>
                    </div>
                    {(() => { const pp = !!par && idsPessoas.has(par.conta_id); return (
                      <span className={`font-semibold tabular-nums ${l.tipo === 'transferencia' && !pp ? 'text-suave' : v > 0 ? 'text-emerald-400' : ''}`}>{l.tipo === 'transferencia' && !pp ? brl(Math.abs(v)) : brl(v)}</span>); })()}
                    {podeEditar && <button title="Editar" aria-label="Editar lançamento" className="text-suave hover:text-destaque" onClick={() => setEditando(editando === it.chave ? null : it.chave)}><Pencil size={15} /></button>}
                    {!l.estornado_em && (
                      <button title="Apagar lançamento" aria-label="Apagar lançamento" className="text-suave hover:text-red-400"
                        onClick={() => conta
                          ? confirm(`Desfazer o pagamento de "${l.descricao}"? O dinheiro volta e a conta fica pendente.`) && enviar(() => supabase.rpc('desfazer_pagamento', { p_bill: conta }), 'Pagamento desfeito: a conta voltou para Contas a pagar.')
                          : l.tipo === 'fatura' ? confirm(`Desfazer o pagamento de "${l.descricao}"? O dinheiro volta e a fatura fica em aberto.`) && enviar(() => supabase.rpc('estornar', { p_transacao: l.id }), 'Pagamento desfeito: a fatura voltou a ficar aberta.')
                            : confirm(`Apagar "${l.descricao}"?${parteDe(l.divisao_id, Math.abs(v)) && ' Só esta parte da compra sai; as outras ficam.'} O saldo da conta volta ao que era.`) && enviar(() => supabase.rpc('estornar', { p_transacao: l.id }), 'Lançamento apagado.')}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {editando === it.chave && (l.tipo === 'transferencia' ? <EditarTransferencia l={l} enviar={enviar} fechar={() => setEditando(null)} /> : <EditarLancamento l={l} contas={saldos} cats={cats} membros={membros} enviar={enviar} fechar={() => setEditando(null)} />)}
                </li>
              );
            }
            const p = it.p!; const c = p.card_purchases!;
            const minha = !c.estornado_em;
            return (
              <li key={it.chave} className="py-3">
                <div className={`flex items-center gap-3 ${c.estornado_em ? 'opacity-40 line-through' : ''}`}>
                  <span className="grid place-items-center size-9 rounded-xl bg-violet-400/10 border border-violet-300/20 shrink-0"><CreditCard size={16} className="text-violet-300" /></span>
                  <div className="flex-1 min-w-0">
                    <p className="truncate">{c.descricao}{c.parcelas > 1 && <span className="text-suave"> · parcela {p.numero}/{c.parcelas}</span>}</p>
                    <p className="text-xs text-suave truncate">
                      {cartaoNome(p.cartao_id)} · fatura de {mesAno(p.competencia)}{parteDe(c.divisao_id, centavos(c.valor_total))}{c.categoria_id && ` · ${catNome(c.categoria_id)}`}{membros.length > 1 && ` · ${nomeDe(c.responsavel_id ?? c.user_id)}`}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{brl(-centavos(p.valor))}</span>
                  {minha && <button title="Editar compra" aria-label="Editar compra" className="text-suave hover:text-destaque" onClick={() => setEditando(editando === it.chave ? null : it.chave)}><Pencil size={15} /></button>}
                  {minha && (
                    <button title="Apagar compra" aria-label="Apagar compra" className="text-suave hover:text-red-400"
                      onClick={() => confirm(c.parcelas > 1 ? `Apagar a compra inteira (${c.parcelas} parcelas, todos os meses)?` : `Apagar "${c.descricao}"?${parteDe(c.divisao_id, centavos(c.valor_total)) && ' Só esta parte da compra sai; as outras ficam.'}`) && enviar(() => supabase.rpc('estornar_compra', { p_compra: c.id }), 'Compra apagada.')}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                {editando === it.chave && <EditarCompra c={{ ...c, cartao_id: p.cartao_id }} cats={cats} membros={membros} cartoes={cartoes} enviar={enviar} fechar={() => setEditando(null)} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
    </div>
  );
}

function Carteiras({ saldos, pessoas, enviar }: { saldos: Saldo[]; pessoas: Pessoa[]; enviar: Enviar }) {
  const [pessoa, setPessoa] = useState('');
  const [nome, setNome] = useState('');
  const [inst, setInst] = useState('');
  const [tipo, setTipo] = useState('corrente');
  const [inicial, setInicial] = useState('');
  const [erro, setErro] = useState('');
  const tipos: [string, string][] = [['corrente', 'Conta bancária'], ['carteira', 'Carteira digital'], ['dinheiro', 'Dinheiro vivo'], ['poupanca', 'Poupança'], ['investimento', 'Investimento'], ['reserva', 'Reserva'], ['outra', 'Outra']];

  async function conciliar(s: Saldo) {
    const txt = prompt(`Quanto tem HOJE em "${s.nome}"? (R$)`);
    if (txt === null) return;
    const neg = txt.trim().startsWith('-');
    const real = lerValorDigitado(txt.replace(/^\s*-/, ''));
    if (real === null) return setErro('Saldo inválido.');
    const dif = (neg ? -real : real) - centavos(s.saldo);
    if (dif === 0) return setErro('O saldo já confere.');
    await enviar(() => supabase.rpc('lancar', { p_conta: s.conta_id, p_tipo: 'ajuste', p_valor: paraDecimal(dif), p_dia: isoLocal(), p_descricao: 'Acerto de saldo' }), `Acerto de ${brl(dif)} lançado.`);
  }

  async function criar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const c = inicial.trim() === '' ? 0 : lerValorDigitado(inicial.replace(/^-/, ''));
    if (c === null) return setErro('Saldo inválido.');
    const neg = inicial.trim().startsWith('-');
    const ok = await enviar(async () => await supabase.from('accounts').insert({ nome, instituicao: inst || null, tipo, saldo_inicial: paraDecimal(neg ? -c : c) }), 'Conta cadastrada.');
    if (ok) { setNome(''); setInst(''); setInicial(''); }
  }


  return (
    <div className="grid md:grid-cols-2 gap-3 items-start">
      <section className="card space-y-4">
        <div>
          <h2 className="font-bold text-lg">Contas do casal (débito e Pix)</h2>
          <p className="text-xs text-suave mt-1">Aqui entram salário, Pix e débito: o saldo sobe e desce. O cartão de crédito do mesmo banco fica em Cartões.</p>
        </div>
        {saldos.length === 0 && <p className="text-sm text-suave">Nenhuma conta ainda.</p>}
        {saldos.length > 0 && (
          <div>
            <ul className="divide-y divide-white/8">{saldos.map((s) => (
              <li key={s.conta_id} className={`flex justify-between py-2.5 ${s.ativa ? '' : 'opacity-40'}`}>
                <span>{s.nome}</span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums font-semibold">{brl(centavos(s.saldo))}</span>
                  {s.ativa && <button className="text-xs text-suave hover:text-destaque" onClick={() => conciliar(s)}>Acertar saldo</button>}
                </span>
              </li>))}</ul>
          </div>
        )}
        {saldos.length > 0 && <p className="text-xs text-suave">Saldo diferente do banco? "Acertar saldo" lança a diferença, sem apagar nada.</p>}
        {erro && <p className="text-sm text-red-400">{erro}</p>}
      </section>
      <form onSubmit={criar} className="card space-y-3">
        <h2 className="font-bold text-lg">Nova conta</h2>
        <input className="campo" placeholder="Nome (ex.: Banco Nubank)" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required />
        <input className="campo" placeholder="Banco (opcional)" value={inst} onChange={(e) => setInst(e.target.value)} maxLength={40} />
        <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
          {tipos.map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
        <label className="block"><span className="rotulo">Quanto tem hoje (R$)</span>
          <input className="campo" inputMode="decimal" placeholder="0,00" value={inicial} onChange={(e) => setInicial(e.target.value)} /></label>
        <button className="btn-primario w-full">Cadastrar</button>
      </form>
      <section className="card space-y-3 md:col-span-2">
        <div>
          <h2 className="font-bold text-lg">Pessoas (só recebem Pix)</h2>
          <p className="text-xs text-suave mt-1">Para quem vocês mandam Pix (mãe, presente, ajuda). Só recebem.</p>
        </div>
        {pessoas.length > 0 && (
          <ul className="divide-y divide-white/8">{pessoas.map((x) => (
            <li key={x.conta_id} className={`flex justify-between py-2.5 ${x.ativa ? '' : 'opacity-40'}`}>
              <span>{x.nome}</span><span className="text-sm text-suave">já recebeu <b className="tabular-nums text-tinta">{brl(centavos(x.recebido))}</b></span>
            </li>))}</ul>
        )}
        <form className="flex gap-2 max-w-md" onSubmit={async (e) => { e.preventDefault(); if (await enviar(async () => await supabase.from('accounts').insert({ nome: pessoa.trim(), tipo: 'pessoa' }), 'Pessoa cadastrada.')) setPessoa(''); }}>
          <input className="campo" placeholder="Nome (ex.: Mãe)" value={pessoa} onChange={(e) => setPessoa(e.target.value)} maxLength={40} required />
          <button className="btn-claro shrink-0"><Plus size={14} /> Adicionar</button>
        </form>
      </section>
    </div>
  );
}
