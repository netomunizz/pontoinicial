import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Droplet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { CARDIOS, TREINOS, diaDeCostume, fimDeSemana } from '../lib/checkin';
import { useFeriado } from '../lib/feriados';
import type { Cardio, Checkin, Dieta } from '../lib/tipos';
import { IconeCardio, IconePrato, IconeTreino } from './Icones';
import { Marca } from './Marca';
import { ResumoDia } from './ResumoDia';

type Passo = 'treino' | 'cardio' | 'dieta' | 'agua';
const PASSOS: { k: Passo; nome: string; Icone: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { k: 'treino', nome: 'Treino', Icone: IconeTreino }, { k: 'cardio', nome: 'Cardio', Icone: IconeCardio },
  { k: 'dieta', nome: 'Comida', Icone: IconePrato }, { k: 'agua', nome: 'Água', Icone: Droplet },
];
const DIETA: [Dieta, string][] = [['seguiu', 'Segui o plano'], ['parcial', 'Mais ou menos'], ['livre', 'Refeição livre'], ['nao', 'Fugi hoje']];
const DITO: Record<Dieta, string> = { seguiu: 'Seguiu', parcial: 'Parcial', livre: 'Livre', nao: 'Fugiu' };

/** feriado: não treinou, mas não foi descanso */
const FECHADA: Partial<Checkin> = { treino: false, feriado: true, treino_tipo: null, treino_kcal: null, treino_min: null, ficha: null };

/** O check-in do dia em quatro perguntas, uma de cada vez. Cada toque salva e passa para a próxima. */
export function Ritual({ uid, hoje, checkin, historico, agua, metaAgua, dias, parAcendeu, recarregar }: {
  uid: string; hoje: string; checkin: Checkin | null; historico: Checkin[]; agua: number; metaAgua: number; dias: number; parAcendeu: string | null;
  recarregar: () => Promise<void>;
}) {
  const [ficha, setFicha] = useState<{ nome: string; treinos: string[]; hoje: string | null } | null>(null);
  const [tipos, setTipos] = useState<string[]>(CARDIOS);
  const [escolhido, setEscolhido] = useState<Passo | null>(null);
  const [depois, setDepois] = useState<Passo[]>([]);
  const [cardio, setCardio] = useState<string | null>(null);
  const [tempo, setTempo] = useState(false); // acabou de marcar o treino: pergunta quanto durou
  const [umPorUm, setUmPorUm] = useState(false);
  const feriado = useFeriado(hoje);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [f, c] = await Promise.all([
      supabase.from('fichas').select('id,nome').eq('user_id', uid).eq('ativa', true).maybeSingle(),
      supabase.from('cardio_tipos').select('nome').order('nome'),
    ]);
    if (c.data?.length) setTipos(c.data.map((x) => x.nome));
    if (!f.data) return;
    const t = await supabase.from('workout_plans').select('nome,dias').eq('grupo_id', f.data.id).eq('ativo', true).order('ordem').order('criado_em');
    if (t.data?.length) setFicha({ nome: f.data.nome, treinos: t.data.map((x) => x.nome), hoje: t.data.find((x) => (x.dias ?? []).includes(new Date().getDay()))?.nome ?? null });
  }, [uid]);
  useEffect(() => { void carregar(); }, [carregar]);

  // o treino marcado para hoje (ou o próximo da ficha) vem primeiro; os cardios, do mais usado para o menos
  const lista = ficha?.treinos ?? TREINOS;
  const ultimo = historico.filter((c) => c.treino && c.treino_tipo && c.dia < hoje).sort((a, b) => b.dia.localeCompare(a.dia))[0]?.treino_tipo;
  const proximo = ficha?.hoje ? lista.indexOf(ficha.hoje) : lista.length ? (lista.indexOf(ultimo ?? '') + 1) % lista.length : 0;
  const treinos = lista.map((_, i) => lista[(proximo + i) % lista.length]);
  const usos = (t: string) => historico.reduce((n, c) => n + (c.cardios ?? []).filter((x) => x.tipo === t).length, 0);
  const cardiosOrd = [...tipos].sort((a, b) => usos(b) - usos(a)).slice(0, 6);

  const resposta: Record<Passo, string | null> = {
    treino: checkin?.treino == null ? null : checkin.treino ? checkin.treino_tipo ?? 'Feito' : checkin.feriado ? 'Fechada' : 'Descanso',
    cardio: checkin?.cardio == null ? null : checkin.cardio ? (checkin.cardios?.length ? `${checkin.cardios.reduce((t, c) => t + (c.minutos ?? 0), 0)} min` : 'Feito') : 'Sem',
    dieta: checkin?.dieta ? DITO[checkin.dieta] : null,
    agua: agua >= metaAgua && metaAgua > 0 ? 'Meta' : agua > 0 ? `${(agua / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L` : null,
  };
  const pronto: Record<Passo, boolean> = { treino: resposta.treino !== null, cardio: resposta.cardio !== null, dieta: resposta.dieta !== null, agua: agua >= metaAgua };
  const feitos = PASSOS.filter((p) => pronto[p.k]).length;
  const corpo = pronto.treino && pronto.cardio && pronto.dieta;
  // nada respondido ainda: oferece o dia inteiro num toque só
  const costume = !umPorUm && !escolhido && !pronto.treino && !pronto.cardio && !pronto.dieta && !feriado && !fimDeSemana(hoje) ? diaDeCostume(historico.filter((c) => c.dia < hoje), treinos[0]) : null;
  const passo = tempo ? 'treino' : escolhido ?? PASSOS.find((p) => !pronto[p.k] && !depois.includes(p.k))?.k ?? null;

  async function gravar(fn: () => PromiseLike<{ error: unknown }>) {
    setErro(''); setSalvando(true);
    const { error } = await fn();
    if (error) { setErro(mensagemErro(error)); setSalvando(false); return false; }
    if ('vibrate' in navigator) navigator.vibrate?.(10);
    await recarregar();
    setEscolhido(null); setCardio(null); setTempo(false); setSalvando(false); return true;
  }
  const minutosAntes = [...historico].sort((a, b) => b.dia.localeCompare(a.dia)).find((c) => c.treino_min && c.treino_tipo === checkin?.treino_tipo && c.dia < hoje)?.treino_min ?? 60;
  const salvar = (dados: Partial<Checkin>) => gravar(() => supabase.from('daily_checkins').upsert({ ...dados, user_id: uid, dia: hoje }, { onConflict: 'household_id,user_id,dia' }));
  const beber = (ml: number) => gravar(async () => { const r = await supabase.from('water_logs').insert({ dia: hoje, ml }); if (!r.error && ml < metaAgua - agua) setDepois((d) => [...d, 'agua']); return r; });
  // soma ao que já foi lançado no dia (corrida + bicicleta); o mesmo tipo só troca o tempo
  const salvarCardio = (minutos: number) => {
    const antes = checkin?.cardio ? checkin.cardios ?? [] : [];
    const c: Cardio[] = antes.some((x) => x.tipo === cardio) ? antes.map((x) => (x.tipo === cardio ? { ...x, minutos } : x)) : [...antes, { tipo: cardio!, minutos }];
    return salvar({ cardio: true, cardios: c, cardio_tipo: c[0].tipo });
  };
  const pular = () => { if (passo) setDepois((d) => [...d, passo]); setEscolhido(null); setCardio(null); setTempo(false); };

  const opcao = 'rounded-full bg-white/7 px-4 py-2.5 text-[15px] font-medium transition active:scale-[0.97] hover:bg-white/14 disabled:opacity-50';
  const principal = 'rounded-full bg-destaque text-sobre px-5 py-2.5 text-[15px] font-semibold transition active:scale-[0.97] hover:brightness-110 disabled:opacity-50';
  const b = (rotulo: string, onClick: () => void, forte = false) => <button key={rotulo} type="button" disabled={salvando} className={forte ? principal : opcao} onClick={onClick}>{rotulo}</button>;

  return (
    <section className="card p-0 overflow-hidden" aria-label="Check-in de hoje">
      <div className="relative grid grid-cols-4 px-2 pt-5 pb-3">
        {PASSOS.map(({ k, nome, Icone }, i) => (
          <button key={k} type="button" onClick={() => { setEscolhido(k); setCardio(null); setTempo(false); }} aria-label={`${nome}: ${resposta[k] ?? 'falta responder'}`} aria-current={passo === k ? 'step' : undefined}
            className="relative flex flex-col items-center gap-1.5 text-xs">
            {i > 0 && <span className={`absolute right-1/2 top-6 -translate-y-1/2 w-full h-1 transition-colors duration-500 ${pronto[k] && pronto[PASSOS[i - 1].k] ? 'bg-destaque' : 'bg-vazio'}`} />}
            <span key={pronto[k] ? 'sim' : 'nao'} className={`relative z-10 grid place-items-center size-12 rounded-full transition-colors duration-300 ${pronto[k] ? 'acender bg-destaque text-sobre [&_*]:[fill-opacity:0]' : passo === k ? 'bg-cartao text-tinta outline-2 outline-destaque-forte' : 'bg-vazio text-suave'}`}><Icone size={22} /></span>
            <span className={`max-w-full truncate px-1 ${pronto[k] ? 'text-tinta' : 'text-suave'}`}>{resposta[k] ?? nome}</span>
          </button>
        ))}
      </div>

      <div className="px-5 pb-5 pt-2 min-h-[10.5rem] flex flex-col justify-center" aria-live="polite">
        {costume ? (
          <div className="entrar space-y-3.5">
            <h2 className="text-xl font-bold">Hoje foi igual ao de costume?</h2>
            <p className="text-suave">{[`${costume.treino_tipo}${costume.treino_min ? ` ${costume.treino_min} min` : ''}`, ...costume.cardios.map((c) => `${c.tipo}${c.minutos ? ` ${c.minutos} min` : ''}`), costume.dieta && `comida: ${DIETA.find((d) => d[0] === costume.dieta)![1].toLowerCase()}`].filter(Boolean).join(' · ')}</p>
            <div className="flex flex-wrap gap-2">
              {b('Sim, salvar tudo', () => void salvar({ ...costume, ficha: ficha?.nome ?? null }), true)}
              {b('Responder um por um', () => setUmPorUm(true))}
              {b('Academia fechada', () => void salvar(FECHADA))}
            </div>
            {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
          </div>
        ) : passo === null ? (
          feitos === 4 ? (
            <div className="flex items-center gap-4">
              <Marca animada className="h-20 w-auto shrink-0" />
              <div><h2 className="text-2xl font-extrabold leading-tight">Dia completo.</h2>
                <p className="text-suave mt-1">{dias > 1 ? `São ${dias} dias no seu caminho.` : 'Seu caminho começa aqui.'}{parAcendeu ? ` ${parAcendeu} também passou por aqui hoje.` : ''}</p></div>
            </div>
          ) : (
            <div><h2 className="text-xl font-bold">Por agora, é isso.</h2>
              <p className="text-suave mt-1">Quando quiser, toque no ponto que falta.</p></div>
          )
        ) : (
          <div key={passo + (cardio ?? '') + tempo} className="entrar space-y-3.5">
            <h2 className="text-xl font-bold">
              {passo === 'treino' ? (tempo ? 'Quanto tempo de treino?' : 'Treinou hoje?') : passo === 'cardio' ? (cardio ? `${cardio}: quanto tempo?` : 'Fez algum cardio?') : passo === 'dieta' ? 'Como foi a comida?'
                : agua > 0 ? `Já foram ${resposta.agua} de ${(metaAgua / 1000).toLocaleString('pt-BR')} L de água` : 'E a água?'}
            </h2>
            {passo === 'treino' && !tempo && feriado && <p className="text-suave">Hoje é feriado: {feriado}. A academia abriu?</p>}
            <div className="flex flex-wrap gap-2">
              {passo === 'treino' && !tempo && feriado && b('Academia fechada', () => void salvar(FECHADA), true)}
              {passo === 'treino' && tempo && [...new Set([minutosAntes, 30, 45, 60, 75, 90])].sort((x, y) => x - y).map((n) => b(`${n} min`, () => void salvar({ treino_min: n }), n === minutosAntes))}
              {passo === 'treino' && !tempo && <>
                {treinos.slice(0, 6).map((t, i) => b(t, () => void salvar({ treino: true, treino_tipo: t, ficha: ficha?.nome ?? null, feriado: false }).then((ok) => { if (ok) setTempo(true); }), i === 0 && !feriado))}
                {b('Hoje não', () => void salvar({ ...FECHADA, feriado: false }))}
                {!feriado && b('Academia fechada', () => void salvar(FECHADA))}
              </>}
              {passo === 'cardio' && !cardio && <>
                {b('Hoje não', () => void salvar({ cardio: false, cardios: [], cardio_tipo: null }), true)}
                {cardiosOrd.map((t) => b(t, () => setCardio(t)))}
              </>}
              {passo === 'cardio' && cardio && [10, 15, 20, 30, 45, 60].map((n) => b(`${n} min`, () => void salvarCardio(n), n === 30))}
              {passo === 'dieta' && DIETA.map(([k, r], i) => b(r, () => void salvar({ dieta: k }), i === 0))}
              {passo === 'agua' && (agua >= metaAgua ? <p className="text-suave">Meta batida. Para corrigir, abra o check-in completo.</p> : <>
                {b('Bebi tudo', () => void beber(metaAgua - agua), true)}
                {[250, 500, 1000].filter((n) => n < metaAgua - agua).map((n) => b(n === 1000 ? '+1 L' : `+${n} ml`, () => void beber(n)))}
              </>)}
            </div>
            {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
          </div>
        )}
        {passo === null && corpo && checkin && <ResumoDia c={checkin} salvando={salvando} salvar={async (d) => { await salvar(d); }} />}
        <div className="flex items-center justify-between mt-4 text-sm text-suave">
          <Link to="/hoje" className="flex items-center hover:text-tinta py-1">Calorias e detalhes <ChevronRight size={15} /></Link>
          {passo && !costume && <button type="button" className="hover:text-tinta py-1 px-2 -mr-2" onClick={pular}>{tempo ? 'Pular' : escolhido && pronto[passo] ? 'Voltar' : 'Depois'}</button>}
        </div>
      </div>
    </section>
  );
}
