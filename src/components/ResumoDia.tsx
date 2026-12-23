import { useState, type FormEvent } from 'react';
import { corpoDoDia } from '../lib/checkin';
import { duracao } from '../lib/relatorios';
import type { Checkin } from '../lib/tipos';
import { IconeCardio, IconePrato, IconeTreino } from './Icones';

const kcal = (n: number) => `${n.toLocaleString('pt-BR')} kcal`;
const DIETA = { seguiu: 'Seguiu o plano', parcial: 'Mais ou menos', livre: 'Refeição livre', nao: 'Fugiu do plano' };

/** Depois do check-in: quanto tempo e quantas calorias o dia teve, e um jeito rápido de completar o que faltou. */
export function ResumoDia({ c, salvar, salvando }: { c: Checkin; salvar: (d: Partial<Checkin>) => Promise<void>; salvando: boolean }) {
  const [abrir, setAbrir] = useState(false);
  const n = corpoDoDia(c), cardios = c.cardio ? c.cardios ?? [] : [];
  const linhas = [
    { I: IconeTreino, nome: c.treino ? c.treino_tipo ?? 'Treino' : c.feriado ? 'Academia fechada' : 'Sem treino', min: n.treinoMin, k: n.treinoKcal, feito: !!c.treino },
    { I: IconeCardio, nome: cardios.length ? cardios.map((x) => x.tipo).join(' + ') : c.cardio ? 'Cardio' : 'Sem cardio', min: n.cardioMin, k: n.cardioKcal, feito: !!c.cardio },
  ];
  const falta = (c.treino && (!c.treino_min || !c.treino_kcal)) || cardios.some((x) => !x.kcal || !x.minutos) || !c.dieta_kcal;
  return (
    <div className="mt-4 space-y-3">
      {(n.tempo > 0 || n.gasto > 0) && (
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-black/25 border border-white/8 p-3">
          <div><p className="text-xs text-suave">Cuidando do corpo</p><p className="text-xl font-extrabold tabular-nums">{n.tempo ? duracao(n.tempo) : '—'}</p></div>
          <div><p className="text-xs text-suave">Calorias gastas</p><p className="text-xl font-extrabold tabular-nums">{n.gasto ? kcal(n.gasto) : '—'}</p></div>
        </div>
      )}
      <ul className="divide-y divide-white/8 text-sm">
        {linhas.map(({ I, nome, min, k, feito }) => (
          <li key={nome} className="flex items-center gap-3 py-2"><I size={18} className="text-apoio shrink-0" /><span className="flex-1 min-w-0 break-words">{nome}</span>
            {feito && <span className="text-right tabular-nums text-suave">{[min && duracao(min), k && kcal(k)].filter(Boolean).join(' · ') || 'feito'}</span>}</li>
        ))}
        <li className="flex items-center gap-3 py-2"><IconePrato size={18} className="text-apoio shrink-0" /><span className="flex-1">{c.dieta ? DIETA[c.dieta] : 'Comida'}</span>
          {n.comidaKcal && <span className="tabular-nums text-suave">comeu {kcal(n.comidaKcal)}</span>}</li>
      </ul>
      {abrir ? <Completar c={c} salvando={salvando} salvar={async (d) => { await salvar(d); setAbrir(false); }} fechar={() => setAbrir(false)} />
        : falta && <button type="button" className="btn-claro" onClick={() => setAbrir(true)}>Completar tempo e calorias</button>}
    </div>
  );
}

function Completar({ c, salvar, salvando, fechar }: { c: Checkin; salvar: (d: Partial<Checkin>) => Promise<void>; salvando: boolean; fechar: () => void }) {
  const cardios = c.cardio ? c.cardios ?? [] : [];
  const [v, setV] = useState<Record<string, string>>(() => ({ tm: String(c.treino_min ?? ''), tk: String(c.treino_kcal ?? ''), ck: String(c.dieta_kcal ?? ''),
    ...Object.fromEntries(cardios.flatMap((x, i) => [[`m${i}`, String(x.minutos ?? '')], [`k${i}`, String(x.kcal ?? '')]])) }));
  const num = (k: string, max: number) => { const n = Number(v[k]); return n > 0 ? Math.min(max, n) : null; };
  const campo = (k: string, rotulo: string, unidade: string) => (
    <label key={k} className="block min-w-0"><span className="rotulo">{rotulo}</span>
      <span className="flex items-center gap-2"><input className="campo tabular-nums min-w-0" inputMode="numeric" placeholder="—" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, '').slice(0, 5) })} /><span className="text-xs text-suave">{unidade}</span></span></label>
  );
  function enviar(e: FormEvent) {
    e.preventDefault();
    void salvar({ ...(c.treino ? { treino_min: num('tm', 600), treino_kcal: num('tk', 5000) } : {}),
      ...(cardios.length ? { cardios: cardios.map((x, i) => ({ ...x, minutos: num(`m${i}`, 600), kcal: num(`k${i}`, 5000) })) } : {}), dieta_kcal: num('ck', 15000) });
  }
  return (
    <form onSubmit={enviar} className="space-y-3 rounded-2xl bg-black/25 border border-white/8 p-3">
      <div className="grid grid-cols-2 gap-3">
        {c.treino && <>{campo('tm', 'Treino', 'min')}{campo('tk', 'Treino', 'kcal')}</>}
        {cardios.map((x, i) => [campo(`m${i}`, x.tipo, 'min'), campo(`k${i}`, x.tipo, 'kcal')])}
        {campo('ck', 'O que comi', 'kcal')}
      </div>
      <div className="flex gap-2"><button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}
