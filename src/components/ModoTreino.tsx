import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Minus, Plus, SkipForward, Undo2, X } from 'lucide-react';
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
  const [agora, setAgora] = useState(Date.now());
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [fim, setFim] = useState(false);
  const [checkin, setCheckin] = useState('');
  const ultimo = useRef<string | null>(null);
  const som = useRef<AudioContext | null>(null);
  const inicio = useRef(Number(localStorage.getItem(`vida-treino-${treino.id}-${hoje}`)) || Date.now());

  useEffect(() => { localStorage.setItem(`vida-treino-${treino.id}-${hoje}`, String(inicio.current)); }, [treino.id, hoje]);

  // tela acesa enquanto treina
  useEffect(() => {
    let trava: { release: () => Promise<void> } | null = null;
    const pedir = async () => { try { trava = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* sem suporte */ } };
    const voltar = () => { if (document.visibilityState === 'visible') void pedir(); };
    void pedir();
    document.addEventListener('visibilitychange', voltar);
    return () => { document.removeEventListener('visibilitychange', voltar); void trava?.release().catch(() => {}); };
  }, []);

  // relógio do descanso (conta pelo horário: continua certo com a tela bloqueada)
  useEffect(() => {
    if (!descansoAte) return;
    const t = setInterval(() => {
      const n = Date.now(); setAgora(n);
      if (n >= descansoAte) { setDescansoAte(null); avisar(); }
    }, 250);
    return () => clearInterval(t);
  }, [descansoAte]);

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

  const ex = exercicios[atual];
  const un = ex ? unidades[ex.id] : 'kg';
  const total = ex?.series ?? 3;
  const feitas = ex ? series[ex.id] ?? 0 : 0;
  const anterior = ex ? cargas.filter((c) => c.nome === ex.nome && c.dia < hoje).sort((a, b) => b.dia.localeCompare(a.dia))[0] : undefined;
  const restante = descansoAte ? Math.max(0, Math.ceil((descansoAte - agora) / 1000)) : 0;

  async function gravarSessao(s: Record<string, number>, f: Set<string>) {
    const concluido = ids.length > 0 && ids.every((i) => f.has(i));
    const { error } = await supabase.from('workout_sessions').upsert({ ficha_id: treino.id, dia: hoje, feitos: [...f], series: s, concluido, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id,ficha_id,dia' });
    if (error) setErro(mensagemErro(error));
    return !error;
  }

  async function serieFeita() {
    if (!ex) return;
    if (!som.current) { try { som.current = new AudioContext(); } catch { /* sem som */ } }
    void som.current?.resume();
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
    setDescansoAte(Date.now() + segDescanso * 1000); setAgora(Date.now());
    void aoMudar();
  }

  async function concluir() {
    setDescansoAte(null); setFim(true);
    const min = Math.round((Date.now() - inicio.current) / 60000);
    const { error } = await supabase.from('daily_checkins').upsert({ dia: hoje, treino: true, treino_tipo: treino.nome.slice(0, 40), ...(min >= 5 && min <= 600 ? { treino_min: min } : {}) }, { onConflict: 'household_id,user_id,dia' });
    setCheckin(error ? 'Não consegui marcar no check-in: marque lá depois.' : `Já marquei no check-in: treino feito${min >= 5 && min <= 600 ? `, ${min} min` : ''}.`);
    localStorage.removeItem(`vida-treino-${treino.id}-${hoje}`);
    void aoMudar();
  }

  async function desfazer() {
    const id = ultimo.current ?? ex?.id;
    if (!id || !(series[id] > 0)) return;
    const s = { ...series, [id]: series[id] - 1 };
    const f = new Set(feitos); f.delete(id);
    setSeries(s); setFeitos(f); setDescansoAte(null); setFim(false);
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
    if (descansoAte) setDescansoAte(Math.max(Date.now(), descansoAte + d * 1000));
  }

  const resumoFinal = exercicios.map((x) => {
    const h = cargas.find((c) => c.nome === x.nome && c.dia === hoje);
    const p = lerPeso(pesos[x.id] ?? '') ?? (h ? Number(h.carga_kg) : null);
    const a = cargas.filter((c) => c.nome === x.nome && c.dia < hoje).sort((m, n) => n.dia.localeCompare(m.dia))[0];
    return { x, p, ev: evolucao(p, a && { valor: Number(a.carga_kg), unidade: a.unidade ?? 'kg' }, unidades[x.id]) };
  });

  return createPortal(
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-fundo" role="dialog" aria-modal="true" aria-label={`Treinando ${treino.nome}`}>
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-4 p-4 pb-8">
        <header className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-suave">Treinando</p>
            <p className="font-semibold break-words">{treino.nome} · {feitos.size} de {ids.length}</p>
          </div>
          <button className="btn-claro p-2.5" aria-label="Sair do modo treino" onClick={fechar}><X size={20} /></button>
        </header>
        <div className="h-1.5 rounded-full bg-vazio overflow-hidden"><div className="h-full bg-emerald-400 transition-all" style={{ width: `${ids.length ? (feitos.size / ids.length) * 100 : 0}%` }} /></div>
        {erro && <p className="text-sm text-red-400" role="alert">{erro}</p>}

        {fim ? (
          <section className="card space-y-3 text-center">
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-destaque-suave text-apoio ring-1 ring-destaque/40" aria-hidden="true"><Check size={30} strokeWidth={2.5} /></span>
            <h2 className="text-2xl font-bold">Treino concluído!</h2>
            <p className="text-sm text-suave">{checkin}</p>
            <ul className="text-left text-sm divide-y divide-white/8">
              {resumoFinal.map(({ x, p, ev }) => (
                <li key={x.id} className="py-2">
                  <p className="font-medium">{x.nome}{p !== null && <span className="text-suave font-normal"> · {fmtCarga(p, unidades[x.id])}</span>}</p>
                  <p className={`text-xs ${ev.tipo === 'subiu' ? 'text-emerald-400' : ev.tipo === 'caiu' ? 'text-amber-300' : 'text-suave'}`}>{ev.texto}</p>
                </li>
              ))}
            </ul>
            <button className="btn-primario w-full py-4 text-lg" onClick={fechar}>Fechar</button>
            <button className="text-sm text-suave underline" onClick={() => void desfazer()}><Undo2 size={13} className="inline -mt-0.5" /> Desfazer a última série</button>
          </section>
        ) : ex && (
          <>
            {aviso && <p className="text-sm text-center text-emerald-400" role="status">{aviso}</p>}
            {descansoAte ? (
              <section className="card space-y-4 text-center" aria-live="polite">
                <p className="rotulo mb-0">Descanso</p>
                <p className="text-7xl font-bold tabular-nums" aria-label={`Faltam ${restante} segundos`}>{relogio(restante)}</p>
                <div className="grid grid-cols-3 gap-2">
                  <button className="btn-claro py-3" onClick={() => ajustarDescanso(-15)}>−15s</button>
                  <button className="btn-claro py-3" onClick={() => ajustarDescanso(15)}>+15s</button>
                  <button className="btn-claro py-3" onClick={() => { setDescansoAte(null); }}><SkipForward size={16} /> Pular</button>
                </div>
                <p className="text-sm text-suave">A seguir: {ex.nome} · série {feitas + 1} de {total}</p>
              </section>
            ) : (
              <section className="card space-y-4">
                <div className="text-center">
                  <h2 className="text-2xl font-bold break-words">{ex.nome}</h2>
                  <p className="text-lg">Série <b>{Math.min(feitas + 1, total)}</b> de {total}{ex.repeticoes ? ` · ${ex.repeticoes} reps` : ''}</p>
                  <div className="mt-2 flex justify-center gap-1.5" aria-hidden="true">
                    {Array.from({ length: total }, (_, i) => <span key={i} className={`size-3 rounded-full ${i < feitas ? 'bg-emerald-400' : 'bg-vazio'}`} />)}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1" role="group" aria-label="Unidade do peso">
                    {(['kg', 'placas'] as const).map((u) => (
                      <button key={u} aria-pressed={un === u} onClick={() => void trocarUnidade(u)} className={`py-2 rounded-lg text-sm ${un === u ? 'bg-destaque text-sobre' : 'text-suave'}`}>{u === 'kg' ? 'Quilos (kg)' : 'Placas'}</button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="btn-claro size-14 shrink-0 justify-center p-0" aria-label="Diminuir peso" onClick={() => mudarPeso(-1)}><Minus size={22} /></button>
                    <input className="campo min-w-0 flex-1 py-3 text-center text-3xl font-bold tabular-nums" inputMode="decimal" aria-label={`Peso em ${un}`}
                      placeholder={anterior ? String(Number(anterior.carga_kg)).replace('.', ',') : '?'} value={pesos[ex.id] ?? ''} onChange={(e) => setPesos({ ...pesos, [ex.id]: e.target.value })} />
                    <button className="btn-claro size-14 shrink-0 justify-center p-0" aria-label="Aumentar peso" onClick={() => mudarPeso(1)}><Plus size={22} /></button>
                  </div>
                  <p className="text-xs text-center text-suave">{anterior ? `Última vez: ${fmtCarga(Number(anterior.carga_kg), anterior.unidade ?? 'kg')}` : 'Primeira vez: coloque o peso que pegar (pode deixar em branco)'}</p>
                </div>
                <button className="btn-primario w-full py-5 text-xl" onClick={() => void serieFeita()}><Check size={24} /> Série feita</button>
              </section>
            )}
            <nav className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Exercícios do treino">
              {exercicios.map((x, i) => (
                <button key={x.id} onClick={() => { setAtual(i); setDescansoAte(null); setAviso(''); }} aria-current={i === atual}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs ${i === atual ? 'border-destaque text-tinta' : 'border-white/10 text-suave'} ${feitos.has(x.id) ? 'line-through opacity-60' : ''}`}>
                  {feitos.has(x.id) && <Check size={11} className="inline -mt-0.5" />} {x.nome}
                </button>
              ))}
            </nav>
            {Object.values(series).some((n) => n > 0) && <button className="self-center text-sm text-suave underline" onClick={() => void desfazer()}><Undo2 size={13} className="inline -mt-0.5" /> Desfazer a última série</button>}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
