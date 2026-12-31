import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Flag, Minus, Pause, Play, Plus, SkipForward, Undo2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { evolucao, fmtCarga, lerPeso, passo, proximo, relogio, type Unidade } from '../lib/treino';

export interface ExTreino { id: string; nome: string; series: number | null; repeticoes: string | null; unidade: Unidade }
export interface CargaTreino { nome: string; dia: string; carga_kg: number | string; unidade?: string }
interface Sessao { feitos: string[]; series?: Record<string, number> | null }

const CHAVE_DESCANSO = 'vida-descanso';

/** Tela cheia para usar na academia: um exercício por vez, série feita, descanso contando sozinho. */
export function ModoTreino({ treino, exercicios, cargas, hoje, sessao, fechar, aoMudar }: {
  treino: { id: string; nome: string }; exercicios: ExTreino[]; cargas: CargaTreino[]; hoje: string; sessao?: Sessao;
  fechar: () => void; aoMudar: () => Promise<void>;
}) {
  const ids = exercicios.map((x) => x.id);
  const chaveInicio = `vida-treino-${treino.id}-${hoje}`;
  const [series, setSeries] = useState<Record<string, number>>(sessao?.series ?? {});
  const [feitos, setFeitos] = useState<Set<string>>(new Set(sessao?.feitos ?? []));
  const [atual, setAtual] = useState(() => Math.max(0, proximo(ids, new Set(sessao?.feitos ?? []), 0)));
  const [unidades, setUnidades] = useState<Record<string, Unidade>>(() => Object.fromEntries(exercicios.map((x) => [x.id, x.unidade])));
  const [pesos, setPesos] = useState<Record<string, string>>(() => Object.fromEntries(exercicios.map((x) => {
    const h = cargas.find((c) => c.nome === x.nome && c.dia === hoje);
    return [x.id, h ? String(Number(h.carga_kg)).replace('.', ',') : ''];
  })));
  const [segDescanso, setSegDescanso] = useState(() => Number(localStorage.getItem(CHAVE_DESCANSO)) || 90);
  const [descansoAte, setDescansoAte] = useState<number | null>(null);
  const [pausado, setPausado] = useState<number | null>(null); // segundos que faltavam quando pausou
  const [agora, setAgora] = useState(Date.now());
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [fim, setFim] = useState<number | null>(null);
  const [checkin, setCheckin] = useState('');
  // começou = tocou em "Iniciar treino" (ou já tinha série feita hoje)
  const [inicio, setInicio] = useState<number | null>(() => Number(localStorage.getItem(chaveInicio)) || (Object.values(sessao?.series ?? {}).some((n) => n > 0) ? Date.now() : null));
  const ultimo = useRef<string | null>(null);
  const som = useRef<AudioContext | null>(null);

  // tela acesa enquanto treina
  useEffect(() => {
    let trava: { release: () => Promise<void> } | null = null;
    const pedir = async () => { try { trava = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* sem suporte */ } };
    const voltar = () => { if (document.visibilityState === 'visible') void pedir(); };
    void pedir();
    document.addEventListener('visibilitychange', voltar);
    return () => { document.removeEventListener('visibilitychange', voltar); void trava?.release().catch(() => {}); };
  }, []);

  // relógio: tempo de treino e descanso (conta pelo horário: continua certo com a tela bloqueada)
  useEffect(() => {
    if (!inicio || fim) return;
    const t = setInterval(() => {
      const n = Date.now(); setAgora(n);
      if (descansoAte && n >= descansoAte) { setDescansoAte(null); avisar(); }
    }, descansoAte ? 250 : 1000);
    return () => clearInterval(t);
  }, [inicio, fim, descansoAte]); // eslint-disable-line react-hooks/exhaustive-deps

  function avisar() {
    try { navigator.vibrate?.([300, 150, 300]); } catch { /* sem vibração */ }
    const ctx = som.current;
    if (!ctx) return;
    [0, 0.35].forEach((d) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.2;
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.2);
    });
  }
  function ligarSom() {
    if (!som.current) { try { som.current = new AudioContext(); } catch { /* sem som */ } }
    void som.current?.resume();
  }

  const ex = exercicios[atual];
  const un = ex ? unidades[ex.id] : 'kg';
  const total = ex?.series ?? 3;
  const feitas = ex ? series[ex.id] ?? 0 : 0;
  const anterior = ex ? cargas.filter((c) => c.nome === ex.nome && c.dia < hoje).sort((a, b) => b.dia.localeCompare(a.dia))[0] : undefined;
  const descansando = descansoAte !== null || pausado !== null;
  const restante = pausado ?? (descansoAte ? Math.max(0, Math.ceil((descansoAte - agora) / 1000)) : 0);
  const decorrido = inicio ? Math.max(0, Math.floor(((fim ?? agora) - inicio) / 1000)) : 0;
  const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const duracao = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : relogio(s));

  function iniciar() {
    ligarSom();
    const t = Date.now();
    localStorage.setItem(chaveInicio, String(t));
    setInicio(t); setAgora(t);
  }

  async function gravarSessao(s: Record<string, number>, f: Set<string>) {
    const concluido = ids.length > 0 && ids.every((i) => f.has(i));
    const { error } = await supabase.from('workout_sessions').upsert({ ficha_id: treino.id, dia: hoje, feitos: [...f], series: s, concluido, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id,ficha_id,dia' });
    if (error) setErro(mensagemErro(error));
    return !error;
  }

  async function serieFeita() {
    if (!ex) return;
    ligarSom();
    setErro('');
    const p = lerPeso(pesos[ex.id] ?? '');
    if (p !== null) {
      const { error } = await supabase.from('exercise_loads').upsert({ nome: ex.nome, dia: hoje, carga_kg: p, unidade: un }, { onConflict: 'household_id,user_id,nome,dia' });
      if (error) return setErro(mensagemErro(error));
    }
    const n = feitas + 1;
    const s = { ...series, [ex.id]: n };
    const f = new Set(feitos);
    ultimo.current = ex.id;
    let msg = `Série ${n} de ${total} feita`;
    if (n >= total) {
      f.add(ex.id);
      msg = `${ex.nome} concluído. ${evolucao(p, anterior && { valor: Number(anterior.carga_kg), unidade: anterior.unidade ?? 'kg' }, un).texto}`;
    }
    setSeries(s); setFeitos(f);
    if (!(await gravarSessao(s, f))) return;
    const prox = n >= total ? proximo(ids, f, atual + 1) : atual;
    if (prox === -1) { await concluir(); return; }
    setAtual(prox);
    setAviso(msg);
    setPausado(null); setDescansoAte(Date.now() + segDescanso * 1000); setAgora(Date.now());
    void aoMudar();
  }

  async function concluir() {
    const t = Date.now();
    setDescansoAte(null); setPausado(null); setFim(t); setAgora(t);
    const min = inicio ? Math.round((t - inicio) / 60000) : 0;
    const { error } = await supabase.from('daily_checkins').upsert({ dia: hoje, treino: true, treino_tipo: treino.nome.slice(0, 40), ...(min >= 5 && min <= 600 ? { treino_min: min } : {}) }, { onConflict: 'household_id,user_id,dia' });
    setCheckin(error ? 'Não consegui marcar no check-in: marque lá depois.' : `Marquei no check-in: treino feito${min >= 5 && min <= 600 ? `, ${min} min` : ''}.`);
    localStorage.removeItem(chaveInicio);
    void aoMudar();
  }

  function finalizar() {
    const faltam = ids.filter((i) => !feitos.has(i)).length;
    if (faltam && !confirm(`Ainda ${faltam === 1 ? 'falta 1 exercício' : `faltam ${faltam} exercícios`}. Terminar o treino assim mesmo?`)) return;
    void concluir();
  }

  async function desfazer() {
    const id = ultimo.current ?? ex?.id;
    if (!id || !(series[id] > 0)) return;
    const s = { ...series, [id]: series[id] - 1 };
    const f = new Set(feitos); f.delete(id);
    setSeries(s); setFeitos(f); setDescansoAte(null); setPausado(null); setFim(null);
    setAtual(ids.indexOf(id)); setAviso('Desfeito: uma série a menos');
    ultimo.current = null;
    await gravarSessao(s, f);
    void aoMudar();
  }

  async function trocarUnidade(u: Unidade) {
    if (!ex || u === un) return;
    setUnidades({ ...unidades, [ex.id]: u });
    const { error } = await supabase.from('workout_exercises').update({ unidade: u }).eq('id', ex.id);
    if (error) setErro(mensagemErro(error));
  }

  function mudarPeso(sinal: 1 | -1) {
    if (!ex) return;
    const v = lerPeso(pesos[ex.id] ?? '') ?? (anterior ? Number(anterior.carga_kg) : 0);
    const n = Math.max(0, Math.min(1000, v + sinal * passo(v, un)));
    setPesos({ ...pesos, [ex.id]: String(n).replace('.', ',') });
  }

  function ajustarDescanso(d: number) {
    const s = Math.max(15, Math.min(600, segDescanso + d));
    setSegDescanso(s); localStorage.setItem(CHAVE_DESCANSO, String(s));
    if (pausado !== null) setPausado(Math.max(0, pausado + d));
    else if (descansoAte) setDescansoAte(Math.max(Date.now(), descansoAte + d * 1000));
  }
  function pausar() {
    if (pausado !== null) { setDescansoAte(Date.now() + pausado * 1000); setAgora(Date.now()); setPausado(null); }
    else { setPausado(restante); setDescansoAte(null); }
  }
  function pular() { setDescansoAte(null); setPausado(null); }

  const resumoFinal = exercicios.map((x) => {
    const h = cargas.find((c) => c.nome === x.nome && c.dia === hoje);
    const p = lerPeso(pesos[x.id] ?? '') ?? (h ? Number(h.carga_kg) : null);
    const a = cargas.filter((c) => c.nome === x.nome && c.dia < hoje).sort((m, n) => n.dia.localeCompare(m.dia))[0];
    return { x, p, ev: evolucao(p, a && { valor: Number(a.carga_kg), unidade: a.unidade ?? 'kg' }, unidades[x.id]) };
  });
  const ultimaDe = (nome: string) => cargas.filter((c) => c.nome === nome && c.dia < hoje).sort((a, b) => b.dia.localeCompare(a.dia))[0];

  return createPortal(
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-fundo" role="dialog" aria-modal="true" aria-label={`Treino ${treino.nome}`}>
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-3 p-3 pb-8">
        <header className="sticky top-0 z-10 -mx-3 -mt-3 space-y-2 bg-fundo/95 px-3 pt-3 pb-2 backdrop-blur">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold leading-tight break-words">{treino.nome}</p>
              <p className="text-xs text-suave">
                {fim && inicio ? <span className="text-emerald-400">Terminado às {hora(fim)} · {duracao(decorrido)}</span>
                  : inicio ? <><span className="inline-block size-2 rounded-full bg-emerald-400 align-middle mr-1 animate-pulse" aria-hidden="true" />Em andamento · começou às {hora(inicio)} · <b className="tabular-nums text-tinta">{duracao(decorrido)}</b></>
                  : 'Ainda não começou'}
              </p>
            </div>
            <button className="btn-claro p-2" aria-label="Sair do modo treino" onClick={fechar}><X size={18} /></button>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-vazio overflow-hidden"><div className="h-full bg-emerald-400 transition-all" style={{ width: `${ids.length ? (feitos.size / ids.length) * 100 : 0}%` }} /></div>
            <span className="text-xs tabular-nums text-suave">{feitos.size}/{ids.length}</span>
          </div>
        </header>
        {erro && <p className="text-sm text-red-400" role="alert">{erro}</p>}

        {fim ? (
          <section className="card space-y-3">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-destaque-suave text-apoio ring-1 ring-destaque/40" aria-hidden="true"><Check size={22} strokeWidth={2.5} /></span>
              <div>
                <h2 className="text-lg font-bold">Treino terminado</h2>
                {inicio && <p className="text-sm text-suave">Das {hora(inicio)} às {hora(fim)} · {duracao(decorrido)}</p>}
              </div>
            </div>
            <p className="text-xs text-suave">{checkin}</p>
            <ul className="text-sm divide-y divide-white/8">
              {resumoFinal.map(({ x, p, ev }) => (
                <li key={x.id} className="flex items-baseline justify-between gap-2 py-1.5">
                  <span className="min-w-0 break-words">{x.nome}</span>
                  <span className={`shrink-0 text-xs text-right ${ev.tipo === 'subiu' ? 'text-emerald-400' : ev.tipo === 'caiu' ? 'text-amber-300' : 'text-suave'}`}>{p !== null ? fmtCarga(p, unidades[x.id]) : `${series[x.id] ?? 0}/${x.series ?? 3} séries`}{ev.tipo === 'subiu' ? ' ↑' : ev.tipo === 'caiu' ? ' ↓' : ''}</span>
                </li>
              ))}
            </ul>
            <button className="btn-primario w-full py-3" onClick={fechar}>Fechar</button>
            <button className="block mx-auto text-xs text-suave underline" onClick={() => void desfazer()}><Undo2 size={12} className="inline -mt-0.5" /> Desfazer a última série</button>
          </section>
        ) : !inicio ? (
          <section className="card space-y-3">
            <p className="text-sm text-suave">{exercicios.length} exercícios. Toque em Iniciar quando for começar: o relógio do treino começa a contar.</p>
            <ol className="text-sm divide-y divide-white/8">
              {exercicios.map((x, i) => { const u = ultimaDe(x.nome); return (
                <li key={x.id} className="flex items-baseline gap-2 py-1.5">
                  <span className="w-5 shrink-0 text-xs text-suave tabular-nums">{i + 1}</span>
                  <span className="flex-1 min-w-0 break-words">{x.nome}</span>
                  <span className="shrink-0 text-xs text-suave">{x.series ?? 3}{x.repeticoes ? `×${x.repeticoes}` : ' séries'} · {u ? fmtCarga(Number(u.carga_kg), u.unidade ?? 'kg') : unidades[x.id]}</span>
                </li>); })}
            </ol>
            <button className="btn-primario w-full py-3.5 text-base" onClick={iniciar}><Play size={18} /> Iniciar treino</button>
          </section>
        ) : ex && (
          <>
            {aviso && <p className="text-sm text-center text-emerald-400" role="status">{aviso}</p>}
            {descansando ? (
              <section className="card space-y-3 text-center" aria-live="polite">
                <p className="rotulo mb-0">{pausado !== null ? 'Descanso pausado' : 'Descanso'}</p>
                <p className={`text-5xl font-bold tabular-nums ${pausado !== null ? 'text-suave' : ''}`} aria-label={`Faltam ${restante} segundos`}>{relogio(restante)}</p>
                <div className="grid grid-cols-4 gap-2">
                  <button className="btn-claro px-0 py-2.5 justify-center" onClick={() => ajustarDescanso(-15)}>−15s</button>
                  <button className="btn-claro px-0 py-2.5 justify-center" onClick={pausar} aria-label={pausado !== null ? 'Continuar descanso' : 'Pausar descanso'}>{pausado !== null ? <Play size={18} /> : <Pause size={18} />}</button>
                  <button className="btn-claro px-0 py-2.5 justify-center" onClick={() => ajustarDescanso(15)}>+15s</button>
                  <button className="btn-claro px-0 py-2.5 justify-center" onClick={pular} aria-label="Pular descanso"><SkipForward size={18} /></button>
                </div>
                <p className="text-sm text-suave">A seguir: <b className="text-tinta">{ex.nome}</b> · série {feitas + 1} de {total}</p>
              </section>
            ) : (
              <section className="card space-y-3">
                <div>
                  <p className="text-xs text-suave">Exercício {atual + 1} de {ids.length}{ex.repeticoes ? ` · ${ex.repeticoes} repetições` : ''}</p>
                  <h2 className="text-xl font-bold leading-snug break-words">{ex.nome}</h2>
                </div>
                <ol className="flex gap-1.5" aria-label="Séries">
                  {Array.from({ length: total }, (_, i) => (
                    <li key={i} className={`flex-1 rounded-lg py-1.5 text-center text-sm tabular-nums ${i < feitas ? 'bg-emerald-400/15 text-emerald-400' : i === feitas ? 'bg-destaque/15 text-tinta ring-1 ring-destaque' : 'bg-vazio text-suave'}`}>
                      {i < feitas ? <Check size={14} className="inline -mt-0.5" /> : i + 1}
                    </li>
                  ))}
                </ol>
                <div className="flex items-center gap-2">
                  <button className="btn-claro size-11 shrink-0 justify-center p-0" aria-label="Diminuir peso" onClick={() => mudarPeso(-1)}><Minus size={18} /></button>
                  <input className="campo min-w-0 flex-1 py-2 text-center text-2xl font-bold tabular-nums" inputMode="decimal" aria-label={`Peso em ${un}`}
                    placeholder={anterior ? String(Number(anterior.carga_kg)).replace('.', ',') : '?'} value={pesos[ex.id] ?? ''} onChange={(e) => setPesos({ ...pesos, [ex.id]: e.target.value })} />
                  <button className="btn-claro size-11 shrink-0 justify-center p-0" aria-label="Aumentar peso" onClick={() => mudarPeso(1)}><Plus size={18} /></button>
                  <div className="grid shrink-0 grid-rows-2 gap-0.5 rounded-lg bg-black/40 p-0.5 text-xs" role="group" aria-label="Unidade do peso">
                    {(['kg', 'placas'] as const).map((u) => (
                      <button key={u} aria-pressed={un === u} onClick={() => void trocarUnidade(u)} className={`rounded-md px-2 py-0.5 ${un === u ? 'bg-destaque text-sobre' : 'text-suave'}`}>{u}</button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-suave">{anterior ? `Última vez: ${fmtCarga(Number(anterior.carga_kg), anterior.unidade ?? 'kg')}` : 'Primeira vez: coloque o peso que pegar (pode deixar em branco).'}</p>
                <button className="btn-primario w-full py-3.5 text-base" onClick={() => void serieFeita()}><Check size={18} /> Série {Math.min(feitas + 1, total)} feita</button>
              </section>
            )}
            <ol className="card p-0 divide-y divide-white/8 text-sm" aria-label="Exercícios do treino">
              {exercicios.map((x, i) => (
                <li key={x.id}>
                  <button onClick={() => { setAtual(i); setAviso(''); }} aria-current={i === atual}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left ${i === atual ? 'bg-destaque/10' : ''}`}>
                    <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] ${feitos.has(x.id) ? 'bg-emerald-400 text-fundo' : i === atual ? 'ring-1 ring-destaque' : 'bg-vazio text-suave'}`}>{feitos.has(x.id) ? <Check size={11} strokeWidth={3} /> : i + 1}</span>
                    <span className={`flex-1 min-w-0 break-words ${feitos.has(x.id) ? 'text-suave' : ''}`}>{x.nome}</span>
                    <span className="shrink-0 text-xs text-suave tabular-nums">{series[x.id] ?? 0}/{x.series ?? 3}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="flex items-center justify-between gap-3">
              {Object.values(series).some((n) => n > 0) ? <button className="text-xs text-suave underline" onClick={() => void desfazer()}><Undo2 size={12} className="inline -mt-0.5" /> Desfazer a última série</button> : <span />}
              <button className="btn-claro py-2 text-sm" onClick={finalizar}><Flag size={15} /> Terminar treino</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
