import { useAoMudar } from '../lib/eventos';
import { CampoData } from '../components/CampoData';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarCheck, Check, Flag, Lock, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LETRAS_MES, alternarMes, anoInicial, anosDasMetas, balanco, contarMeses, feito, marcado, mesesPerdidos } from '../lib/metas';
import { NOMES_MES } from '../lib/eventos';
import { IconeMetas } from '../components/Icones';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { isoLocal } from '../lib/datas';
import { CAMPOS_CATEGORIA, arvore, type Categoria } from '../lib/categorias';
import { Abas } from '../components/ui';

interface Meta {
  id: string; titulo: string; area: string; categoria_id: string | null; alvo: number | string; atual: number | string;
  unidade: string | null; prazo: string | null; concluida_em: string | null; criado_em: string;
  tipo: 'avulsa' | 'mensal'; meses: number; ano: number | null; encerrada_em: string | null;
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
  const [ano, setAno] = useState<number | null>(null);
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
    setAno((a) => a ?? anoInicial((m.data ?? []) as Meta[], hoje));
  }, [hoje]);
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

  /** mensal: marca ou desmarca um mês; batida quando chega ao alvo */
  function mes(m: Meta, i: number) {
    const meses = alternarMes(m.meses, i), n = contarMeses(meses), ok = n >= num(m.alvo);
    return rodar(async () => await supabase.from('metas').update({ meses, atual: n, concluida_em: ok ? (m.concluida_em ?? new Date().toISOString()) : null }).eq('id', m.id),
      ok && !m.concluida_em ? `Meta batida: ${m.titulo}! 🎉` : undefined);
  }

  const anoAtual = ano ?? Number(hoje.slice(0, 4));
  const doAno = metas.filter((m) => (m.ano ?? Number(m.criado_em.slice(0, 4))) === anoAtual);
  const encerrado = doAno.length > 0 && doAno.every((m) => m.encerrada_em);
  const lista = doAno.filter((m) => (ver === 'feitas') === !!m.concluida_em);
  const anos = anosDasMetas(metas, hoje);
  const bal = balanco(doAno);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Metas</h1>
          <p className="flex items-center gap-1.5 text-sm text-suave mt-1"><Lock size={13} /> Só você vê as suas</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/relatorios?r=metas" className="btn-claro"><CalendarCheck size={16} /> Datas</Link>
          <button className="btn-primario" onClick={() => setNova(!nova)}><Plus size={16} /> Nova meta</button>
        </div>
      </header>
      {msg && <p role="status" className={`text-sm ${msg.erro ? 'text-red-400' : 'text-emerald-400'}`}>{msg.texto}</p>}
      {nova && <FormMeta cats={cats} rodar={rodar} fechar={() => setNova(false)} ano={anoAtual} anos={anos} />}
      {anos.length > 1 && <Abas itens={anos.map((a) => [String(a), String(a)] as const)} atual={String(anoAtual)} mudar={(a) => setAno(Number(a))} />}
      {encerrado ? <Balanco ano={anoAtual} bal={bal} apagar={() => confirm(`Apagar TODAS as metas de ${anoAtual}? Não tem volta.`) && rodar(async () => await supabase.from('metas').delete().in('id', doAno.map((m) => m.id)), `Metas de ${anoAtual} apagadas.`)}
        reabrir={() => rodar(async () => await supabase.from('metas').update({ encerrada_em: null }).in('id', doAno.map((m) => m.id)), `${anoAtual} reaberto.`)} /> : <>
      <Abas itens={[['ativas', `Em andamento (${doAno.filter((m) => !m.concluida_em).length})`], ['feitas', `Batidas (${doAno.filter((m) => m.concluida_em).length})`]] as const} atual={ver} mudar={setVer} />
      {estado === 'carregando' && <div className="card text-suave">Carregando…</div>}
      {estado === 'pronto' && lista.length === 0 && (
        <div className="card text-suave text-sm space-y-1">
          {ver === 'ativas' ? <><p className="text-tinta font-medium">{doAno.length ? 'Todas as metas deste ano foram batidas!' : `Nenhuma meta para ${anoAtual} ainda.`}</p><p>Ex.: "Ler 12 livros" em Leitura, "Juntar R$ 5.000" em Finanças, "Vender 40 bolos" em Vendas Confeitaria.</p></> : <p>Nenhuma meta batida ainda. Bora!</p>}
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        {lista.map((m) => {
          const alvo = num(m.alvo), atual = feito(m), mensal = m.tipo === 'mensal';
          const pct = Math.min(100, Math.round((atual / alvo) * 100));
          const falta = Math.max(0, alvo - atual);
          const d = m.prazo ? diasAte(hoje, m.prazo) : null;
          const un = m.unidade ? ` ${m.unidade}` : '';
          const perdidos = mesesPerdidos(m, hoje);
          if (editando === m.id) return <FormMeta key={m.id} m={m} cats={cats} rodar={rodar} fechar={() => setEditando(null)} ano={anoAtual} anos={anos} />;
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
                  <span><b className="text-xl tabular-nums">{fmt(atual)}</b> <span className="text-suave">de {fmt(alvo)}{mensal ? ' meses' : un}</span></span>
                  <span className="tabular-nums font-semibold">{pct}%</span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className={`h-full rounded-full ${m.concluida_em ? 'bg-emerald-400' : 'bg-destaque'}`} style={{ width: `${Math.max(2, pct)}%` }} />
                </div>
                {!m.concluida_em && <p className="text-xs text-suave mt-1">Falta {fmt(falta)}{mensal ? (falta === 1 ? ' mês' : ' meses') : un}{perdidos.length > 0 && <span className="text-amber-300"> · ficou sem marcar: {perdidos.map((i) => NOMES_MES[i].slice(0, 3)).join(', ')}</span>}</p>}
              </div>
              {mensal ? (
                <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5" role="group" aria-label="Meses">
                  {LETRAS_MES.map((l, i) => { const ok = marcado(m.meses, i); return (
                    <button key={i} type="button" aria-pressed={ok} aria-label={`${NOMES_MES[i]}${ok ? ' (feito)' : ''}`} title={NOMES_MES[i]} onClick={() => void mes(m, i)}
                      className={`h-9 rounded-lg text-sm font-semibold transition-colors ${ok ? 'bg-destaque text-sobre' : perdidos.includes(i) ? 'bg-amber-400/10 text-amber-300' : 'bg-white/[0.06] text-suave hover:text-tinta'}`}>{l}</button>); })}
                </div>
              ) : (
              <div className="flex items-center gap-2">
                <button className="btn-claro px-3" aria-label="Menos 1" onClick={() => void progresso(m, atual - 1)}><Minus size={15} /></button>
                <button className="btn-primario flex-1" onClick={() => void progresso(m, atual + 1)}><Plus size={15} /> 1{un}</button>
                <button className="btn-claro" onClick={() => { const t = prompt(`Quanto somar em "${m.titulo}"? (use - para tirar)`); if (t === null) return; const n = lerNum(t); if (Number.isNaN(n)) return setMsg({ erro: true, texto: 'Número inválido.' }); void progresso(m, atual + n); }}>Somar…</button>
              </div>)}
            </section>
          );
        })}
      </div>
      {doAno.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-white/8 pt-4 text-sm">
          <button className="btn-claro" onClick={() => confirm(`Encerrar ${anoAtual}? As metas ficam guardadas e aparece o que foi batido e o que faltou.`) && rodar(async () => await supabase.from('metas').update({ encerrada_em: new Date().toISOString() }).in('id', doAno.map((m) => m.id)), `${anoAtual} encerrado.`)}>
            <Flag size={15} /> Encerrar {anoAtual}</button>
          <span className="text-suave">{bal.batidas.length} de {doAno.length} batidas até agora</span>
        </div>
      )}
      </>}
    </div>
  );
}

function Balanco({ ano, bal, apagar, reabrir }: { ano: number; bal: { batidas: Meta[]; falharam: Meta[] }; apagar: () => void; reabrir: () => void }) {
  const total = bal.batidas.length + bal.falharam.length;
  const linha = (m: Meta, ok: boolean) => {
    const pct = Math.min(100, Math.round((feito(m) / num(m.alvo)) * 100));
    return (
      <li key={m.id} className="flex items-center gap-3 py-2">
        <span className={`grid place-items-center size-7 shrink-0 rounded-full ${ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>{ok ? <Check size={14} /> : <X size={14} />}</span>
        <span className="flex-1 min-w-0 break-words">{m.titulo}</span>
        <span className="text-xs text-suave tabular-nums">{fmt(feito(m))}/{fmt(num(m.alvo))}{m.tipo === 'mensal' ? ' meses' : m.unidade ? ` ${m.unidade}` : ''} · {pct}%</span>
      </li>
    );
  };
  return (
    <section className="card space-y-4">
      <div>
        <h2 className="text-xl font-bold">Balanço de {ano}</h2>
        <p className="text-sm text-suave">{bal.batidas.length} de {total} metas batidas{total ? ` (${Math.round((bal.batidas.length / total) * 100)}%)` : ''}.</p>
      </div>
      {bal.batidas.length > 0 && <div><p className="rotulo text-emerald-400">Batidas</p><ul className="divide-y divide-white/8">{bal.batidas.map((m) => linha(m, true))}</ul></div>}
      {bal.falharam.length > 0 && <div><p className="rotulo text-red-400">Ficaram faltando</p><ul className="divide-y divide-white/8">{bal.falharam.map((m) => linha(m, false))}</ul></div>}
      <div className="flex flex-wrap gap-3 text-sm">
        <button className="btn-claro" onClick={reabrir}>Reabrir {ano}</button>
        <button className="inline-flex items-center gap-1 text-suave hover:text-red-400" onClick={apagar}><Trash2 size={14} /> Apagar metas de {ano}</button>
      </div>
    </section>
  );
}

function FormMeta({ m, cats, rodar, fechar, ano, anos }: { m?: Meta; cats: Categoria[]; rodar: (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => Promise<boolean>; fechar: () => void; ano: number; anos: number[] }) {
  const [tipo, setTipo] = useState<Meta['tipo']>(m?.tipo ?? 'avulsa');
  const [anoMeta, setAnoMeta] = useState(String(m?.ano ?? ano));
  const [titulo, setTitulo] = useState(m?.titulo ?? '');
  const [area, setArea] = useState(m ? (m.categoria_id ? `cat:${m.categoria_id}` : m.area) : 'Leitura');
  const [alvo, setAlvo] = useState(m ? fmt(num(m.alvo)) : '');
  const [atual, setAtual] = useState(m ? fmt(num(m.atual)) : '0');
  const [unidade, setUnidade] = useState(m?.unidade ?? '');
  const [prazo, setPrazo] = useState(m?.prazo ?? '');
  const [erro, setErro] = useState('');

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const mensal = tipo === 'mensal';
    const a = mensal ? lerNum(alvo || '12') : lerNum(alvo), at = mensal ? contarMeses(m?.meses ?? 0) : lerNum(atual || '0');
    if (!(a > 0)) return setErro('Quanto quer alcançar? Ex.: 12');
    if (mensal && (a > 12 || !Number.isInteger(a))) return setErro('Na meta de todo mês, o alvo é de 1 a 12 meses.');
    if (Number.isNaN(at) || at < 0) return setErro('Progresso inválido.');
    const cat = area.startsWith('cat:') ? cats.find((c) => c.id === area.slice(4)) : undefined;
    const dados = { titulo: titulo.trim(), area: cat?.nome ?? area, categoria_id: cat?.id ?? null, alvo: a, atual: at, unidade: mensal ? null : unidade.trim() || null, prazo: prazo || null, tipo, ano: Number(anoMeta), meses: mensal ? m?.meses ?? 0 : 0,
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
      <Abas itens={[['avulsa', 'Contagem (ex.: ler 4 livros)'], ['mensal', 'Todo mês (marcar cada mês)']] as const} atual={tipo} mudar={(t) => { setTipo(t); if (t === 'mensal' && !alvo) setAlvo('12'); }} />
      <label className="block"><span className="rotulo">Área</span>
        <select className="campo" value={area} onChange={(e) => setArea(e.target.value)}>
          <optgroup label="Áreas da vida">{AREAS.map((a) => <option key={a} value={a}>{a}</option>)}</optgroup>
          <optgroup label="Categorias de gastos">{arvore(cats, 'despesa').map(({ grupo }) => <option key={grupo.id} value={`cat:${grupo.id}`}>{grupo.nome}</option>)}</optgroup>
          <optgroup label="Categorias de entradas">{arvore(cats, 'receita').flatMap(({ grupo, subs }) => [grupo, ...subs]).map((c) => <option key={c.id} value={`cat:${c.id}`}>{c.nome}</option>)}</optgroup>
        </select></label>
      {tipo === 'mensal' ? (
        <label className="block"><span className="rotulo">Bater em quantos meses do ano</span><input className="campo max-w-32" inputMode="numeric" placeholder="12" value={alvo} onChange={(e) => setAlvo(e.target.value)} /></label>
      ) : (
      <div className="grid grid-cols-3 gap-2">
        <label className="block"><span className="rotulo">Alvo</span><input className="campo" inputMode="decimal" placeholder="12" value={alvo} onChange={(e) => setAlvo(e.target.value)} required /></label>
        <label className="block"><span className="rotulo">Já tenho</span><input className="campo" inputMode="decimal" value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
        <label className="block"><span className="rotulo">Unidade</span><input className="campo" placeholder="livros" value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={20} /></label>
      </div>)}
      <label className="block"><span className="rotulo">Ano da meta</span>
        <select className="campo max-w-32" value={anoMeta} onChange={(e) => setAnoMeta(e.target.value)}>{[...new Set([...anos, Number(anoMeta), anos[anos.length - 1] + 1])].sort().map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
      <label className="block"><span className="rotulo">Prazo (opcional)</span><CampoData valor={prazo} mudar={(v) => setPrazo(v)} /></label>
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}
