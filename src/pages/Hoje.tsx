import { useAoMudar } from '../lib/eventos';
import { CampoData } from '../components/CampoData';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, CalendarDays, Check, Droplet, Trash2, Undo2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useFeriado } from '../lib/feriados';
import { mensagemErro, useSessao } from '../lib/sessao';
import { isoLocal, rotuloDia, somarDias } from '../lib/datas';
import { percentual } from '../lib/indicadores';
import { CARDIOS, TREINOS, diasFaltando, fimDeSemana } from '../lib/checkin';
import type { Agua, Cardio, Checkin, Dieta } from '../lib/tipos';

// sono, estudo e peso saíram daqui: estudo e peso têm aba própria (Estudos e Saúde)
type Form = Pick<Checkin, 'treino' | 'treino_tipo' | 'treino_kcal' | 'treino_min' | 'feriado' | 'dieta_kcal' | 'ficha' | 'cardio' | 'cardios' | 'dieta' | 'observacao'>;
const vazio: Form = { treino: null, treino_tipo: null, treino_kcal: null, treino_min: null, feriado: false, dieta_kcal: null, ficha: null, cardio: null, cardios: [], dieta: null, observacao: null };

export function Hoje() {
  const { sessao, eu } = useSessao();
  const uid = sessao!.user.id;
  const hoje = isoLocal();
  const [params] = useSearchParams();
  const pedido = params.get('dia');
  const [dia, setDia] = useState(pedido && /^\d{4}-\d{2}-\d{2}$/.test(pedido) && pedido <= hoje ? pedido : hoje);
  const [form, setForm] = useState<Form>(vazio);
  const [agua, setAgua] = useState<Agua[]>([]);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'salvando' | 'salvo' | 'erro'>('carregando');
  const [erro, setErro] = useState('');
  const [mlLivre, setMlLivre] = useState('');
  const [faltando, setFaltando] = useState<string[]>([]);
  const [depois, setDepois] = useState(false);
  const [existia, setExistia] = useState(false);
  const [varios, setVarios] = useState(false);
  // treinos da ficha em uso (Saúde > Fichas); sem ficha, usa a lista padrão
  const [ficha, setFicha] = useState<{ nome: string; treinos: string[] } | null>(null);
  useEffect(() => {
    void (async () => {
      const f = await supabase.from('fichas').select('id,nome').eq('user_id', uid).eq('ativa', true).maybeSingle();
      if (f.error || !f.data) return;
      const t = await supabase.from('workout_plans').select('nome').eq('grupo_id', f.data.id).eq('ativo', true).order('ordem').order('criado_em');
      setFicha({ nome: f.data.nome, treinos: (t.data ?? []).map((x) => x.nome) });
    })();
  }, [uid]);
  const opcoesTreino = ficha && ficha.treinos.length ? ficha.treinos : TREINOS;
  // tipos de cardio do casal (Cadastros > Cardios); sem cadastro ainda, a lista padrão
  const [tiposCardio, setTiposCardio] = useState<string[]>(CARDIOS);
  useEffect(() => {
    void supabase.from('cardio_tipos').select('nome').order('nome').then(({ data }) => { if (data?.length) setTiposCardio(data.map((x) => x.nome)); });
  }, []);
  async function novoCardio(nome: string) {
    if (tiposCardio.some((t) => t.toLowerCase() === nome.toLowerCase())) return;
    setTiposCardio((l) => [...l, nome].sort((a, b) => a.localeCompare(b)));
    await supabase.from('cardio_tipos').insert({ nome });
  }

  // dias esquecidos (até 14 para trás, desde o primeiro check-in)
  const verFaltando = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('daily_checkins').select('dia').eq('user_id', uid).order('dia').limit(1),
      supabase.from('daily_checkins').select('dia').eq('user_id', uid).gte('dia', somarDias(hoje, -14)),
    ]);
    if (p.error || r.error) return;
    const lista = diasFaltando(new Set((r.data ?? []).map((x) => x.dia)), hoje, p.data?.[0]?.dia ?? null);
    setFaltando(lista);
    return lista;
  }, [uid, hoje]);
  useEffect(() => { void verFaltando(); }, [verFaltando]);

  const carregar = useCallback(async () => {
    setEstado('carregando');
    const [c, a] = await Promise.all([
      supabase.from('daily_checkins').select('*').eq('user_id', uid).eq('dia', dia).maybeSingle(),
      supabase.from('water_logs').select('*').eq('user_id', uid).eq('dia', dia).order('criado_em'),
    ]);
    if (c.error || a.error) { setErro(mensagemErro(c.error ?? a.error)); setEstado('erro'); return; }
    setForm({ ...vazio, ...pick((c.data ?? {}) as Partial<Checkin>) });
    setExistia(!!c.data);
    setAgua(a.data ?? []);
    setEstado('pronto');
  }, [uid, dia]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  // salva sozinho: cada toque muda o formulário e, meio segundo depois, grava (sem botão para lembrar)
  const [mexeu, setMexeu] = useState(0);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setMexeu((n) => n + 1); };
  useEffect(() => {
    if (!mexeu) return;
    const t = setTimeout(() => { void salvar(); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mexeu]);
  const feriado = useFeriado(dia);
  useEffect(() => { setMexeu(0); }, [dia]);

  // sugere o próximo treino da ficha (depois do último que fez)
  async function sugerirTreino() {
    const { data } = await supabase.from('daily_checkins').select('treino_tipo').eq('user_id', uid).eq('treino', true).lt('dia', dia).not('treino_tipo', 'is', null).order('dia', { ascending: false }).limit(1);
    const ult = data?.[0]?.treino_tipo;
    const i = ult ? opcoesTreino.indexOf(ult) : -1;
    return opcoesTreino.length ? opcoesTreino[(i + 1) % opcoesTreino.length] : null;
  }

  async function salvar() {
    setErro('');
    const cardios = (form.cardios ?? []).filter((c) => c.tipo.trim());
    // ainda escolhendo: espera o próximo toque
    if ((form.treino && !form.treino_tipo) || (form.cardio && cardios.length === 0)) { setEstado('pronto'); return; }
    setEstado('salvando');
    const dados = { ...form, treino_tipo: form.treino ? form.treino_tipo : null, treino_kcal: form.treino ? form.treino_kcal ?? null : null, treino_min: form.treino ? form.treino_min ?? null : null, feriado: form.treino === false && !!form.feriado, ficha: form.treino ? (form.ficha ?? ficha?.nome ?? null) : null, cardios: form.cardio ? cardios : [], cardio_tipo: form.cardio ? cardios[0].tipo : null };
    const { error } = await supabase.from('daily_checkins').upsert({ ...dados, user_id: uid, dia }, { onConflict: 'household_id,user_id,dia' });
    if (error) { setErro(mensagemErro(error)); setEstado('erro'); return; }
    setEstado('salvo'); setExistia(true);
    void verFaltando();
  }

  async function desfazer() {
    if (!confirm(`Apagar o check-in ${dia === hoje ? 'de hoje' : 'deste dia'}? (treino, cardio e alimentação)`)) return;
    const { error } = await supabase.from('daily_checkins').delete().eq('user_id', uid).eq('dia', dia);
    if (error) return setErro(mensagemErro(error));
    setMexeu(0); setForm(vazio); setExistia(false); setEstado('pronto'); void verFaltando();
  }

  async function beber(ml: number) {
    if (!Number.isInteger(ml) || ml < 1 || ml > 5000) return setErro('Quantidade entre 1 e 5000 ml.');
    const { data, error } = await supabase.from('water_logs').insert({ dia, ml }).select().single();
    if (error) return setErro(mensagemErro(error));
    setAgua((xs) => [...xs, data]); setMlLivre('');
  }
  async function desfazerAgua(id: string) {
    const { error } = await supabase.from('water_logs').delete().eq('id', id);
    if (error) return setErro(mensagemErro(error));
    setAgua((xs) => xs.filter((x) => x.id !== id));
  }

  const totalAgua = agua.reduce((s, x) => s + x.ml, 0);
  const meta = eu?.meta_agua_ml ?? 2000;
  const descanso = fimDeSemana(dia);
  const pendente = faltando.filter((d) => d !== dia);

  return (
    <div className="space-y-4 max-w-xl">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl">Check-in</h1>
        <div className="flex items-center gap-1">
          <button className="btn-claro px-3 py-1.5" onClick={() => setDia(somarDias(dia, -1))} aria-label="Dia anterior">‹</button>
          <CampoData valor={dia} mudar={(v) => v && setDia(v)} max={hoje} className="w-40" />
          <button className="btn-claro px-3 py-1.5" disabled={dia >= hoje} onClick={() => setDia(somarDias(dia, 1))} aria-label="Próximo dia">›</button>
        </div>
      </header>
      <p className="text-sm text-suave -mt-2 first-letter:uppercase">{dia === hoje ? 'Hoje' : rotuloDia(dia)} · leva um minuto. Estudo e peso ficam nas abas Estudos e Saúde.</p>

      {pendente.length > 0 && !depois && (
        <section className="card border-amber-300/30 bg-amber-300/[0.06] space-y-3">
          <p className="flex items-start gap-2">
            <CalendarClock size={18} className="text-amber-300 shrink-0 mt-0.5" />
            <span>{pendente.length === 1 ? <>Falta o check-in de <b className="first-letter:uppercase">{rotuloDia(pendente[0])}</b>. Deseja lançar?</>
              : <>Faltam <b>{pendente.length} dias</b> de check-in ({pendente.map(rotuloDia).join(', ')}). Deseja lançar?</>}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primario px-4 py-2" onClick={() => setDia(pendente[0])}>Lançar {pendente.length > 1 ? 'em sequência' : 'agora'}</button>
            <button className="btn-claro px-4 py-2" onClick={() => setDepois(true)}>Agora não</button>
          </div>
        </section>
      )}

      {estado === 'carregando' ? <div className="card text-suave">Carregando…</div> : (
        <>
          <section className="card space-y-4">
            {descanso && <p className="text-sm text-apoio -mb-1">{new Date(`${dia}T12:00`).getDay() === 6 ? 'Sábado' : 'Domingo'} é dia de descanso. Mesmo assim, teve treino?</p>}
            <div className="space-y-2">
              <span>Treino</span>
              <Opcoes<'s' | 'n' | 'f'> cheio valor={form.treino === null ? null : form.treino ? 's' : form.feriado ? 'f' : 'n'}
                onChange={(v) => { set('treino', v === null ? null : v === 's'); set('feriado', v === 'f'); if (v !== 's') set('treino_tipo', null);
                  else if (!form.treino_tipo) void sugerirTreino().then((t) => t && set('treino_tipo', t)); }}
                opcoes={[['s', 'Treinei'], ['n', descanso ? 'Descansei' : 'Não treinei'], ['f', 'Feriado']]} />
              {feriado && form.treino === null && <p className="text-xs text-suave">Feriado: {feriado}.</p>}
              {form.feriado && <p className="text-xs text-suave">Academia fechada: não conta como descanso.</p>}
            </div>
            {form.treino && <Escolha titulo={`Qual treino?${ficha ? ` · ${form.ficha ?? ficha.nome}` : ''}`} opcoes={opcoesTreino} valor={form.treino_tipo ?? null} mudar={(v) => set('treino_tipo', v)} />}
            {form.treino && <Kcal valor={form.treino_min ?? null} mudar={(n) => set('treino_min', n)} rotulo="Tempo de treino" max={600} unidade="min" />}
            {form.treino && <Kcal valor={form.treino_kcal ?? null} mudar={(n) => set('treino_kcal', n)} rotulo="Calorias do treino" />}
            <Linha titulo="Cardio">
              <SimNao valor={form.cardio} onChange={(v) => { set('cardio', v); if (!v) set('cardios', []); }} />
            </Linha>
            {form.cardio && <Cardios lista={form.cardios ?? []} mudar={(l) => set('cardios', l)} tipos={tiposCardio} novoTipo={novoCardio} />}
            <div className="space-y-2">
              <span>Alimentação</span>
              <Opcoes<Dieta> valor={form.dieta} onChange={(v) => set('dieta', v)} cheio
                opcoes={[['seguiu', 'Segui'], ['parcial', 'Parcial'], ['livre', 'Ref. livre'], ['nao', 'Não']]} />
              {form.dieta && <Kcal valor={form.dieta_kcal ?? null} mudar={(n) => set('dieta_kcal', n)} rotulo="Calorias que comi" max={15000} />}
            </div>
            <p className="flex items-center justify-center gap-1.5 text-sm h-5" role="status">
              {estado === 'salvando' ? <span className="text-suave">Salvando…</span>
                : estado === 'salvo' ? <span className="text-emerald-400 flex items-center gap-1"><Check size={15} /> Salvo</span>
                : form.treino && !form.treino_tipo ? <span className="text-amber-300">Toque no treino que fez</span>
                : form.cardio && !(form.cardios ?? []).length ? <span className="text-amber-300">Toque no cardio que fez</span>
                : <span className="text-suave">Salva sozinho a cada toque{existia ? ' · dá para mudar depois' : ''}</span>}
            </p>
          </section>

          <section className="card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium flex items-center gap-2"><Droplet size={18} className="text-apoio" /> Água</h2>
              <span className="text-sm text-suave tabular-nums">{(totalAgua / 1000).toLocaleString('pt-BR')} / {(meta / 1000).toLocaleString('pt-BR')} L</span>
            </div>
            <div className="h-2.5 rounded-full bg-vazio overflow-hidden">
              <div className="h-full rounded-full bg-destaque-forte transition-all" style={{ width: `${percentual(totalAgua, meta)}%` }} />
            </div>
            {totalAgua >= meta ? (
              <p className="flex items-center gap-2 text-emerald-400 font-medium"><Check size={18} /> Meta de água batida{dia === hoje ? ' hoje' : ''}!</p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/[0.03] border border-white/10 p-3">
                <span>Bebeu toda a água {dia === hoje ? 'de hoje' : 'desse dia'}?</span>
                <button className="btn-primario px-5" onClick={() => beber(meta - totalAgua)}><Check size={16} /> Sim, bebi tudo</button>
              </div>
            )}
            <div>
              <p className="rotulo">Ou diga quanto bebeu</p>
              <div className="flex flex-wrap gap-2">
                {[250, 500, 1000].map((ml) => <button key={ml} className="btn-claro" onClick={() => beber(ml)}>+{ml >= 1000 ? '1 L' : `${ml} ml`}</button>)}
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void beber(Number(mlLivre)); }}>
                  <input className="campo w-24 py-2" inputMode="numeric" placeholder="ml" value={mlLivre} onChange={(e) => setMlLivre(e.target.value.replace(/\D/g, ''))} aria-label="Mililitros" />
                  <button className="btn-claro" disabled={!mlLivre}>Somar</button>
                </form>
              </div>
            </div>
            {agua.length > 0 && (
              <ul className="text-sm divide-y divide-white/8">
                {agua.map((x) => (
                  <li key={x.id} className="flex justify-between py-1.5 text-suave">
                    <span>{new Date(x.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {x.ml} ml</span>
                    <button onClick={() => desfazerAgua(x.id)} aria-label="Remover"><Trash2 size={16} /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {estado !== 'carregando' && (
        <div className="flex flex-wrap gap-2">
          <button className="btn-claro" onClick={() => setVarios(!varios)}><CalendarDays size={16} /> Lançar vários dias</button>
          {existia && <button className="btn-claro text-red-300" onClick={desfazer}><Undo2 size={16} /> Desfazer check-in {dia === hoje ? 'de hoje' : 'deste dia'}</button>}
        </div>
      )}
      {varios && <VariosDias hoje={hoje} uid={uid} treinos={opcoesTreino} cardios={tiposCardio} ficha={ficha?.nome ?? null}
        fechar={() => { setVarios(false); void verFaltando(); void carregar(); }} />}
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
    </div>
  );
}

/** Calorias: sempre opcional. Vazio = não informado. */
function Kcal({ valor, mudar, rotulo, max = 5000, unidade = 'kcal' }: { valor: number | null; mudar: (n: number | null) => void; rotulo: string; max?: number; unidade?: string }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-suave">{rotulo} <span className="text-suave/60">(opcional)</span></span>
      <span className="flex items-center gap-1.5">
        <input className="campo w-24 py-1.5 text-right" inputMode="numeric" placeholder="—" value={valor ?? ''} aria-label={rotulo}
          onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '').slice(0, 5)); mudar(n > 0 ? Math.min(max, n) : null); }} />
        <span className="text-suave w-7">{unidade}</span>
      </span>
    </label>
  );
}

const FERIADO = '#feriado';
interface DiaVarios { dia: string; treino: string; cardio: string; minutos: number; kcal: string; dieta: Dieta | '' }

/** Vários dias de uma vez: marca os dias e ajusta treino/cardio de cada um. */
function VariosDias({ hoje, uid, treinos, cardios, ficha, fechar }: { hoje: string; uid: string; treinos: string[]; cardios: string[]; ficha: string | null; fechar: () => void }) {
  const dias = Array.from({ length: 14 }, (_, i) => somarDias(hoje, -i));
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [lista, setLista] = useState<DiaVarios[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => {
    void supabase.from('daily_checkins').select('dia').eq('user_id', uid).gte('dia', dias[dias.length - 1]).then(({ data }) => setFeitos(new Set((data ?? []).map((x) => x.dia))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);
  const marcar = (d: string) => setLista((l) => l.some((x) => x.dia === d) ? l.filter((x) => x.dia !== d)
    : [...l, { dia: d, treino: '', cardio: '', minutos: 30, kcal: '', dieta: '' as const }].sort((a, b) => a.dia.localeCompare(b.dia)));
  const mudar = (d: string, p: Partial<DiaVarios>) => setLista((l) => l.map((x) => (x.dia === d ? { ...x, ...p } : x)));
  async function salvar() {
    setErro(''); setSalvando(true);
    const linhas = lista.map((x) => ({
      user_id: uid, dia: x.dia, treino: x.treino !== '' && x.treino !== FERIADO, feriado: x.treino === FERIADO, treino_tipo: x.treino && x.treino !== FERIADO ? x.treino : null, ficha: x.treino && x.treino !== FERIADO ? ficha : null,
      cardio: x.cardio !== '', cardios: x.cardio ? [{ tipo: x.cardio, minutos: x.minutos, kcal: Number(x.kcal) > 0 ? Math.min(5000, Number(x.kcal)) : null }] : [],
      cardio_tipo: x.cardio || null, dieta: x.dieta || null,
    }));
    const { error } = await supabase.from('daily_checkins').upsert(linhas, { onConflict: 'household_id,user_id,dia' });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    fechar();
  }
  const sel = 'campo py-1.5 text-sm';
  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between"><h2 className="font-bold text-lg">Vários dias</h2><button className="text-sm text-suave" onClick={fechar}>Fechar</button></div>
      <p className="text-xs text-suave">Marque os dias. Amarelo = ainda sem check-in.</p>
      <div className="flex flex-wrap gap-1.5">
        {dias.map((d) => {
          const on = lista.some((x) => x.dia === d);
          return <button key={d} type="button" onClick={() => marcar(d)} aria-pressed={on}
            className={`rounded-full border px-3 py-1 text-sm ${on ? 'bg-destaque border-destaque text-sobre' : feitos.has(d) ? 'border-white/10 text-suave' : 'border-amber-300/50 text-amber-200'}`}>
            {d === hoje ? 'Hoje' : d.split('-').reverse().slice(0, 2).join('/')}</button>;
        })}
      </div>
      {lista.length > 0 && (
        <ul className="space-y-2">
          {lista.map((x) => (
            <li key={x.dia} className="rounded-xl bg-black/25 border border-white/8 p-2.5 space-y-2">
              <p className="text-sm font-medium first-letter:uppercase">{rotuloDia(x.dia)}{feitos.has(x.dia) && <span className="text-xs text-amber-300"> · já tinha check-in (será trocado)</span>}</p>
              <div className="grid grid-cols-2 gap-2">
                <select className={sel} value={x.treino} onChange={(e) => mudar(x.dia, { treino: e.target.value })} aria-label="Treino">
                  <option value="">Sem treino</option><option value={FERIADO}>Feriado (academia fechada)</option>{treinos.map((t) => <option key={t}>{t}</option>)}
                </select>
                <select className={sel} value={x.dieta} onChange={(e) => mudar(x.dia, { dieta: e.target.value as Dieta | '' })} aria-label="Alimentação">
                  <option value="">Alimentação: —</option><option value="seguiu">Segui</option><option value="parcial">Parcial</option><option value="livre">Ref. livre</option><option value="nao">Não segui</option>
                </select>
                <select className={sel} value={x.cardio} onChange={(e) => mudar(x.dia, { cardio: e.target.value })} aria-label="Cardio">
                  <option value="">Sem cardio</option>{cardios.map((t) => <option key={t}>{t}</option>)}
                </select>
                {x.cardio && (
                  <div className="flex gap-2">
                    <select className={sel} value={x.minutos} onChange={(e) => mudar(x.dia, { minutos: Number(e.target.value) })} aria-label="Minutos">
                      {[10, 15, 20, 30, 40, 45, 60, 90].map((n) => <option key={n} value={n}>{n} min</option>)}
                    </select>
                    <input className={`${sel} w-20`} inputMode="numeric" placeholder="kcal" value={x.kcal} aria-label="Calorias (opcional)" onChange={(e) => mudar(x.dia, { kcal: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <button className="btn-primario w-full" disabled={!lista.length || salvando} onClick={salvar}>{salvando ? 'Salvando…' : `Salvar ${lista.length || ''} ${lista.length === 1 ? 'dia' : 'dias'}`}</button>
    </section>
  );
}

function pick(c: Partial<Checkin>): Partial<Form> {
  const out: Partial<Form> = {};
  for (const k of Object.keys(vazio) as (keyof Form)[]) if (k in c) (out as Record<string, unknown>)[k] = c[k] ?? null;
  return out;
}

function Linha({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><span>{titulo}</span>{children}</div>;
}

function Opcoes<T extends string>({ valor, onChange, opcoes, cheio }: { valor: T | null; onChange: (v: T | null) => void; opcoes: [T, string][]; cheio?: boolean }) {
  return (
    <div className={`flex rounded-full bg-black/50 border border-white/10 p-1 gap-1 ${cheio ? 'w-full' : ''}`}>
      {opcoes.map(([v, r]) => (
        <button key={v} type="button" onClick={() => onChange(valor === v ? null : v)} aria-pressed={valor === v}
          className={`${cheio ? 'px-1.5' : 'px-3'} sm:px-3.5 py-1.5 rounded-full text-sm font-medium transition whitespace-nowrap ${cheio ? 'flex-1' : ''} ${valor === v ? 'bg-destaque text-sobre' : 'text-suave'}`}>{r}</button>
      ))}
    </div>
  );
}

const MINUTOS = [10, 15, 20, 30, 45, 60];

/** Vários cardios no mesmo dia; o tempo é um toque (10, 15, 20... min) ou −/+ de 5 em 5. */
function Cardios({ lista, mudar, tipos, novoTipo }: { lista: Cardio[]; mudar: (l: Cardio[]) => void; tipos: string[]; novoTipo: (nome: string) => void }) {
  const adicionar = (tipo: string) => mudar([...lista, { tipo, minutos: 30 }]);
  const mudarMin = (i: number, n: number | null) => mudar(lista.map((x, j) => (j === i ? { ...x, minutos: n === null ? null : Math.max(1, Math.min(600, n)) } : x)));
  const total = lista.reduce((s, c) => s + (c.minutos ?? 0), 0);
  const pilula = (ativo: boolean) => `rounded-full border px-3 py-1 text-sm tabular-nums transition ${ativo ? 'bg-destaque border-destaque text-sobre' : 'border-white/10 text-suave hover:text-tinta'}`;
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-3">
      <p className="rotulo mb-0">Qual cardio? Toque para adicionar (pode mais de um)</p>
      <div className="flex flex-wrap gap-2">
        {tipos.map((o) => (
          <button key={o} type="button" onClick={() => adicionar(o)}
            className="rounded-full border border-white/10 px-3.5 py-1.5 text-sm text-suave hover:text-tinta hover:border-destaque/60">+ {o}</button>
        ))}
        <button type="button" className="rounded-full border border-dashed border-white/20 px-3.5 py-1.5 text-sm text-suave hover:text-tinta"
          onClick={() => { const t = prompt('Qual cardio? (fica salvo na lista)')?.trim().slice(0, 40); if (t) { novoTipo(t); adicionar(t); } }}>+ Novo cardio</button>
      </div>
      {lista.length > 0 && (
        <ul className="space-y-3">
          {lista.map((c, i) => (
            <li key={i} className="rounded-xl bg-black/25 border border-white/8 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex-1 font-medium">{c.tipo}</span>
                <button type="button" className="grid place-items-center size-8 rounded-full border border-white/10 text-lg" aria-label="Menos 5 minutos" onClick={() => mudarMin(i, (c.minutos ?? 0) - 5)}>−</button>
                <span className="w-16 text-center font-semibold tabular-nums">{c.minutos ?? '—'} min</span>
                <button type="button" className="grid place-items-center size-8 rounded-full border border-white/10 text-lg" aria-label="Mais 5 minutos" onClick={() => mudarMin(i, (c.minutos ?? 0) + 5)}>+</button>
                <button type="button" className="text-suave/60 hover:text-red-400 p-1" aria-label={`Tirar ${c.tipo}`} onClick={() => mudar(lista.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {MINUTOS.map((n) => <button key={n} type="button" className={pilula(c.minutos === n)} onClick={() => mudarMin(i, n)}>{n}</button>)}
                <button type="button" className={pilula(false)} onClick={() => { const t = prompt(`Quantos minutos de ${c.tipo}?`, String(c.minutos ?? '')); const n = t ? Math.round(Number(t.replace(',', '.'))) : NaN; if (n > 0) mudarMin(i, n); }}>outro</button>
              </div>
              <Kcal valor={c.kcal ?? null} mudar={(n) => mudar(lista.map((x, j) => (j === i ? { ...x, kcal: n } : x)))} rotulo="Calorias" />
            </li>
          ))}
        </ul>
      )}
      {total > 0 && <p className="text-xs text-suave">Total de cardio: <b className="text-tinta">{total} min</b></p>}
    </div>
  );
}

/** Escolha do tipo (treino / cardio) em pílulas, com "Outro" livre. */
function Escolha({ titulo, opcoes, valor, mudar }: { titulo: string; opcoes: string[]; valor: string | null; mudar: (v: string | null) => void }) {
  const outro = valor !== null && !opcoes.includes(valor);
  const [livre, setLivre] = useState(outro);
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-2">
      <p className="rotulo mb-0">{titulo}</p>
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => (
          <button key={o} type="button" aria-pressed={valor === o} onClick={() => { setLivre(false); mudar(valor === o ? null : o); }}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition ${valor === o ? 'border-destaque bg-destaque text-sobre' : 'border-white/10 text-suave hover:text-tinta'}`}>{o}</button>
        ))}
        <button type="button" aria-pressed={livre} onClick={() => { setLivre(true); mudar(null); }}
          className={`rounded-full border px-3.5 py-1.5 text-sm transition ${livre ? 'border-destaque text-tinta' : 'border-white/10 text-suave hover:text-tinta'}`}>Outro</button>
      </div>
      {livre && <input className="campo py-2" placeholder="Qual?" maxLength={40} value={outro ? valor ?? '' : ''} onChange={(e) => mudar(e.target.value.trim() ? e.target.value : null)} autoFocus />}
    </div>
  );
}

function SimNao({ valor, onChange }: { valor: boolean | null; onChange: (v: boolean | null) => void }) {
  return <Opcoes<'s' | 'n'> valor={valor === null ? null : valor ? 's' : 'n'} onChange={(v) => onChange(v === null ? null : v === 's')} opcoes={[['s', 'Sim'], ['n', 'Não']]} />;
}
