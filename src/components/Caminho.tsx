import { Link } from 'react-router-dom';
import { diasEntre, inicioSemana, somarDias } from '../lib/datas';
import { caminho } from '../lib/constancia';
import type { Perfil } from '../lib/tipos';

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** O caminho: cada dia é um ponto, dias seguidos se ligam. Uma metade é sua, a outra é do seu par. */
export function Caminho({ checkins, pessoas, uid, hoje }: { checkins: { user_id: string; dia: string }[]; pessoas: Perfil[]; uid: string; hoje: string }) {
  const inicio = somarDias(inicioSemana(hoje), -28);
  const dias = diasEntre(inicio, somarDias(inicio, 34));
  const eu = pessoas.find((p) => p.id === uid), par = pessoas.find((p) => p.id !== uid);
  const de = (id?: string) => new Set(id ? checkins.filter((c) => c.user_id === id).map((c) => c.dia) : []);
  const meus = de(eu?.id), dela = de(par?.id);
  const aceso = (d: string) => meus.has(d) || dela.has(d);
  const cores = [eu && { p: eu, cor: 'bg-luz', dias: meus }, par && { p: par, cor: 'bg-par', dias: dela }].filter((x) => !!x);

  return (
    <section className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
        <h2 className="font-bold text-lg">O caminho</h2>
        <p className="text-xs text-suave">últimas 5 semanas</p>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-suave mb-1" aria-hidden="true">{['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((x, i) => <span key={i}>{x}</span>)}</div>
      <div className="grid grid-cols-7 gap-y-1.5">
        {dias.map((d, i) => {
          const m = meus.has(d), p = dela.has(d), futuro = d > hoje, n = Number(d.slice(8));
          const liga = i % 7 > 0 && aceso(d) && aceso(dias[i - 1]);
          const quem = [m && 'você', p && par?.nome.split(' ')[0]].filter(Boolean).join(' e ');
          const conteudo = (
            <>
              {liga && <span className="absolute right-1/2 top-1/2 -translate-y-1/2 w-full h-1 bg-vazio" />}
              <span className={`relative z-10 grid place-items-center size-8 rounded-full text-xs tabular-nums ${m || p ? 'font-bold text-[#0a0f1f]' : futuro ? 'text-suave/50' : 'bg-vazio/60 text-suave'} ${m && !p ? 'bg-luz' : p && !m ? 'bg-par' : ''} ${d === hoje ? 'outline-2 outline-offset-2 outline-tinta/70' : ''}`}
                style={m && p ? { background: 'linear-gradient(105deg, var(--color-luz) 50%, var(--color-par) 50%)' } : undefined}>
                {n === 1 && !(m || p) ? MES[Number(d.slice(5, 7)) - 1] : n}
              </span>
            </>
          );
          return futuro ? <span key={d} className="relative grid place-items-center h-9">{conteudo}</span>
            : <Link key={d} to={`/hoje?dia=${d}`} className="relative grid place-items-center h-9" aria-label={`Dia ${n}/${d.slice(5, 7)}: ${quem ? `check-in de ${quem}` : 'sem check-in'}`}>{conteudo}</Link>;
        })}
      </div>
      <div className="mt-4 pt-3 border-t border-white/8 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {cores.map(({ p, cor, dias: ds }) => {
          const c = caminho(ds, hoje);
          return (
            <span key={p.id} className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${cor}`} />
              {p.id === uid ? 'Você' : p.nome.split(' ')[0]} <b className="tabular-nums">{c.dias} {c.dias === 1 ? 'dia' : 'dias'}</b>
              {c.folgas.length > 0 && <span className="text-suave">+ {c.folgas.length} {c.folgas.length === 1 ? 'folga' : 'folgas'}</span>}
            </span>
          );
        })}
      </div>
      <p className="text-xs text-suave mt-2">Perder um dia não zera: vira folga (uma a cada 6 dias).</p>
    </section>
  );
}
