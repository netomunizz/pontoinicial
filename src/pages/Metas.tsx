import { useAoMudar } from '../lib/eventos';
import { CampoData } from '../components/CampoData';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Lock, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { IconeMetas } from '../components/Icones';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { isoLocal } from '../lib/datas';
import { CAMPOS_CATEGORIA, arvore, type Categoria } from '../lib/categorias';
import { Abas } from '../components/ui';

interface Meta {
  id: string; titulo: string; area: string; categoria_id: string | null; alvo: number | string; atual: number | string;
  unidade: string | null; prazo: string | null; concluida_em: string | null; criado_em: string;
}

/** Áreas da vida (além das categorias de gastos e entradas que já existem no app). */
const AREAS = ['Saúde e corpo', 'Treino', 'Alimentação', 'Estudos e educação', 'Leitura', 'Finanças', 'Carreira', 'Casal', 'Casa', 'Pessoal', 'Espiritual'];

const num = (v: number | string) => Number(v);
const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const lerNum = (t: string) => { const n = Number(t.trim().replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

function diasAte(de: string, ate: string) {
  return Math.round((new Date(`${ate}T12:00:00`).getTime() - new Date(`${de}T12:00:00`).getTime()) / 86400000);
}

export function Metas() {
  const hoje = isoLocal();
  const [metas, setMetas] = useState<Meta[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [ver, setVer] = useState<'ativas' | 'feitas'>('ativas');
  const [nova, setNova] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ erro: boolean; texto: string } | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'pronto'>('carregando');

  const carregar = useCallback(async () => {
    const [m, c] = await Promise.all([
      supabase.from('metas').select('*').order('criado_em', { ascending: false }),
      supabase.from('categories').select(CAMPOS_CATEGORIA).order('nome'),
    ]);
    if (m.error || c.error) { setMsg({ erro: true, texto: mensagemErro(m.error ?? c.error) }); return; }
    setMetas(m.data ?? []); setCats(c.data ?? []); setEstado('pronto');
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>, ok?: string) {
    setMsg(null);
    const { error } = await fn();
    if (error) { setMsg({ erro: true, texto: mensagemErro(error) }); return false; }
    if (ok) setMsg({ erro: false, texto: ok });
    await carregar(); return true;
  }

  /** muda o progresso; ao bater o alvo marca como concluída (e desmarca se voltar) */
  function progresso(m: Meta, novo: number) {
    const atual = Math.max(0, Math.round(novo * 100) / 100);
    const feita = atual >= num(m.alvo);
    return rodar(async () => await supabase.from('metas').update({ atual, concluida_em: feita ? (m.concluida_em ?? new Date().toISOString()) : null }).eq('id', m.id),
      feita && !m.concluida_em ? `Meta batida: ${m.titulo}! 🎉` : undefined);
  }

  const lista = metas.filter((m) => (ver === 'feitas') === !!m.concluida_em);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Metas</h1>
          <p className="flex items-center gap-1.5 text-sm text-suave mt-1"><Lock size={13} /> Só você vê as suas</p>
        </div>
        <button className="btn-primario" onClick={() => setNova(!nova)}><Plus size={16} /> Nova meta</button>
      </header>
      {msg && <p role="status" className={`text-sm ${msg.erro ? 'text-red-400' : 'text-emerald-400'}`}>{msg.texto}</p>}
      {nova && <FormMeta cats={cats} rodar={rodar} fechar={() => setNova(false)} />}
      <Abas itens={[['ativas', `Em andamento (${metas.filter((m) => !m.concluida_em).length})`], ['feitas', `Batidas (${metas.filter((m) => m.concluida_em).length})`]] as const} atual={ver} mudar={setVer} />
      {estado === 'carregando' && <div className="card text-suave">Carregando…</div>}
      {estado === 'pronto' && lista.length === 0 && (
        <div className="card text-suave text-sm space-y-1">
          {ver === 'ativas' ? <><p className="text-tinta font-medium">Nenhuma meta ainda.</p><p>Ex.: "Ler 12 livros" em Leitura, "Juntar R$ 5.000" em Finanças, "Vender 40 bolos" em Vendas Confeitaria.</p></> : <p>Nenhuma meta batida ainda. Bora!</p>}
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        {lista.map((m) => {
          const alvo = num(m.alvo), atual = num(m.atual);
          const pct = Math.min(100, Math.round((atual / alvo) * 100));
          const falta = Math.max(0, alvo - atual);
          const d = m.prazo ? diasAte(hoje, m.prazo) : null;
          const un = m.unidade ? ` ${m.unidade}` : '';
          if (editando === m.id) return <FormMeta key={m.id} m={m} cats={cats} rodar={rodar} fechar={() => setEditando(null)} />;
          return (
            <section key={m.id} className="card space-y-3">
              <div className="flex items-start gap-3">
                <span className={`grid place-items-center size-10 shrink-0 rounded-2xl ${m.concluida_em ? 'bg-emerald-500/15 text-emerald-400' : 'bg-destaque/15 text-destaque-forte'}`}>
                  {m.concluida_em ? <Check size={18} /> : <IconeMetas size={18} />}
                </span>
                <div className="flex-1 min-w-0">
                  <h2 className="font-bold text-lg leading-snug">{m.titulo}</h2>
                  <p className="text-xs text-suave">{m.area}{d !== null && !m.concluida_em && <> · {d < 0 ? <span className="text-red-400">prazo passou há {-d} {-d === 1 ? 'dia' : 'dias'}</span> : d === 0 ? 'prazo é hoje' : `faltam ${d} ${d === 1 ? 'dia' : 'dias'}`}</>}</p>
                </div>
                <button className="text-suave/60 hover:text-destaque p-1" aria-label="Editar meta" onClick={() => setEditando(m.id)}><Pencil size={15} /></button>
                <button className="text-suave/60 hover:text-red-400 p-1" aria-label="Apagar meta"
                  onClick={() => confirm(`Apagar a meta "${m.titulo}"?`) && rodar(async () => await supabase.from('metas').delete().eq('id', m.id), 'Meta apagada.')}><Trash2 size={15} /></button>
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span><b className="text-xl tabular-nums">{fmt(atual)}</b> <span className="text-suave">de {fmt(alvo)}{un}</span></span>
                  <span className="tabular-nums font-semibold">{pct}%</span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className={`h-full rounded-full ${m.concluida_em ? 'bg-emerald-400' : 'bg-destaque'}`} style={{ width: `${Math.max(2, pct)}%` }} />
                </div>
                {!m.concluida_em && <p className="text-xs text-suave mt-1">Falta {fmt(falta)}{un}</p>}
              </div>
              <div className="flex items-center gap-2">
                <button className="btn-claro px-3" aria-label="Menos 1" onClick={() => void progresso(m, atual - 1)}><Minus size={15} /></button>
                <button className="btn-primario flex-1" onClick={() => void progresso(m, atual + 1)}><Plus size={15} /> 1{un}</button>
                <button className="btn-claro" onClick={() => { const t = prompt(`Quanto somar em "${m.titulo}"? (use - para tirar)`); if (t === null) return; const n = lerNum(t); if (Number.isNaN(n)) return setMsg({ erro: true, texto: 'Número inválido.' }); void progresso(m, atual + n); }}>Somar…</button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function FormMeta({ m, cats, rodar, fechar }: { m?: Meta; cats: Categoria[]; rodar: (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => Promise<boolean>; fechar: () => void }) {
  const [titulo, setTitulo] = useState(m?.titulo ?? '');
  const [area, setArea] = useState(m ? (m.categoria_id ? `cat:${m.categoria_id}` : m.area) : 'Leitura');
  const [alvo, setAlvo] = useState(m ? fmt(num(m.alvo)) : '');
  const [atual, setAtual] = useState(m ? fmt(num(m.atual)) : '0');
  const [unidade, setUnidade] = useState(m?.unidade ?? '');
  const [prazo, setPrazo] = useState(m?.prazo ?? '');
  const [erro, setErro] = useState('');

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const a = lerNum(alvo), at = lerNum(atual || '0');
    if (!(a > 0)) return setErro('Quanto quer alcançar? Ex.: 12');
    if (Number.isNaN(at) || at < 0) return setErro('Progresso inválido.');
    const cat = area.startsWith('cat:') ? cats.find((c) => c.id === area.slice(4)) : undefined;
    const dados = { titulo: titulo.trim(), area: cat?.nome ?? area, categoria_id: cat?.id ?? null, alvo: a, atual: at, unidade: unidade.trim() || null, prazo: prazo || null,
      concluida_em: at >= a ? (m?.concluida_em ?? new Date().toISOString()) : null };
    const ok = m ? await rodar(async () => await supabase.from('metas').update(dados).eq('id', m.id), 'Meta atualizada.')
      : await rodar(async () => await supabase.from('metas').insert(dados), 'Meta criada.');
    if (ok) fechar();
  }

  return (
    <form onSubmit={salvar} className="card space-y-3 md:col-span-2 max-w-xl">
      <div className="flex items-center justify-between"><h2 className="font-bold text-lg">{m ? 'Editar meta' : 'Nova meta'}</h2>
        <button type="button" className="text-suave hover:text-tinta" aria-label="Fechar" onClick={fechar}><X size={18} /></button></div>
      <input className="campo" placeholder="O que quer alcançar? Ex.: Ler livros" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} required autoFocus />
      <label className="block"><span className="rotulo">Área</span>
        <select className="campo" value={area} onChange={(e) => setArea(e.target.value)}>
          <optgroup label="Áreas da vida">{AREAS.map((a) => <option key={a} value={a}>{a}</option>)}</optgroup>
          <optgroup label="Categorias de gastos">{arvore(cats, 'despesa').map(({ grupo }) => <option key={grupo.id} value={`cat:${grupo.id}`}>{grupo.nome}</option>)}</optgroup>
          <optgroup label="Categorias de entradas">{arvore(cats, 'receita').flatMap(({ grupo, subs }) => [grupo, ...subs]).map((c) => <option key={c.id} value={`cat:${c.id}`}>{c.nome}</option>)}</optgroup>
        </select></label>
      <div className="grid grid-cols-3 gap-2">
        <label className="block"><span className="rotulo">Alvo</span><input className="campo" inputMode="decimal" placeholder="12" value={alvo} onChange={(e) => setAlvo(e.target.value)} required /></label>
        <label className="block"><span className="rotulo">Já tenho</span><input className="campo" inputMode="decimal" value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
        <label className="block"><span className="rotulo">Unidade</span><input className="campo" placeholder="livros" value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={20} /></label>
      </div>
      <label className="block"><span className="rotulo">Prazo (opcional)</span><CampoData valor={prazo} mudar={(v) => setPrazo(v)} /></label>
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}
