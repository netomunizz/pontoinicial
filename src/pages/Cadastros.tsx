import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, FlaskConical, Pencil, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { avisarMudanca } from '../lib/eventos';
import { Abas } from '../components/ui';
import { DatasEspeciais, type ItemAgenda } from '../components/Agenda';
import { useSessao } from '../lib/sessao';
import { isoLocal } from '../lib/datas';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { Categorias } from '../components/Categorias';
import { CAMPOS_CATEGORIA, type Categoria } from '../lib/categorias';

type Aba = 'categorias' | 'exercicios' | 'cardios' | 'bancos' | 'datas' | 'teste';
interface Exercicio { id: string; nome: string; grupo: string }
interface Conta { id: string; user_id: string; nome: string; instituicao: string | null; ativa: boolean; compartilhada: boolean; tipo: string }
interface TipoCardio { id: string; nome: string }
interface Cartao { id: string; user_id: string; nome: string; dia_fechamento: number | null; dia_vencimento: number | null; limite: number | string; ativo: boolean; compartilhada: boolean }

export const GRUPOS = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Pernas', 'Glúteos', 'Abdômen', 'Cardio', 'Outros'];
type Rodar = (fn: () => PromiseLike<{ error: unknown }>, ok: string) => Promise<boolean>;

export function Cadastros() {
  const [params, setParams] = useSearchParams();
  const aba = (['categorias', 'exercicios', 'cardios', 'bancos', 'datas', 'teste'].includes(params.get('aba') ?? '') ? params.get('aba') : 'categorias') as Aba;
  const [cats, setCats] = useState<Categoria[]>([]);
  const [exs, setExs] = useState<Exercicio[]>([]);
  const [contas, setContas] = useState<Conta[]>([]);
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [agenda, setAgenda] = useState<ItemAgenda[]>([]);
  const [cardios, setCardios] = useState<TipoCardio[]>([]);
  const { sessao, membros, admins, modoTeste } = useSessao();
  const souAdmin = admins.includes(sessao?.user.id ?? '');
  const [msg, setMsg] = useState<{ erro: boolean; texto: string } | null>(null);

  const carregar = useCallback(async () => {
    const [c, e, a, k, g, cd] = await Promise.all([
      supabase.from('categories').select(CAMPOS_CATEGORIA).order('nome'),
      supabase.from('exercicios').select('id,nome,grupo').order('nome'),
      supabase.from('accounts').select('id,user_id,nome,instituicao,ativa,compartilhada,tipo').order('nome'),
      supabase.from('credit_cards').select('id,user_id,nome,dia_fechamento,dia_vencimento,limite,ativo,compartilhada').order('nome'),
      supabase.from('agenda').select('*').order('dia'),
      supabase.from('cardio_tipos').select('id,nome').order('nome'),
    ]);
    const err = c.error ?? e.error ?? a.error ?? k.error ?? g.error ?? cd.error;
    if (err) return setMsg({ erro: true, texto: mensagemErro(err) });
    setCats(c.data ?? []); setExs(e.data ?? []); setContas(a.data ?? []); setCartoes(k.data ?? []); setAgenda(g.data ?? []); setCardios(cd.data ?? []);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const rodar: Rodar = async (fn, ok) => {
    setMsg(null);
    const { error } = await fn();
    if (error) { setMsg({ erro: true, texto: mensagemErro(error) }); return false; }
    setMsg({ erro: false, texto: ok }); await carregar(); avisarMudanca(); return true;
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl">Cadastros</h1>
      </header>
      <Abas itens={[['categorias', 'Categorias'], ['exercicios', 'Exercícios'], ['cardios', 'Cardios'], ['bancos', 'Contas e cartões'], ['datas', 'Datas especiais'],
        ...(souAdmin || modoTeste ? [['teste', 'Modo teste'] as const] : [])] as const}
        atual={aba} mudar={(k) => { setParams({ aba: k }); setMsg(null); }} />
      {msg && <p role="status" className={`text-sm ${msg.erro ? 'text-red-400' : 'text-emerald-400'}`}>{msg.texto}</p>}
      {aba === 'teste' && (souAdmin || modoTeste) && <ModoTeste ligado={modoTeste} />}
      {aba === 'categorias' && <Categorias cats={cats} rodar={rodar} />}
      {aba === 'exercicios' && <Exercicios exs={exs} rodar={rodar} />}
      {aba === 'cardios' && <Cardios itens={cardios} rodar={rodar} />}
      {aba === 'bancos' && <Bancos contas={contas} cartoes={cartoes} rodar={rodar} />}
      {aba === 'datas' && <DatasEspeciais itens={agenda} uid={sessao?.user.id ?? ''} hoje={isoLocal()} recarregar={async () => { await carregar(); avisarMudanca(); }}
        nomeDe={(id) => membros.find((m) => m.id === id)?.nome ?? ''} />}
    </div>
  );
}

// exercícios
function Exercicios({ exs, rodar }: { exs: Exercicio[]; rodar: Rodar }) {
  const [nome, setNome] = useState(''); const [grupo, setGrupo] = useState('Peito');
  return (
    <div className="grid lg:grid-cols-[1fr_20rem] gap-4 items-start">
      <section className="card">
        <p className="text-sm text-suave mb-3">Lista do casal: aparece para escolher ao montar a ficha de treino em Saúde.</p>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          {GRUPOS.filter((g) => exs.some((e) => e.grupo === g)).map((g) => (
            <div key={g}>
              <h3 className="rotulo">{g}</h3>
              <ul className="divide-y divide-white/8">
                {exs.filter((e) => e.grupo === g).map((e) => (
                  <Renomear key={e.id} nome={e.nome}
                    salvar={(n) => rodar(async () => await supabase.from('exercicios').update({ nome: n }).eq('id', e.id), 'Exercício atualizado.')}
                    extra={<>
                      <select className="bg-transparent text-xs text-suave" value={e.grupo} aria-label="Grupo"
                        onChange={(ev) => void rodar(async () => await supabase.from('exercicios').update({ grupo: ev.target.value }).eq('id', e.id), 'Grupo alterado.')}>
                        {GRUPOS.map((x) => <option key={x} value={x} className="bg-cartao">{x}</option>)}
                      </select>
                      <button className="text-suave/60 hover:text-red-400" aria-label={`Apagar ${e.nome}`}
                        onClick={() => confirm(`Apagar "${e.nome}" da lista? (as fichas e o histórico de cargas continuam)`) && rodar(async () => await supabase.from('exercicios').delete().eq('id', e.id), 'Exercício apagado.')}><Trash2 size={14} /></button>
                    </>} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <form className="card space-y-2.5" onSubmit={async (e) => { e.preventDefault(); if (await rodar(async () => await supabase.from('exercicios').insert({ nome: nome.trim(), grupo }), 'Exercício cadastrado.')) setNome(''); }}>
        <h2 className="font-bold text-lg flex items-center gap-2"><Plus size={16} /> Novo exercício</h2>
        <input className="campo" placeholder="Ex.: Remada unilateral" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} required />
        <select className="campo" value={grupo} onChange={(e) => setGrupo(e.target.value)} aria-label="Grupo muscular">{GRUPOS.map((g) => <option key={g}>{g}</option>)}</select>
        <button className="btn-primario">Cadastrar</button>
      </form>
    </div>
  );
}

function Cardios({ itens, rodar }: { itens: TipoCardio[]; rodar: Rodar }) {
  const [nome, setNome] = useState('');
  return (
    <div className="grid lg:grid-cols-[1fr_20rem] gap-4 items-start">
      <section className="card">
        <p className="text-sm text-suave mb-3">Aparecem no check-in.</p>
        <ul className="divide-y divide-white/8">
          {itens.map((c) => (
            <Renomear key={c.id} nome={c.nome}
              salvar={(n) => rodar(async () => await supabase.from('cardio_tipos').update({ nome: n }).eq('id', c.id), 'Cardio renomeado.')}
              extra={<button className="text-suave/60 hover:text-red-400" aria-label={`Apagar ${c.nome}`}
                onClick={() => confirm(`Tirar "${c.nome}" da lista? (os check-ins antigos continuam iguais)`) && rodar(async () => await supabase.from('cardio_tipos').delete().eq('id', c.id), 'Cardio tirado da lista.')}><Trash2 size={14} /></button>} />
          ))}
        </ul>
        {itens.length === 0 && <p className="text-sm text-suave">Nenhum cardio cadastrado.</p>}
      </section>
      <form className="card space-y-2.5" onSubmit={async (e) => { e.preventDefault(); if (await rodar(async () => await supabase.from('cardio_tipos').insert({ nome: nome.trim() }), 'Cardio cadastrado.')) setNome(''); }}>
        <h2 className="font-bold text-lg flex items-center gap-2"><Plus size={16} /> Novo cardio</h2>
        <input className="campo" placeholder="Ex.: Remo, Spinning, Trilha" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required />
        <button className="btn-primario">Cadastrar</button>
      </form>
    </div>
  );
}

// contas e cartões (tudo do casal)
function Bancos({ contas, cartoes, rodar }: { contas: Conta[]; cartoes: Cartao[]; rodar: Rodar }) {
  return (
    <div className="grid md:grid-cols-2 gap-4 items-start">
      <section className="card">
        <h2 className="font-bold text-lg mb-1">Contas (débito e Pix)</h2>
        <p className="text-xs text-suave mb-2">Ex.: Banco do Brasil, Nubank. Salário, Pix e débito entram e saem daqui. Para criar: Finanças → Contas (débito e Pix).</p>
        <ul className="divide-y divide-white/8">
          {contas.filter((c) => c.tipo !== 'pessoa').map((c) => <ItemConta key={c.id} nome={c.nome} ativo={c.ativa} tabela="accounts" id={c.id} campoAtivo="ativa" rodar={rodar} />)}
        </ul>
        {contas.length === 0 && <p className="text-sm text-suave">Nenhuma conta.</p>}
        <h2 className="font-bold text-lg mt-5 mb-1">Pessoas (só recebem Pix)</h2>
        <p className="text-xs text-suave mb-2">Para quem vocês mandam Pix. Só recebem.</p>
        <ul className="divide-y divide-white/8">
          {contas.filter((c) => c.tipo === 'pessoa').map((c) => <ItemConta key={c.id} nome={c.nome} ativo={c.ativa} tabela="accounts" id={c.id} campoAtivo="ativa" rodar={rodar} />)}
        </ul>
        <NovaPessoa rodar={rodar} />
      </section>
      <section className="card">
        <h2 className="font-bold text-lg mb-1">Cartões de crédito</h2>
        <p className="text-xs text-suave mb-2">Só apelidos: nunca número, validade ou código do cartão.</p>
        <ul className="divide-y divide-white/8">
          {cartoes.map((c) => (
            <ItemConta key={c.id} nome={c.nome} ativo={c.ativo} tabela="credit_cards" id={c.id} campoAtivo="ativo" rodar={rodar}
              detalhe={<DiasCartao c={c} rodar={rodar} />} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function NovaPessoa({ rodar }: { rodar: Rodar }) {
  const [nome, setNome] = useState('');
  return (
    <form className="flex gap-2 mt-2" onSubmit={async (e) => { e.preventDefault(); if (await rodar(async () => await supabase.from('accounts').insert({ nome: nome.trim(), tipo: 'pessoa' }), 'Pessoa cadastrada.')) setNome(''); }}>
      <input className="campo py-1.5" placeholder="Ex.: Mãe" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required />
      <button className="btn-claro shrink-0"><Plus size={14} /> Pessoa</button>
    </form>
  );
}

function ItemConta({ nome, ativo, tabela, id, campoAtivo, rodar, detalhe }: {
  nome: string; ativo: boolean; tabela: 'accounts' | 'credit_cards'; id: string; campoAtivo: 'ativa' | 'ativo'; rodar: Rodar; detalhe?: ReactNode;
}) {
  const [editando, setEditando] = useState(false);
  const [n, setN] = useState(nome);
  const conta = tabela === 'accounts';
  // desativar com dinheiro ou dívida dentro tira o valor das somas: avisa antes
  async function ligar() {
    if (ativo) {
      const { data } = conta ? await supabase.from('saldos').select('valor:saldo').eq('conta_id', id).maybeSingle() : await supabase.from('limites').select('valor:utilizado').eq('cartao_id', id).maybeSingle();
      const v = centavos((data as { valor: number | string } | null)?.valor ?? 0);
      if (v !== 0 && !confirm(conta ? `"${nome}" ainda tem ${brl(v)}. Desativada, ela sai do "Nas contas". Desativar mesmo assim?` : `"${nome}" ainda deve ${brl(v)}. As faturas continuam em Contas a pagar. Desativar mesmo assim?`)) return;
    }
    await rodar(async () => await supabase.from(tabela).update({ [campoAtivo]: !ativo }).eq('id', id), ativo ? 'Desativado (o histórico continua).' : 'Reativado.');
  }
  return (
    <li className={`py-3 space-y-2 ${ativo ? '' : 'opacity-50'}`}>
      <div className="flex items-center gap-2">
        {editando ? (
          <form className="flex gap-2 flex-1" onSubmit={async (e) => { e.preventDefault(); if (await rodar(async () => await supabase.from(tabela).update({ nome: n.trim() }).eq('id', id), 'Nome atualizado.')) setEditando(false); }}>
            <input className="campo py-1.5" value={n} onChange={(e) => setN(e.target.value)} maxLength={40} required autoFocus aria-label="Nome" />
            <button className="btn-claro px-3" aria-label="Salvar"><Check size={15} /></button>
            <button type="button" className="text-suave" onClick={() => { setEditando(false); setN(nome); }} aria-label="Cancelar"><X size={15} /></button>
          </form>
        ) : <>
          <span className="flex-1 font-medium truncate">{nome}</span>
          <button className="text-suave hover:text-destaque p-1" aria-label={`Renomear ${nome}`} onClick={() => setEditando(true)}><Pencil size={14} /></button>
          <button className="chip bg-white/5 text-suave hover:text-tinta" onClick={() => void ligar()}>{ativo ? 'Desativar' : 'Reativar'}</button>
          <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${nome}`} onClick={() => confirm(`Apagar "${nome}" de vez? Só dá certo se nunca foi usado.`) && void rodar(() => supabase.rpc('excluir_banco', { p_tipo: conta ? 'conta' : 'cartao', p_id: id }), 'Apagado.')}><Trash2 size={14} /></button>
        </>}
      </div>
      {detalhe}
    </li>
  );
}

function DiasCartao({ c, rodar }: { c: Cartao; rodar: Rodar }) {
  const [f, setF] = useState(c.dia_fechamento ? String(c.dia_fechamento) : '');
  const [v, setV] = useState(c.dia_vencimento ? String(c.dia_vencimento) : '');
  const [lim, setLim] = useState(centavos(c.limite) ? (centavos(c.limite) / 100).toFixed(2).replace('.', ',') : '');
  return (
    <form className="grid grid-cols-[1fr_1fr_1.4fr_auto] gap-2 items-end" onSubmit={(e) => {
      e.preventDefault();
      const l = lerValorDigitado(lim || '0');
      if (l === null || l < 0) return;
      void rodar(async () => await supabase.from('credit_cards').update({ dia_fechamento: f ? Number(f) : null, dia_vencimento: v ? Number(v) : null, limite: paraDecimal(l) }).eq('id', c.id), 'Cartão atualizado.');
    }}>
      <label className="block"><span className="rotulo text-[10px]">Fecha dia</span><input className="campo py-1.5" type="number" min={1} max={31} value={f} onChange={(e) => setF(e.target.value)} /></label>
      <label className="block"><span className="rotulo text-[10px]">Vence dia</span><input className="campo py-1.5" type="number" min={1} max={31} value={v} onChange={(e) => setV(e.target.value)} /></label>
      <label className="block"><span className="rotulo text-[10px]">Limite</span><input className="campo py-1.5 tabular-nums" inputMode="decimal" placeholder="0,00" value={lim} onChange={(e) => setLim(e.target.value)} /></label>
      <button className="btn-claro px-3 py-2" aria-label="Salvar dias do cartão"><Check size={15} /></button>
    </form>
  );
}

function Renomear({ nome, salvar, extra, apagado }: { nome: string; salvar: (n: string) => Promise<boolean>; extra?: ReactNode; apagado?: boolean }) {
  const [ed, setEd] = useState(false); const [n, setN] = useState(nome);
  return (
    <li className={`flex items-center gap-2 py-2 ${apagado ? 'opacity-45' : ''}`}>
      {ed ? (
        <form className="flex gap-2 flex-1" onSubmit={async (e) => { e.preventDefault(); if (await salvar(n.trim())) setEd(false); }}>
          <input className="campo py-1" value={n} onChange={(e) => setN(e.target.value)} maxLength={60} required autoFocus aria-label="Nome" />
          <button className="text-emerald-400" aria-label="Salvar"><Check size={16} /></button>
          <button type="button" className="text-suave" onClick={() => { setEd(false); setN(nome); }} aria-label="Cancelar"><X size={16} /></button>
        </form>
      ) : <>
        <span className="flex-1 min-w-0 break-words text-sm">{nome}</span>
        <button className="text-suave/70 hover:text-destaque" aria-label={`Renomear ${nome}`} onClick={() => setEd(true)}><Pencil size={13} /></button>
      </>}
      {extra}
    </li>
  );
}

/** Modo teste (só administrador): um espaço separado e vazio; ao sair, tudo que foi lançado nele é apagado. */
function ModoTeste({ ligado }: { ligado: boolean }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  async function trocar() {
    if (ligado && !confirm('Sair do modo teste? Tudo o que foi lançado no teste será apagado para sempre.')) return;
    setOcupado(true); setErro('');
    const { error } = await supabase.rpc(ligado ? 'sair_modo_teste' : 'entrar_modo_teste');
    if (error) { setErro(mensagemErro(error)); setOcupado(false); return; }
    window.location.hash = '#/'; window.location.reload();
  }
  return (
    <section className="card space-y-3 max-w-xl">
      <h2 className="font-bold text-lg flex items-center gap-2"><FlaskConical size={18} className="text-amber-300" /> Modo teste</h2>
      {ligado ? <>
        <p className="text-sm">Você está no <b>modo teste</b>. Nada aqui é real.</p>
        <p className="text-sm text-suave">Ao sair, todos os lançamentos, cartões, check-ins e testes feitos aqui são apagados. Seus dados reais continuam como estavam.</p>
        <button className="btn-primario" disabled={ocupado} onClick={trocar}>{ocupado ? 'Saindo…' : 'Sair do modo teste e apagar tudo'}</button>
      </> : <>
        <p className="text-sm">Abre um espaço vazio para testar à vontade. Seus dados reais ficam guardados e não aparecem nem mudam.</p>
        <p className="text-sm text-suave">Ao sair, tudo o que foi lançado no teste é apagado. Enquanto estiver no teste, o par não vê você no app.</p>
        <button className="btn-primario" disabled={ocupado} onClick={trocar}>{ocupado ? 'Entrando…' : 'Entrar no modo teste'}</button>
      </>}
      {erro && <p className="text-sm text-red-400">{erro}</p>}
    </section>
  );
}
