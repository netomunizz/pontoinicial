import { useAoMudar } from '../lib/eventos';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ChevronDown, Clock, Lock, Pencil, Play, Plus, Square, Trash2, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { diasEntre, inicioSemana, isoLocal, somarDias } from '../lib/datas';
import { Marcar, dataCurta } from '../components/ui';
import { NomeEditavel } from '../components/Linha';

interface Materia { id: string; user_id: string; nome: string; ativo: boolean; compartilhada: boolean }
interface Assunto { id: string; user_id: string; materia_id: string; nome: string; estudado_em: string | null; ordem: number }
interface Sessao { id: string; user_id: string; materia_id: string; assunto_id: string | null; dia: string; minutos: number | null; inicio: string | null }

export function Estudos() {
  const { sessao, membros } = useSessao();
  const uid = sessao!.user.id;
  const hoje = isoLocal();
  const semana = inicioSemana(hoje);
  const [quem, setQuem] = useState(uid);
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [assuntos, setAssuntos] = useState<Assunto[]>([]);
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [novaMat, setNovaMat] = useState('');
  const [dosDois, setDosDois] = useState(false);
  const souEu = quem === uid;

  const carregar = useCallback(async () => {
    const [m, a, s] = await Promise.all([
      supabase.from('study_subjects').select('*').order('criado_em'),
      supabase.from('study_topics').select('*').order('ordem').order('criado_em'),
      supabase.from('study_sessions').select('*').or(`dia.gte.${somarDias(hoje, -60)},minutos.is.null`).order('dia', { ascending: false }),
    ]);
    const e = m.error ?? a.error ?? s.error;
    if (e) return setErro(mensagemErro(e));
    setMaterias(m.data ?? []); setAssuntos(a.data ?? []); setSessoes(s.data ?? []); setErro('');
  }, [hoje]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>) {
    const { error } = await fn();
    if (error) setErro(mensagemErro(error)); else await carregar();
  }

  // matérias da pessoa + as dos dois
  const ativas = materias.filter((m) => m.ativo);
  const minhas = ativas.filter((m) => m.user_id === quem || m.compartilhada);
  const arquivadas = materias.filter((m) => !m.ativo && (m.user_id === uid || m.compartilhada));
  const aberta_ = sessoes.find((s) => s.user_id === uid && s.minutos === null) ?? null;
  const meusSess = sessoes.filter((s) => s.user_id === quem && s.minutos !== null);
  const estudouHoje = meusSess.some((s) => s.dia === hoje);
  const minSemana = meusSess.filter((s) => s.dia >= semana).reduce((t, s) => t + (s.minutos ?? 0), 0);
  const diasSemana = useMemo(() => diasEntre(semana, somarDias(semana, 6)), [semana]);

  async function criarMateria(e: FormEvent) {
    e.preventDefault();
    if (!novaMat.trim()) return;
    await rodar(async () => await supabase.from('study_subjects').insert({ nome: novaMat.trim(), compartilhada: dosDois }));
    setNovaMat(''); setDosDois(false);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Estudos</h1></div>
        <div className="flex rounded-full bg-black/40 border border-white/10 p-1 gap-1 text-sm">
          {membros.map((m) => (
            <button key={m.id} onClick={() => setQuem(m.id)} className={`px-4 py-1.5 rounded-full ${quem === m.id ? 'bg-destaque text-sobre' : 'text-suave'}`}>{m.id === uid ? 'Meus' : `De ${m.nome}`}</button>
          ))}
        </div>
      </header>

      <section className="card grid sm:grid-cols-[auto_1fr] gap-5 items-center">
        <div className={`grid place-items-center size-20 rounded-full border-4 whitespace-pre-line ${estudouHoje ? 'border-emerald-400 text-emerald-400' : 'border-white/15 text-suave'}`}>
          <span className="text-xs font-semibold text-center leading-tight">{estudouHoje ? 'Estudou\nhoje' : 'Ainda\nnão'}</span>
        </div>
        <div className="space-y-2">
          <p className="font-semibold">{estudouHoje ? (souEu ? 'Você já estudou hoje. Mandou bem!' : 'Estudou hoje.') : (souEu ? 'Você ainda não estudou hoje.' : 'Ainda não estudou hoje.')}</p>
          <p className="text-sm text-suave">{Math.floor(minSemana / 60)}h{String(minSemana % 60).padStart(2, '0')} nesta semana</p>
          <div className="flex gap-1.5">
            {diasSemana.map((d, i) => {
              const fez = meusSess.some((s) => s.dia === d);
              return <span key={d} title={d} className={`grid place-items-center size-8 rounded-lg text-[11px] ${d > hoje ? 'bg-white/[0.03] text-suave/40' : fez ? 'bg-destaque text-sobre' : 'bg-vazio text-suave'}`}>{['S', 'T', 'Q', 'Q', 'S', 'S', 'D'][i]}</span>;
            })}
          </div>
        </div>
      </section>

      {souEu && <Cronometro materias={ativas.filter((m) => m.user_id === uid || m.compartilhada)} assuntos={assuntos} aberta={aberta_} hoje={hoje} onFeito={carregar} setErro={setErro} />}
      {erro && <p className="text-sm text-red-400">{erro}</p>}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-lg">Matérias</h2></div>
        {souEu && (
          <form onSubmit={criarMateria} className="flex flex-wrap gap-2 max-w-2xl">
            <input className="campo flex-1 min-w-48" placeholder="Nova matéria (ex.: Inglês)" value={novaMat} onChange={(e) => setNovaMat(e.target.value)} maxLength={60} />
            <div className="flex rounded-full bg-black/40 border border-white/10 p-1 gap-1 text-sm" role="group" aria-label="De quem é a matéria">
              {([[false, 'Só minha', Lock], [true, 'Dos dois', Users]] as const).map(([v, r, Icone]) => (
                <button type="button" key={r} aria-pressed={dosDois === v} onClick={() => setDosDois(v)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full ${dosDois === v ? 'bg-destaque text-sobre' : 'text-suave'}`}><Icone size={13} /> {r}</button>
              ))}
            </div>
            <button className="btn-primario shrink-0"><Plus size={16} /> Adicionar</button>
          </form>
        )}
        {minhas.length === 0 && <div className="card text-suave">{souEu ? 'Cadastre sua primeira matéria. Depois, os assuntos dela.' : 'Nenhuma matéria cadastrada.'}</div>}
        <div className="grid md:grid-cols-2 gap-3 items-start">
          {minhas.map((m) => {
            const as = assuntos.filter((a) => a.materia_id === m.id);
            const feitos = as.filter((a) => a.estudado_em).length;
            const minM = meusSess.filter((s) => s.materia_id === m.id && s.dia >= semana).reduce((t, s) => t + (s.minutos ?? 0), 0);
            const ultima = meusSess.find((s) => s.materia_id === m.id)?.dia;
            const aberto = aberta === m.id;
            return (
              <section key={m.id} className="card space-y-3">
                <button className="w-full flex items-center justify-between gap-3 text-left" onClick={() => setAberta(aberto ? null : m.id)} aria-expanded={aberto}>
                  <div className="min-w-0">
                    <p className="font-semibold truncate flex items-center gap-2">{m.nome}{m.compartilhada && <span className="chip bg-apoio/12 text-apoio"><Users size={11} /> Dos dois</span>}</p>
                    <p className="text-xs text-suave">{feitos}/{as.length} assuntos estudados · {minM} min na semana{ultima && ` · último ${dataCurta(ultima)}`}</p>
                  </div>
                  <ChevronDown size={18} className={`text-suave transition ${aberto ? 'rotate-180' : ''}`} />
                </button>
                <div className="h-1.5 rounded-full bg-vazio overflow-hidden"><div className="h-full bg-destaque-forte" style={{ width: `${as.length ? (feitos / as.length) * 100 : 0}%` }} /></div>
                {aberto && <Assuntos materia={m} lista={as} souEu={m.user_id === uid || m.compartilhada} rodar={rodar} hoje={hoje} />}
              </section>
            );
          })}
        </div>
        {souEu && arquivadas.length > 0 && (
          <details className="card">
            <summary className="cursor-pointer text-sm text-suave">Matérias arquivadas ({arquivadas.length})</summary>
            <ul className="divide-y divide-white/8 mt-2">{arquivadas.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 break-words">{m.nome}</span>
                <button className="btn-claro px-3 py-1.5 text-sm shrink-0" onClick={() => void rodar(async () => await supabase.from('study_subjects').update({ ativo: true }).eq('id', m.id))}>Reativar</button></li>))}</ul>
          </details>
        )}
      </section>
      {meusSess.length > 0 && <Feitos lista={meusSess} materias={materias} souEu={souEu} rodar={rodar} />}
    </div>
  );
}

/** Estudos já registrados: corrige o tempo ou apaga o que foi lançado errado. */
function Feitos({ lista, materias, souEu, rodar }: { lista: Sessao[]; materias: Materia[]; souEu: boolean; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void> }) {
  const [todos, setTodos] = useState(false);
  async function mudar(s: Sessao) {
    const t = prompt('Quantos minutos foram?', String(s.minutos ?? ''));
    if (t === null) return;
    const n = Number(t.trim());
    if (!Number.isInteger(n) || n < 1 || n > 1440) return alert('Escreva os minutos, de 1 a 1440.');
    await rodar(async () => await supabase.from('study_sessions').update({ minutos: n }).eq('id', s.id));
  }
  return (
    <section className="card">
      <h2 className="font-bold text-lg">Estudos registrados</h2>
      <ul className="divide-y divide-white/8 mt-1">
        {(todos ? lista : lista.slice(0, 5)).map((s) => {
          const nome = materias.find((m) => m.id === s.materia_id)?.nome ?? 'Matéria';
          return (
            <li key={s.id} className="flex items-center gap-2 py-2">
              <div className="flex-1 min-w-0"><p className="break-words leading-snug">{nome}</p><p className="text-xs text-suave">{dataCurta(s.dia)} · {s.minutos} min</p></div>
              {souEu && <>
                <button className="p-1.5 text-suave hover:text-tinta" aria-label={`Editar tempo de ${nome}`} onClick={() => void mudar(s)}><Pencil size={15} /></button>
                <button className="p-1.5 text-suave hover:text-red-400" aria-label={`Apagar estudo de ${nome}`} onClick={() => confirm(`Apagar ${s.minutos} min de "${nome}"?`) && void rodar(async () => await supabase.from('study_sessions').delete().eq('id', s.id))}><Trash2 size={15} /></button>
              </>}
            </li>
          );
        })}
      </ul>
      {lista.length > 5 && <button className="mt-1 py-1 text-sm text-suave" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver todos dos últimos 60 dias (${lista.length})`}</button>}
    </section>
  );
}

function Assuntos({ materia, lista, souEu, rodar, hoje }: { materia: Materia; lista: Assunto[]; souEu: boolean; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void>; hoje: string }) {
  const [novo, setNovo] = useState('');
  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!novo.trim()) return;
    await rodar(async () => await supabase.from('study_topics').insert({ materia_id: materia.id, nome: novo.trim(), ordem: lista.length + 1 }));
    setNovo('');
  }
  return (
    <div className="space-y-2">
      {lista.length === 0 && <p className="text-sm text-suave">Nenhum assunto ainda.</p>}
      <ul className="divide-y divide-white/8">
        {lista.map((a) => (
          <li key={a.id} className="flex items-center gap-3 py-2">
            <Marcar feito={!!a.estudado_em} disabled={!souEu} rotulo={a.estudado_em ? 'Desmarcar estudado' : 'Marcar como estudado'}
              onClick={() => void rodar(async () => await supabase.from('study_topics').update({ estudado_em: a.estudado_em ? null : hoje }).eq('id', a.id))} />
            <NomeEditavel nome={a.nome} max={120} pode={souEu} salvar={(n) => rodar(async () => await supabase.from('study_topics').update({ nome: n }).eq('id', a.id))}>
              <span className={`flex-1 min-w-0 break-words text-sm ${a.estudado_em ? 'text-suave line-through' : ''}`}>{a.nome}</span></NomeEditavel>
            {a.estudado_em && <span className="text-xs text-suave">{dataCurta(a.estudado_em)}</span>}
            {souEu && <button aria-label={`Apagar ${a.nome}`} className="text-suave/40 hover:text-red-400" onClick={() => confirm(`Apagar o assunto "${a.nome}"?`) && rodar(async () => await supabase.from('study_topics').delete().eq('id', a.id))}><Trash2 size={14} /></button>}
          </li>
        ))}
      </ul>
      {souEu && (
        <form onSubmit={criar} className="flex gap-2">
          <input className="campo py-2 text-sm" placeholder="Novo assunto" value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={120} />
          <button className="btn-claro shrink-0 px-3"><Plus size={15} /></button>
        </form>
      )}
      {souEu && (
        <div className="flex items-center gap-1 text-sm text-suave"><NomeEditavel nome={materia.nome} salvar={(n) => rodar(async () => await supabase.from('study_subjects').update({ nome: n }).eq('id', materia.id))}><span>Mudar o nome da matéria</span></NomeEditavel></div>
      )}
      {souEu && (
        <button className="text-xs text-suave/70 hover:text-red-400" onClick={() => confirm(`Arquivar a matéria "${materia.nome}"? Ela some da lista, o histórico fica.`) &&
          rodar(async () => await supabase.from('study_subjects').update({ ativo: false }).eq('id', materia.id))}>Arquivar matéria</button>
      )}
    </div>
  );
}

function Cronometro({ materias, assuntos, aberta, hoje, onFeito, setErro }: {
  materias: Materia[]; assuntos: Assunto[]; aberta: Sessao | null; hoje: string; onFeito: () => Promise<void>; setErro: (s: string) => void;
}) {
  const [mat, setMat] = useState(''); const [ass, setAss] = useState(''); const [min, setMin] = useState(''); const [ok, setOk] = useState('');
  const [manual, setManual] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!aberta) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [aberta]);
  const materia = mat || materias[0]?.id || '';
  if (materias.length === 0) return null;

  const segundos = aberta?.inicio ? Math.max(0, Math.floor((agora - new Date(aberta.inicio).getTime()) / 1000)) : 0;
  const relogio = `${String(Math.floor(segundos / 3600)).padStart(2, '0')}:${String(Math.floor((segundos % 3600) / 60)).padStart(2, '0')}:${String(segundos % 60).padStart(2, '0')}`;

  async function comecar() {
    setOk(''); setErro('');
    const { error } = await supabase.from('study_sessions').insert({ materia_id: materia, assunto_id: ass || null, dia: hoje, inicio: new Date().toISOString() });
    if (error) return setErro(mensagemErro(error));
    setAgora(Date.now()); await onFeito();
  }
  async function terminar() {
    if (!aberta) return;
    const minutos = Math.min(1440, Math.max(1, Math.round(segundos / 60)));
    const { error } = await supabase.from('study_sessions').update({ minutos }).eq('id', aberta.id);
    if (error) return setErro(mensagemErro(error));
    if (aberta.assunto_id) await supabase.from('study_topics').update({ estudado_em: hoje }).eq('id', aberta.assunto_id);
    setOk(`Estudo concluído: ${minutos} min.`); setErro(''); await onFeito();
  }
  async function descartar() {
    if (!aberta || !confirm('Descartar este estudo sem salvar o tempo?')) return;
    const { error } = await supabase.from('study_sessions').delete().eq('id', aberta.id);
    if (error) return setErro(mensagemErro(error));
    await onFeito();
  }
  async function salvarManual(e: FormEvent) {
    e.preventDefault(); setOk('');
    const n = Number(min);
    if (!(n >= 1 && n <= 1440)) return setErro('Informe os minutos estudados.');
    const { error } = await supabase.from('study_sessions').insert({ materia_id: materia, assunto_id: ass || null, dia: hoje, minutos: n });
    if (error) return setErro(mensagemErro(error));
    if (ass) await supabase.from('study_topics').update({ estudado_em: hoje }).eq('id', ass);
    setMin(''); setAss(''); setManual(false); setOk('Estudo registrado!'); setErro(''); await onFeito();
  }

  if (aberta) {
    const m = materias.find((x) => x.id === aberta.materia_id);
    const a = assuntos.find((x) => x.id === aberta.assunto_id);
    return (
      <section className="card flex flex-wrap items-center justify-between gap-4 border-destaque/40">
        <div>
          <p className="rotulo mb-0 flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-400 animate-pulse" /> Estudando agora</p>
          <p className="font-semibold text-lg">{m?.nome ?? 'Matéria'}{a && <span className="text-suave font-normal"> · {a.nome}</span>}</p>
          <p className="text-4xl font-bold tabular-nums tracking-tight mt-1" aria-live="off">{relogio}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-primario px-6" onClick={terminar}><Square size={15} /> Terminar</button>
          <button className="btn-claro" onClick={descartar}>Descartar</button>
        </div>
      </section>
    );
  }
  return (
    <section className="card space-y-3">
      <h2 className="font-bold text-lg flex items-center gap-2"><Clock size={16} className="text-apoio" /> Vou estudar</h2>
      <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2">
        <select className="campo" value={materia} onChange={(e) => { setMat(e.target.value); setAss(''); }} aria-label="Matéria">
          {materias.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
        <select className="campo" value={ass} onChange={(e) => setAss(e.target.value)} aria-label="Assunto">
          <option value="">Assunto (opcional)</option>
          {assuntos.filter((a) => a.materia_id === materia).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <button className="btn-primario px-6" onClick={comecar}><Play size={15} /> Começar</button>
      </div>
      <p className="text-xs text-suave">O tempo começa a contar e continua mesmo se fechar o app. Ao terminar, o estudo é registrado.</p>
      {!manual ? (
        <button className="text-xs text-suave hover:text-tinta underline underline-offset-4" onClick={() => setManual(true)}>Esqueceu de cronometrar? Informe os minutos</button>
      ) : (
        <form onSubmit={salvarManual} className="flex flex-wrap gap-2 items-center">
          <input className="campo w-28" type="number" min={1} max={1440} placeholder="Minutos" value={min} onChange={(e) => setMin(e.target.value)} autoFocus />
          {[15, 30, 45, 60].map((n) => <button type="button" key={n} className="chip bg-white/5 text-suave hover:text-tinta px-3 py-1" onClick={() => setMin(String(n))}>{n} min</button>)}
          <button className="btn-claro">Registrar</button>
        </form>
      )}
      {ok && <p className="text-sm text-emerald-400">{ok}</p>}
    </section>
  );
}
