import { useAoMudar } from '../lib/eventos';
import { CampoData } from '../components/CampoData';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Dumbbell, FolderOpen, Minus, Pencil, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { ModoTreino } from '../components/ModoTreino';
import { fmtCarga, type Unidade } from '../lib/treino';
import { IconePeso, IconeTreino } from '../components/Icones';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { diasAte, inicioSemana, isoLocal, somarDias } from '../lib/datas';
import { kcalDaSemana, type CheckinRel } from '../lib/relatorios';
import { Abas, Marcar, dataCurta } from '../components/ui';
import { NomeEditavel } from '../components/Linha';

// Grupo = a ficha (Ficha 1, Ficha 2...); Ficha = cada treino dela (Peito e Tríceps...), com exercícios
interface Grupo { id: string; user_id: string; nome: string; ativa: boolean }
interface Ficha { id: string; user_id: string; nome: string; dias: number[]; ativo: boolean; ordem: number; grupo_id: string | null }
interface Exercicio { id: string; user_id: string; ficha_id: string; nome: string; series: number | null; repeticoes: string | null; carga: string | null; observacao: string | null; ordem: number; unidade: Unidade }
interface SessaoTreino { id: string; user_id: string; ficha_id: string; dia: string; feitos: string[]; concluido: boolean; series: Record<string, number> | null }
interface Peso { id: string; user_id: string; dia: string; peso_kg: number | string }
interface Carga { id: string; user_id: string; nome: string; dia: string; carga_kg: number | string; repeticoes: number | null; unidade: Unidade }
interface Catalogo { id: string; nome: string; grupo: string }
const GRUPOS = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Pernas', 'Glúteos', 'Abdômen', 'Cardio', 'Outros'];
const kg = (n: number, u?: string) => fmtCarga(n, u);
const lerKg = (t: string) => { const n = Number(t.replace(',', '.').trim()); return t.trim() && Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null; };

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const FREQ: [number, string][] = [[1, 'Todo dia'], [7, 'Toda semana'], [14, 'A cada 2 semanas'], [15, 'A cada 15 dias'], [30, 'Todo mês']];

export function Saude() {
  const { sessao, membros, eu, recarregar } = useSessao();
  const uid = sessao!.user.id;
  const hoje = isoLocal();
  const dow = new Date().getDay();
  const [params] = useSearchParams();
  const [aba, setAba] = useState<'treino' | 'cargas' | 'peso'>(params.get('aba') === 'peso' ? 'peso' : 'treino');
  const [quem, setQuem] = useState(uid);
  const [fichas, setFichas] = useState<Ficha[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const criouFicha = useRef(false);
  const [exs, setExs] = useState<Exercicio[]>([]);
  const [sess, setSess] = useState<SessaoTreino[]>([]);
  const [pesos, setPesos] = useState<Peso[]>([]);
  const [cargas, setCargas] = useState<Carga[]>([]);
  const [catalogo, setCatalogo] = useState<Catalogo[]>([]);
  const [checkins, setCheckins] = useState<CheckinRel[]>([]);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const [fichaHoje, setFichaHoje] = useState<string | null>(null);
  const [treinando, setTreinando] = useState(false);
  const souEu = quem === uid;
  const pessoa = membros.find((m) => m.id === quem);

  const carregar = useCallback(async () => {
    const [f, e, s, p, c, k, g, ck] = await Promise.all([
      supabase.from('workout_plans').select('*').order('ordem').order('criado_em'),
      supabase.from('workout_exercises').select('*').order('ordem'),
      supabase.from('workout_sessions').select('*').order('dia', { ascending: false }).limit(200),
      supabase.from('body_metrics').select('*').order('dia', { ascending: false }).limit(200),
      supabase.from('exercise_loads').select('*').order('dia', { ascending: false }).limit(2000),
      supabase.from('exercicios').select('id,nome,grupo').order('nome'),
      supabase.from('fichas').select('id,user_id,nome,ativa').order('criado_em'),
      supabase.from('daily_checkins').select('user_id,dia,treino,treino_kcal,cardio,cardio_tipo,cardios,dieta').gte('dia', somarDias(inicioSemana(isoLocal()), -7)),
    ]);
    const err = f.error ?? e.error ?? s.error ?? p.error ?? c.error ?? k.error ?? g.error ?? ck.error;
    if (err) return setErro(mensagemErro(err));
    // primeira vez: cria a Ficha 1 e coloca nela os treinos que já existiam
    if (!(g.data ?? []).some((x) => x.user_id === uid) && !criouFicha.current) {
      criouFicha.current = true;
      const nova = await supabase.from('fichas').insert({ nome: 'Ficha 1' }).select('id').single();
      if (!nova.error) {
        await supabase.from('workout_plans').update({ grupo_id: nova.data.id }).eq('user_id', uid).is('grupo_id', null);
        return void carregar();
      }
    }
    setGrupos(g.data ?? []);
    setFichas(f.data ?? []); setExs(e.data ?? []); setSess(s.data ?? []); setPesos(p.data ?? []); setCargas(c.data ?? []); setCatalogo(k.data ?? []); setCheckins((ck.data ?? []) as CheckinRel[]); setErro('');
  }, [uid]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>) {
    const { error } = await fn();
    if (error) setErro(mensagemErro(error)); else await carregar();
  }

  const meusGrupos = grupos.filter((g) => g.user_id === quem);
  const grupo = meusGrupos.find((g) => g.ativa) ?? meusGrupos[0] ?? null;
  const arquivados = fichas.filter((f) => !f.ativo && f.user_id === uid);
  const minhas = fichas.filter((f) => f.ativo && f.user_id === quem && (!grupo || f.grupo_id === grupo.id));

  async function usarGrupo(g: Grupo) {
    if (!souEu || g.id === grupo?.id) return;
    await rodar(async () => {
      const a = await supabase.from('fichas').update({ ativa: false }).eq('user_id', uid).eq('ativa', true);
      return a.error ? a : await supabase.from('fichas').update({ ativa: true }).eq('id', g.id);
    });
  }
  async function novoGrupo() {
    const nome = prompt('Nome da nova ficha:', `Ficha ${meusGrupos.length + 1}`)?.trim();
    if (!nome) return;
    await rodar(async () => {
      const a = await supabase.from('fichas').update({ ativa: false }).eq('user_id', uid).eq('ativa', true);
      return a.error ? a : await supabase.from('fichas').insert({ nome: nome.slice(0, 40) });
    });
  }
  async function renomearGrupo() {
    if (!grupo) return;
    const nome = prompt('Novo nome da ficha:', grupo.nome)?.trim();
    if (nome) await rodar(async () => await supabase.from('fichas').update({ nome: nome.slice(0, 40) }).eq('id', grupo.id));
  }
  // só a ficha vazia some de vez; com treinos ela fica guardada (basta usar outra)
  const vazias = meusGrupos.filter((g) => g.id !== grupo?.id && !fichas.some((f) => f.grupo_id === g.id));
  const doDia = minhas.find((f) => f.id === fichaHoje) ?? minhas.find((f) => f.dias.includes(dow)) ?? null;
  const sessHoje = doDia ? sess.find((s) => s.ficha_id === doDia.id && s.dia === hoje) : undefined;
  const exDoDia = doDia ? exs.filter((x) => x.ficha_id === doDia.id) : [];

  async function marcarEx(exId: string) {
    if (!doDia || !souEu) return;
    const feitos = sessHoje?.feitos ?? [];
    const novos = feitos.includes(exId) ? feitos.filter((x) => x !== exId) : [...feitos, exId];
    const concluido = exDoDia.length > 0 && exDoDia.every((x) => novos.includes(x.id));
    await rodar(async () => await supabase.from('workout_sessions').upsert({ ficha_id: doDia.id, dia: hoje, feitos: novos, concluido, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id,ficha_id,dia' }));
  }

  const meusPesos = pesos.filter((p) => p.user_id === quem);
  const semana = kcalDaSemana(checkins, quem, hoje);
  const treinosMes = sess.filter((s) => s.user_id === quem && s.concluido && s.dia.slice(0, 7) === hoje.slice(0, 7)).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Saúde</h1></div>
        <div className="flex rounded-full bg-black/40 border border-white/10 p-1 gap-1 text-sm">
          {membros.map((m) => (
            <button key={m.id} onClick={() => { setQuem(m.id); setFichaHoje(null); }} className={`px-4 py-1.5 rounded-full ${quem === m.id ? 'bg-destaque text-sobre' : 'text-suave'}`}>{m.id === uid ? 'Eu' : m.nome}</button>
          ))}
        </div>
      </header>
      <Abas itens={[['treino', 'Treino de hoje e fichas'], ['cargas', 'Evolução das cargas'], ['peso', 'Peso']] as const} atual={aba} mudar={setAba} />
      {erro && <p className="text-sm text-red-400">{erro}</p>}

      {aba === 'treino' && (
        <div className="space-y-4">
          <section className="card py-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-1" aria-label="Calorias gastas na semana">
            <div>
              <p className="text-sm text-suave">Calorias gastas nesta semana{souEu ? '' : ` · ${pessoa?.nome ?? ''}`}</p>
              <p className="text-2xl font-bold tabular-nums">{semana.total.toLocaleString('pt-BR')} kcal</p>
            </div>
            <p className="text-sm text-suave">
              {semana.total > 0 && <>Treino {semana.treino.toLocaleString('pt-BR')} · Cardio {semana.cardio.toLocaleString('pt-BR')} · </>}
              Semana passada {semana.passada.toLocaleString('pt-BR')} kcal
            </p>
          </section>
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="rotulo mb-0">Treino de hoje · {DIAS[dow]}</p>
                <h2 className="text-xl font-semibold">{doDia ? doDia.nome : minhas.length ? 'Livre' : 'Descanso'}</h2>
              </div>
              {minhas.length > 1 && (
                <select className="campo w-auto py-1.5 text-sm" value={doDia?.id ?? ''} onChange={(e) => setFichaHoje(e.target.value || null)} aria-label="Trocar treino de hoje">
                  <option value="">Treino do dia</option>
                  {minhas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              )}
            </div>
            {!doDia ? (minhas.length && souEu ? (
              // treino sem dia marcado: começa direto daqui
              <div className="space-y-2">
                <p className="text-sm text-suave">Nenhum treino marcado para hoje. Vai treinar? Escolha qual:</p>
                {minhas.map((f) => <button key={f.id} className="btn-primario w-full py-4 text-lg" onClick={() => { setFichaHoje(f.id); setTreinando(true); }}><Dumbbell size={20} /> Começar {f.nome}</button>)}
              </div>
            ) : <p className="text-sm text-suave">{minhas.length ? 'Nenhum treino marcado para hoje.' : souEu ? 'Monte os treinos da sua ficha abaixo.' : 'Sem treino cadastrado.'}</p>)
              : exDoDia.length === 0 ? <p className="text-sm text-suave">Essa ficha ainda não tem exercícios.</p> : (
              <>
                <div className="flex items-center gap-3">
                  <div className="h-2 flex-1 rounded-full bg-vazio overflow-hidden"><div className="h-full bg-emerald-400 transition-all" style={{ width: `${((sessHoje?.feitos.length ?? 0) / exDoDia.length) * 100}%` }} /></div>
                  <span className="text-sm tabular-nums">{sessHoje?.feitos.filter((f) => exDoDia.some((x) => x.id === f)).length ?? 0}/{exDoDia.length}</span>
                </div>
                <ul className="divide-y divide-white/8">
                  {exDoDia.map((x) => {
                    const feito = !!sessHoje?.feitos.includes(x.id);
                    return (
                      <li key={x.id} className={`flex items-center gap-3 py-2.5 ${feito ? 'opacity-60' : ''}`}>
                        <Marcar feito={feito} disabled={!souEu} onClick={() => void marcarEx(x.id)} rotulo={feito ? 'Desmarcar exercício' : 'Marcar exercício feito'} />
                        <div className="flex-1 min-w-0">
                          <p className={feito ? 'line-through' : ''}>{x.nome}</p>
                          <p className="text-xs text-suave">{[x.series && `${x.series} séries`, x.repeticoes && `${x.repeticoes} reps`, x.carga, x.unidade === 'placas' && 'placas', !x.carga && !cargas.some((c) => c.user_id === quem && c.nome === x.nome) && 'peso a descobrir'].filter(Boolean).join(' · ')}{x.observacao && ` · ${x.observacao}`}</p>
                        </div>
                        <CargaHoje key={x.id + (cargas.find((c) => c.user_id === quem && c.nome === x.nome && c.dia === hoje)?.carga_kg ?? '')} nome={x.nome} unidade={x.unidade} hoje={hoje} souEu={souEu} rodar={rodar}
                          cargas={cargas.filter((c) => c.user_id === quem && c.nome === x.nome)} />
                      </li>
                    );
                  })}
                </ul>
                {sessHoje?.concluido && <p className="text-sm text-emerald-400 font-medium">Treino concluído! 💪</p>}
                {souEu && <button className="btn-primario w-full py-4 text-lg" onClick={() => setTreinando(true)}><Dumbbell size={20} /> {sessHoje?.feitos.length ? (sessHoje.concluido ? 'Abrir o treino de novo' : 'Continuar treino') : 'Começar treino'}</button>}
                {treinando && souEu && <ModoTreino treino={doDia} exercicios={exDoDia} cargas={cargas.filter((c) => c.user_id === uid)} hoje={hoje} sessao={sessHoje}
                  fechar={() => { setTreinando(false); void carregar(); }} aoMudar={carregar} />}
              </>
            )}
            <p className="text-xs text-suave">{treinosMes} treino(s) concluído(s) neste mês</p>
          </section>

          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="rotulo mb-0">Fichas{!souEu && ` de ${pessoa?.nome}`}</p>
                <p className="text-sm text-suave">A ficha em uso aparece no check-in. Quando mudar de treino, crie a Ficha 2 e as antigas ficam guardadas.</p>
              </div>
              {souEu && <div className="flex gap-2">
                {grupo && <button className="btn-claro px-3 py-1.5 text-sm" onClick={() => void renomearGrupo()}><Pencil size={13} /> Renomear</button>}
                <button className="btn-claro px-3 py-1.5 text-sm" onClick={() => void novoGrupo()}><Plus size={14} /> Nova ficha</button>
              </div>}
            </div>
            <div className="flex flex-wrap gap-2">
              {meusGrupos.map((g) => (
                <button key={g.id} onClick={() => void usarGrupo(g)} disabled={!souEu} aria-pressed={g.id === grupo?.id}
                  className={`flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm transition ${g.id === grupo?.id ? 'border-destaque bg-destaque text-sobre' : 'border-white/10 text-suave hover:text-tinta'}`}>
                  {g.id === grupo?.id ? <Check size={14} /> : <FolderOpen size={14} />} {g.nome}{g.id === grupo?.id && ' · em uso'}
                </button>
              ))}
              {meusGrupos.length === 0 && <span className="text-sm text-suave">Nenhuma ficha ainda.</span>}
            </div>
            {souEu && vazias.map((g) => <button key={g.id} className="block text-sm text-suave hover:text-red-400" onClick={() => confirm(`Apagar a ficha vazia "${g.nome}"?`) && void rodar(async () => await supabase.from('fichas').delete().eq('id', g.id))}>Apagar a ficha vazia "{g.nome}"</button>)}
          </section>
          <div className="flex items-center justify-between"><h2 className="font-bold text-lg">Treinos da {grupo?.nome ?? 'ficha'}</h2></div>
          {souEu && <NovaFicha qtd={minhas.length} grupo={grupo?.id ?? null} rodar={rodar} />}
          <div className="grid md:grid-cols-2 gap-3 items-start">
            {minhas.map((f) => (
              <section key={f.id} className="card space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="font-semibold flex items-center gap-2"><IconeTreino size={16} className="text-apoio" /> {f.nome}</p>
                    <p className="text-xs text-suave">{f.dias.length ? [...f.dias].sort().map((d) => DIAS[d]).join(', ') : 'sem dia fixo'}</p>
                  </div>
                  {souEu && <span className="flex gap-2">
                    <button aria-label="Editar treino" className="text-suave hover:text-tinta" onClick={() => setEditando(editando === f.id ? null : f.id)}><Pencil size={15} /></button>
                    <button aria-label="Arquivar treino" className="text-suave/50 hover:text-red-400" onClick={() => confirm(`Arquivar o treino "${f.nome}"?`) && rodar(async () => await supabase.from('workout_plans').update({ ativo: false }).eq('id', f.id))}><Trash2 size={15} /></button>
                  </span>}
                </div>
                <ul className="text-sm space-y-1">
                  {exs.filter((x) => x.ficha_id === f.id).map((x) => editando === f.id ? <EditarExercicio key={x.id} x={x} rodar={rodar} /> : (
                    <li key={x.id} className="flex items-center justify-between gap-2">
                      <span>{x.nome} <span className="text-suave text-xs">{[x.series && `${x.series}x`, x.repeticoes, x.carga, x.unidade === 'placas' && '(placas)'].filter(Boolean).join(' ')}</span></span>
                    </li>
                  ))}
                </ul>
                {editando === f.id && <EditarFicha ficha={f} qtd={exs.filter((x) => x.ficha_id === f.id).length} rodar={rodar} catalogo={catalogo} />}
              </section>
            ))}
          </div>
          {souEu && arquivados.length > 0 && (
            <details className="card">
              <summary className="cursor-pointer text-sm text-suave">Treinos arquivados ({arquivados.length})</summary>
              <ul className="divide-y divide-white/8 mt-2">{arquivados.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 break-words">{f.nome}</span>
                  <button className="btn-claro px-3 py-1.5 text-sm shrink-0" onClick={() => void rodar(async () => await supabase.from('workout_plans').update({ ativo: true, grupo_id: grupo?.id ?? f.grupo_id }).eq('id', f.id))}>Usar de novo</button></li>))}</ul>
            </details>
          )}
        </div>
      )}

      {aba === 'cargas' && <Evolucao cargas={cargas.filter((c) => c.user_id === quem)} souEu={souEu} rodar={rodar} catalogo={catalogo} hoje={hoje} />}

      {aba === 'peso' && (
        <PesoAba souEu={souEu} pessoa={pessoa} meusPesos={meusPesos} hoje={hoje} rodar={rodar} eu={eu} recarregar={recarregar} />
      )}
    </div>
  );
}

function NovaFicha({ qtd, grupo, rodar }: { qtd: number; grupo: string | null; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void> }) {
  const [nome, setNome] = useState(''); const [dias, setDias] = useState<number[]>([]);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    await rodar(async () => await supabase.from('workout_plans').insert({ nome: nome.trim(), dias, ordem: qtd + 1, grupo_id: grupo }));
    setNome(''); setDias([]);
  }
  return (
    <form onSubmit={salvar} className="card space-y-3">
      <div className="flex gap-2">
        <input className="campo" placeholder="Novo treino (ex.: Peito e Tríceps)" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} />
        <button className="btn-primario shrink-0"><Plus size={16} /> Criar</button>
      </div>
      <DiasSemana dias={dias} mudar={setDias} />
    </form>
  );
}

function DiasSemana({ dias, mudar }: { dias: number[]; mudar: (d: number[]) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-suave mr-1">Dias:</span>
      {DIAS.map((d, i) => (
        <button type="button" key={d} onClick={() => mudar(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i])}
          className={`px-2.5 py-1 rounded-full text-xs border ${dias.includes(i) ? 'bg-destaque border-destaque text-sobre' : 'border-white/10 text-suave'}`}>{d}</button>
      ))}
    </div>
  );
}

/** Exercício da ficha: séries, repetições e carga sem precisar tirar e pôr de novo. */
function EditarExercicio({ x, rodar }: { x: Exercicio; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void> }) {
  const [s, setS] = useState(x.series ? String(x.series) : ''); const [r, setR] = useState(x.repeticoes ?? ''); const [c, setC] = useState(x.carga ?? ''); const [u, setU] = useState<Unidade>(x.unidade);
  const mudou = s !== (x.series ? String(x.series) : '') || r !== (x.repeticoes ?? '') || c !== (x.carga ?? '') || u !== x.unidade;
  return (
    <li className="py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2"><span className="min-w-0 break-words">{x.nome}</span>
        <button aria-label={`Remover ${x.nome}`} className="p-1.5 text-suave hover:text-red-400" onClick={() => confirm(`Tirar "${x.nome}" deste treino? (as cargas registradas continuam)`) && void rodar(async () => await supabase.from('workout_exercises').delete().eq('id', x.id))}><Trash2 size={14} /></button></div>
      <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void rodar(async () => await supabase.from('workout_exercises').update({ series: s ? Number(s) : null, repeticoes: r.trim() || null, carga: c.trim() || null, unidade: u }).eq('id', x.id)); }}>
        <input className="campo min-w-0 flex-1 py-1.5 text-sm" type="number" min={1} max={20} placeholder="Séries" value={s} onChange={(e) => setS(e.target.value)} aria-label={`Séries de ${x.nome}`} />
        <input className="campo min-w-0 flex-1 py-1.5 text-sm" placeholder="Reps" maxLength={20} value={r} onChange={(e) => setR(e.target.value)} aria-label={`Repetições de ${x.nome}`} />
        <input className="campo min-w-0 flex-1 py-1.5 text-sm" placeholder="Carga" maxLength={20} value={c} onChange={(e) => setC(e.target.value)} aria-label={`Carga de ${x.nome}`} />
        <select className="campo w-auto py-1.5 px-1.5 text-sm" value={u} onChange={(e) => setU(e.target.value as Unidade)} aria-label={`Unidade de ${x.nome}`}><option value="kg">kg</option><option value="placas">placas</option></select>
        <button className="btn-claro px-2.5 py-1.5 disabled:opacity-40" disabled={!mudou} aria-label={`Salvar ${x.nome}`}><Check size={15} /></button>
      </form>
    </li>
  );
}

function EditarFicha({ ficha, qtd, rodar, catalogo }: { ficha: Ficha; qtd: number; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void>; catalogo: Catalogo[] }) {
  const [nome, setNome] = useState(''); const [series, setSeries] = useState(''); const [reps, setReps] = useState(''); const [carga, setCarga] = useState('');
  const [grupo, setGrupo] = useState(''); const [unidade, setUnidade] = useState<Unidade>('kg');
  async function add(e?: FormEvent, escolhido?: string) {
    e?.preventDefault();
    const n = (escolhido ?? nome).trim();
    if (!n) return;
    const doCatalogo = catalogo.find((c) => c.nome.toLowerCase() === n.toLowerCase());
    await rodar(async () => await supabase.from('workout_exercises').insert({ ficha_id: ficha.id, nome: doCatalogo?.nome ?? n, exercicio_id: doCatalogo?.id ?? null,
      series: series ? Number(series) : null, repeticoes: reps || null, carga: carga || null, unidade, ordem: qtd + 1 }));
    setNome(''); setCarga('');
  }
  const grupos = GRUPOS.filter((g) => catalogo.some((c) => c.grupo === g));
  return (
    <div className="space-y-3 border-t border-white/8 pt-3">
      <div className="flex items-center gap-1 text-sm text-suave"><NomeEditavel nome={ficha.nome} max={40} salvar={(n) => rodar(async () => await supabase.from('workout_plans').update({ nome: n }).eq('id', ficha.id))}><span>Mudar o nome do treino</span></NomeEditavel></div>
      <DiasSemana dias={ficha.dias} mudar={(d) => void rodar(async () => await supabase.from('workout_plans').update({ dias: d }).eq('id', ficha.id))} />
      <div className="space-y-2">
        <p className="text-xs text-suave">Toque num exercício para pôr na ficha (com as séries e reps abaixo):</p>
        <div className="flex gap-1 overflow-x-auto pb-1">
          {grupos.map((g) => (
            <button type="button" key={g} onClick={() => setGrupo(grupo === g ? '' : g)}
              className={`px-2.5 py-1 rounded-full text-xs border whitespace-nowrap ${grupo === g ? 'bg-destaque border-destaque text-sobre' : 'border-white/10 text-suave'}`}>{g}</button>
          ))}
        </div>
        {grupo && (
          <div className="flex flex-wrap gap-1.5">
            {catalogo.filter((c) => c.grupo === grupo).map((c) => (
              <button type="button" key={c.id} onClick={() => void add(undefined, c.nome)} className="px-3 py-1.5 rounded-xl text-sm bg-white/[0.04] border border-white/10 hover:border-destaque/60">
                <Plus size={12} className="inline -mt-0.5" /> {c.nome}
              </button>
            ))}
          </div>
        )}
      </div>
      <form onSubmit={add} className="grid grid-cols-[1fr_1fr_1fr_auto] sm:grid-cols-[1fr_4rem_5rem_5rem_auto] gap-2">
        <input className="campo max-sm:col-span-4 min-w-0 py-2 text-sm" placeholder="Ou digite o exercício" list={`ex-${ficha.id}`} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} />
        <datalist id={`ex-${ficha.id}`}>{catalogo.map((c) => <option key={c.id} value={c.nome} />)}</datalist>
        <input className="campo min-w-0 py-2 text-sm px-2" type="number" min={1} max={20} placeholder="Séries" value={series} onChange={(e) => setSeries(e.target.value)} />
        <input className="campo min-w-0 py-2 text-sm px-2" placeholder="Reps" value={reps} onChange={(e) => setReps(e.target.value)} maxLength={20} />
        <input className="campo min-w-0 py-2 text-sm px-2" placeholder="Carga" value={carga} onChange={(e) => setCarga(e.target.value)} maxLength={20} />
        <button className="btn-claro px-3" aria-label="Adicionar exercício"><Plus size={15} /></button>
      </form>
      <div className="flex items-center gap-2 text-xs text-suave">Peso em:
        {(['kg', 'placas'] as const).map((k) => <button type="button" key={k} aria-pressed={unidade === k} onClick={() => setUnidade(k)} className={`px-2.5 py-1 rounded-full border ${unidade === k ? 'bg-destaque border-destaque text-sobre' : 'border-white/10'}`}>{k}</button>)}
        <span>(pode deixar a carga em branco e descobrir no treino)</span></div>
      <Link to="/cadastros?aba=exercicios" className="text-xs text-suave underline">Cadastrar ou editar exercícios da lista</Link>
    </div>
  );
}

/** carga de hoje num exercício + comparação com a última vez */
function CargaHoje({ nome, unidade, cargas, hoje, souEu, rodar }: { nome: string; unidade: Unidade; cargas: Carga[]; hoje: string; souEu: boolean; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void> }) {
  const deHoje = cargas.find((c) => c.dia === hoje);
  const anterior = cargas.find((c) => c.dia < hoje);
  const [v, setV] = useState(deHoje ? String(Number(deHoje.carga_kg)).replace('.', ',') : '');
  async function salvar(e?: FormEvent) {
    e?.preventDefault();
    const n = lerKg(v);
    if (n === null) {
      if (!v.trim() && deHoje) await rodar(async () => await supabase.from('exercise_loads').delete().eq('id', deHoje.id));
      return;
    }
    if (deHoje && Number(deHoje.carga_kg) === n) return;
    await rodar(async () => await supabase.from('exercise_loads').upsert({ nome, dia: hoje, carga_kg: n, unidade }, { onConflict: 'household_id,user_id,nome,dia' }));
  }
  const dif = deHoje && anterior && deHoje.unidade === anterior.unidade ? Number(deHoje.carga_kg) - Number(anterior.carga_kg) : null;
  return (
    <div className="flex flex-col items-end gap-0.5 shrink-0">
      {souEu ? (
        <form onSubmit={salvar} className="flex items-center gap-1">
          <input className="campo w-16 py-1 px-2 text-sm text-right tabular-nums" inputMode="decimal" placeholder={anterior ? String(Number(anterior.carga_kg)).replace('.', ',') : unidade === 'placas' ? 'pl' : 'kg'}
            value={v} onChange={(e) => setV(e.target.value)} onBlur={() => void salvar()} aria-label={`Carga de hoje em ${nome} (${unidade})`} />
          <span className="text-xs text-suave">{unidade === 'placas' ? 'pl' : 'kg'}</span>
        </form>
      ) : deHoje && <span className="text-sm tabular-nums">{kg(Number(deHoje.carga_kg), deHoje.unidade)}</span>}
      {dif !== null ? <Tendencia dif={dif} u={unidade} /> : anterior ? <span className="text-[11px] text-suave">última: {kg(Number(anterior.carga_kg), anterior.unidade)}</span> : null}
    </div>
  );
}

function Tendencia({ dif, u }: { dif: number; u: Unidade }) {
  if (dif > 0) return <span className="text-[11px] text-emerald-400 flex items-center gap-0.5"><TrendingUp size={12} /> +{kg(dif, u)}</span>;
  if (dif < 0) return <span className="text-[11px] text-amber-300 flex items-center gap-0.5"><TrendingDown size={12} /> {kg(dif, u)} (caiu)</span>;
  return <span className="text-[11px] text-suave flex items-center gap-0.5"><Minus size={12} /> igual</span>;
}

function Evolucao({ cargas, souEu, rodar, catalogo, hoje }: { cargas: Carga[]; souEu: boolean; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void>; catalogo: Catalogo[]; hoje: string }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [nome, setNome] = useState(''); const [valor, setValor] = useState(''); const [dia, setDia] = useState(hoje); const [reps, setReps] = useState(''); const [un, setUn] = useState<Unidade>('kg');
  const nomes = [...new Set(cargas.map((c) => c.nome))];
  const series = nomes.map((n) => {
    const h = cargas.filter((c) => c.nome === n).sort((a, b) => a.dia.localeCompare(b.dia));
    const v = h.map((c) => Number(c.carga_kg));
    return { nome: n, h, primeira: v[0], ultima: v[v.length - 1], melhor: Math.max(...v), anterior: v.length > 1 ? v[v.length - 2] : null, ultimoDia: h[h.length - 1].dia, u: h[h.length - 1].unidade };
  }).sort((a, b) => b.ultimoDia.localeCompare(a.ultimoDia));

  async function registrar(e: FormEvent) {
    e.preventDefault();
    const n = lerKg(valor);
    if (!nome.trim() || n === null) return;
    await rodar(async () => await supabase.from('exercise_loads').upsert({ nome: nome.trim(), dia, carga_kg: n, unidade: un, repeticoes: reps ? Number(reps) : null }, { onConflict: 'household_id,user_id,nome,dia' }));
    setValor(''); setReps('');
  }

  return (
    <div className="space-y-4">
      <section className="card">
        <p className="text-sm text-suave">Quanto você pegava e quanto pega agora em cada exercício. A carga do dia é anotada no treino de hoje (campo "kg" ao lado de cada exercício){souEu ? ' ou aqui embaixo' : ''}.</p>
      </section>
      {souEu && (
        <form onSubmit={registrar} className="card grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] sm:grid-cols-[1fr_6rem_5rem_9rem_auto] gap-2 items-end">
          <label className="block col-span-2 sm:col-span-1"><span className="rotulo">Exercício</span>
            <input className="campo" list="ex-evolucao" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} required placeholder="Ex.: Leg press" />
            <datalist id="ex-evolucao">{[...new Set([...nomes, ...catalogo.map((c) => c.nome)])].map((n) => <option key={n} value={n} />)}</datalist></label>
          <label className="block"><span className="rotulo">Carga</span><span className="flex gap-1"><input className="campo min-w-0" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required />
            <select className="campo w-auto px-1.5" value={un} onChange={(e) => setUn(e.target.value as Unidade)} aria-label="Unidade"><option value="kg">kg</option><option value="placas">placas</option></select></span></label>
          <label className="block"><span className="rotulo">Reps</span><input className="campo" type="number" min={1} max={100} value={reps} onChange={(e) => setReps(e.target.value)} /></label>
          <label className="block"><span className="rotulo">Dia</span><CampoData valor={dia} mudar={(v) => setDia(v)} max={hoje} required /></label>
          <button className="btn-primario"><Plus size={16} /> Anotar</button>
        </form>
      )}
      {series.length === 0 ? <div className="card text-suave">Nenhuma carga anotada ainda.</div> : (
        <div className="grid md:grid-cols-2 gap-3">
          {series.map((x) => {
            const total = x.ultima - x.primeira;
            const caiu = x.anterior !== null && x.ultima < x.anterior;
            return (
              <section key={x.nome} className="card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{x.nome}</p>
                    <p className="text-xs text-suave">{x.h.length} registro(s) · último em {dataCurta(x.ultimoDia)}</p>
                  </div>
                  {caiu ? <span className="chip bg-amber-300/15 text-amber-300"><TrendingDown size={12} /> Caiu desde a última</span>
                    : total > 0 ? <span className="chip bg-emerald-500/15 text-emerald-400"><TrendingUp size={12} /> Evoluindo</span>
                    : <span className="chip bg-white/5 text-suave"><Minus size={12} /> Estável</span>}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-black/30 py-2"><p className="text-[11px] text-suave">Começou com</p><p className="font-bold tabular-nums">{kg(x.primeira, x.u)}</p></div>
                  <div className="rounded-xl bg-black/30 py-2"><p className="text-[11px] text-suave">Agora</p><p className="font-bold tabular-nums">{kg(x.ultima, x.u)}</p></div>
                  <div className="rounded-xl bg-black/30 py-2"><p className="text-[11px] text-suave">Melhor</p><p className="font-bold tabular-nums">{kg(x.melhor, x.u)}</p></div>
                </div>
                {x.h.length > 1 && <Linha valores={x.h.map((c) => Number(c.carga_kg))} />}
                <p className={`text-sm ${total > 0 ? 'text-emerald-400' : total < 0 ? 'text-amber-300' : 'text-suave'}`}>
                  {total > 0 ? `+${kg(total, x.u)} desde o começo (${Math.round((total / (x.primeira || 1)) * 100)}%)` : total < 0 ? `${kg(total, x.u)} desde o começo` : 'Mesma carga do começo'}
                </p>
                <button className="text-xs text-suave underline" onClick={() => setAberto(aberto === x.nome ? null : x.nome)}>{aberto === x.nome ? 'Esconder histórico' : 'Ver histórico'}</button>
                {aberto === x.nome && (
                  <ul className="text-sm divide-y divide-white/8">
                    {[...x.h].reverse().map((c) => (
                      <li key={c.id} className="flex items-center justify-between py-1.5">
                        <span className="text-suave">{dataCurta(c.dia)}/{c.dia.slice(2, 4)}</span>
                        <span className="tabular-nums">{kg(Number(c.carga_kg), c.unidade)}{c.repeticoes ? ` × ${c.repeticoes}` : ''}</span>
                        {souEu && <button aria-label="Apagar registro" className="text-suave/50 hover:text-red-400" onClick={() => confirm('Apagar este registro de carga?') && rodar(async () => await supabase.from('exercise_loads').delete().eq('id', c.id))}><Trash2 size={13} /></button>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** linha simples da evolução (sem eixo: os números estão nos quadros acima) */
function Linha({ valores }: { valores: number[] }) {
  const min = Math.min(...valores), max = Math.max(...valores), amp = max - min || 1;
  const pts = valores.map((v, i) => [(i / (valores.length - 1)) * 300, 52 - ((v - min) / amp) * 44]);
  return (
    <svg viewBox="-6 0 312 60" className="w-full h-14" role="img" aria-label={`Evolução: ${valores.map((v) => kg(v)).join(', ')}`}>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#338ced" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4" fill="#338ced" stroke="#0c1428" strokeWidth="2"><title>{kg(valores[i])}</title></circle>)}
    </svg>
  );
}

function PesoAba({ souEu, pessoa, meusPesos, hoje, rodar, eu, recarregar }: {
  souEu: boolean; pessoa?: { nome: string; peso_inicial?: number | string | null; peso_meta?: number | string | null; altura_cm?: number | null; frequencia_peso_dias?: number };
  meusPesos: Peso[]; hoje: string; rodar: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void>;
  eu: { id: string; peso_meta?: number | string | null; frequencia_peso_dias?: number; altura_cm?: number | null } | null; recarregar: () => Promise<void>;
}) {
  const [peso, setPeso] = useState('');
  const [meta, setMeta] = useState(String(eu?.peso_meta ?? '').replace('.', ','));
  const [freq, setFreq] = useState(eu?.frequencia_peso_dias ?? 7);
  const [salvo, setSalvo] = useState('');
  const atual = meusPesos[0] ? Number(meusPesos[0].peso_kg) : null;
  const inicial = pessoa?.peso_inicial ? Number(pessoa.peso_inicial) : meusPesos.length ? Number(meusPesos[meusPesos.length - 1].peso_kg) : null;
  const metaN = pessoa?.peso_meta ? Number(pessoa.peso_meta) : null;
  const imc = atual && pessoa?.altura_cm ? atual / (Number(pessoa.altura_cm) / 100) ** 2 : null;
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const proxima = meusPesos[0] ? (pessoa?.frequencia_peso_dias ?? 7) - diasAte(meusPesos[0].dia, hoje) : 0;
  const pontos = [...meusPesos].reverse().slice(-20);
  const min = Math.min(...pontos.map((p) => Number(p.peso_kg)), metaN ?? Infinity), max = Math.max(...pontos.map((p) => Number(p.peso_kg)), metaN ?? -Infinity);

  async function registrar(e: FormEvent) {
    e.preventDefault();
    const n = Number(peso.replace(',', '.'));
    if (!(n >= 20 && n <= 400)) return;
    await rodar(async () => await supabase.from('body_metrics').upsert({ dia: hoje, peso_kg: n }, { onConflict: 'household_id,user_id,dia' }));
    setPeso('');
  }
  async function salvarPrefs(e: FormEvent) {
    e.preventDefault();
    const m = meta.trim() ? Number(meta.replace(',', '.')) : null;
    const { error } = await supabase.from('profiles').update({ peso_meta: m, frequencia_peso_dias: freq }).eq('id', eu!.id);
    if (!error) { await recarregar(); setSalvo('Salvo.'); }
  }

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Num t="Peso atual" v={atual ? `${fmt(atual)} kg` : '—'} s={meusPesos[0] ? `em ${dataCurta(meusPesos[0].dia)}` : 'sem registro'} />
        <Num t="Começou com" v={inicial ? `${fmt(inicial)} kg` : '—'} s={atual && inicial ? `${atual - inicial > 0 ? '+' : ''}${fmt(atual - inicial)} kg` : ''} />
        <Num t="Meta" v={metaN ? `${fmt(metaN)} kg` : '—'} s={atual && metaN ? `faltam ${fmt(Math.abs(atual - metaN))} kg` : ''} />
        <Num t="IMC" v={imc ? fmt(imc) : '—'} s={pessoa?.altura_cm ? `altura ${pessoa.altura_cm} cm` : 'informe a altura no Perfil'} />
      </section>
      {souEu && (
        <form onSubmit={registrar} className="card flex flex-wrap items-end gap-3">
          <label className="block flex-1 min-w-40"><span className="rotulo">Peso de hoje (kg)</span>
            <input className="campo text-lg font-semibold" inputMode="decimal" placeholder="Ex.: 82,4" value={peso} onChange={(e) => setPeso(e.target.value)} /></label>
          <button className="btn-primario"><IconePeso size={16} /> Registrar</button>
          <p className="w-full text-xs text-suave">{meusPesos[0] ? (proxima > 0 ? `Próxima pesagem em ${proxima} dia(s).` : 'Já está na hora de se pesar.') : 'Registre seu primeiro peso.'}</p>
        </form>
      )}
      {pontos.length > 1 && (
        <section className="card">
          <h2 className="font-bold text-lg mb-3">Evolução</h2>
          <svg viewBox="0 0 300 100" className="w-full h-40" preserveAspectRatio="none" role="img" aria-label="Gráfico de evolução do peso">
            {metaN && <line x1="0" x2="300" y1={90 - ((metaN - min) / (max - min || 1)) * 80} y2={90 - ((metaN - min) / (max - min || 1)) * 80} stroke="#22d3ee" strokeDasharray="4 4" strokeOpacity="0.5" />}
            <polyline fill="none" stroke="#3d7bff" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
              points={pontos.map((p, i) => `${(i / (pontos.length - 1)) * 300},${90 - ((Number(p.peso_kg) - min) / (max - min || 1)) * 80}`).join(' ')} />
          </svg>
          <p className="text-xs text-suave mt-1">{dataCurta(pontos[0].dia)} → {dataCurta(pontos[pontos.length - 1].dia)}{metaN && ' · linha tracejada = meta'}</p>
        </section>
      )}
      {souEu && (
        <form onSubmit={salvarPrefs} className="card grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <label className="block"><span className="rotulo">Meta de peso (kg)</span><input className="campo" inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value)} placeholder="Ex.: 76" /></label>
          <label className="block"><span className="rotulo">Me lembrar de pesar</span>
            <select className="campo" value={freq} onChange={(e) => setFreq(Number(e.target.value))}>{FREQ.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
          <button className="btn-claro">Salvar</button>
          {salvo && <p className="text-xs text-emerald-400 sm:col-span-3">{salvo}</p>}
        </form>
      )}
      {meusPesos.length > 0 && (
        <section className="card">
          <h2 className="font-bold text-lg mb-2">Histórico</h2>
          <ul className="divide-y divide-white/8 text-sm">
            {meusPesos.slice(0, 15).map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <span className="text-suave">{p.dia.split('-').reverse().join('/')}</span>
                <span className="flex items-center gap-3"><b className="tabular-nums">{fmt(Number(p.peso_kg))} kg</b>
                  {souEu && <button aria-label="Apagar registro" className="text-suave/40 hover:text-red-400" onClick={() => confirm('Apagar este registro de peso?') && rodar(async () => await supabase.from('body_metrics').delete().eq('id', p.id))}><Trash2 size={13} /></button>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Num({ t, v, s }: { t: string; v: string; s: string }) {
  return <div className="card p-4"><p className="rotulo">{t}</p><p className="text-2xl font-bold tabular-nums">{v}</p><p className="text-xs text-suave">{s}</p></div>;
}
