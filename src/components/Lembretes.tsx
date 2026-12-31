import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BriefcaseBusiness, Cake, CalendarHeart, ChevronDown, HandCoins, Plus, Trash2, Truck } from 'lucide-react';
import { NovoItem } from './Agenda';
import { Dono, Marcar, dataCurta } from './ui';
import { acontecendo, textoPeriodo } from '../lib/periodo';

export interface Lembrete { chave: string; tipo: 'lembrete' | 'data' | 'aniversario' | 'empreender' | 'pedido' | 'cobrar'; ir?: string; titulo: string; dia: string; ate?: string; n: number; feito: boolean; dono: string; casal: boolean; marcar?: () => void; apagar?: { pergunta: string; fazer: () => void } }

/** Primeiro do Início: os comuns e os do Empreender dos dois. Concluído sai da lista e vai para "Concluídos". */
export function Lembretes({ itens: todos, hoje, uid, nomeDe, recarregar }: { itens: Lembrete[]; hoje: string; uid: string; nomeDe: (id: string) => string; recarregar: () => Promise<void> }) {
  const [novo, setNovo] = useState(false);
  const [verFeitos, setVerFeitos] = useState(false);
  const itens = todos.filter((x) => !x.feito), feitos = todos.filter((x) => x.feito).sort((a, b) => b.dia.localeCompare(a.dia));
  const botao = <button type="button" className="btn-claro px-3 py-1.5 text-sm" onClick={() => setNovo(true)}><Plus size={14} /> Lembrete</button>;
  const form = novo && <NovoItem hoje={hoje} onCancelar={() => setNovo(false)} onFeito={async () => { setNovo(false); await recarregar(); }} />;
  if (!itens.length && !feitos.length) return <div>{form || botao}</div>;
  return (
    <section className="card space-y-2">
      <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-lg">Lembretes</h2>{!novo && botao}</div>
      {form}
      {!itens.length && <p className="text-sm text-suave">Nada para os próximos dias.</p>}
      <ul className="divide-y divide-white/8">
        {itens.map((x) => (
          <li key={x.chave} className={`flex items-center gap-3 py-2.5 ${x.feito ? 'opacity-50' : ''}`}>
            {x.marcar ? <Marcar feito={x.feito} onClick={x.marcar} rotulo={`${x.feito ? 'Desmarcar' : 'Marcar como feito:'} ${x.titulo}`} />
              : <span className="grid place-items-center size-7 shrink-0 rounded-full bg-destaque-suave text-apoio">{x.tipo === 'aniversario' ? <Cake size={15} /> : x.tipo === 'cobrar' ? <HandCoins size={15} /> : <CalendarHeart size={15} />}</span>}
            {(x.tipo === 'empreender' || x.tipo === 'pedido') && <span className="sr-only">Empreender</span>}
            <div className="flex-1 min-w-0">
              <p className={`break-words leading-snug ${x.feito ? 'line-through' : ''}`}>{x.titulo}</p>
              <p className="text-xs text-suave flex flex-wrap items-center gap-1.5">
                {x.ate ? <span className={x.feito ? '' : acontecendo(x.dia, x.ate, hoje) ? 'text-emerald-400' : x.ate < hoje ? 'text-red-400' : x.n <= 1 ? 'text-amber-300' : ''}>{textoPeriodo(x.dia, x.ate, hoje)} · {dataCurta(x.dia)} a {dataCurta(x.ate)}</span>
                : <span className={x.feito ? '' : x.tipo === 'cobrar' ? 'text-amber-300' : x.n < 0 ? 'text-red-400' : x.n <= 1 ? 'text-amber-300' : ''}>{x.tipo === 'cobrar' ? `entregue ${x.n >= 0 ? 'hoje' : x.n === -1 ? 'ontem' : `há ${-x.n} dias`}, falta receber` : x.n < 0 ? `passou há ${-x.n} ${x.n === -1 ? 'dia' : 'dias'}` : x.n === 0 ? 'hoje' : x.n === 1 ? 'amanhã' : `em ${x.n} dias`} · {dataCurta(x.dia)}</span>}
                {(x.tipo === 'empreender' || x.tipo === 'pedido' || x.tipo === 'cobrar') && <span className="inline-flex items-center gap-1">{x.tipo === 'pedido' ? <Truck size={12} /> : <BriefcaseBusiness size={12} />} Empreender</span>}
                {x.tipo !== 'aniversario' && <Dono casal={x.casal} userId={x.dono} uid={uid} nomeDe={nomeDe} />}</p>
            </div>
            {x.ir && <Link to={x.ir} className="btn-claro px-3 py-1.5 text-sm shrink-0">Receber</Link>}
            {x.apagar && <button type="button" className="p-1.5 shrink-0 text-suave hover:text-red-400" aria-label={`Apagar ${x.titulo}`} onClick={() => confirm(x.apagar!.pergunta) && x.apagar!.fazer()}><Trash2 size={15} /></button>}
          </li>
        ))}
      </ul>
      {feitos.length > 0 && (
        <div className="border-t border-white/8 pt-2">
          <button type="button" className="flex items-center gap-1.5 py-1 text-sm text-suave hover:text-tinta" aria-expanded={verFeitos} onClick={() => setVerFeitos(!verFeitos)}>
            <ChevronDown size={15} className={verFeitos ? 'rotate-180' : ''} /> Concluídos ({feitos.length})</button>
          {verFeitos && <ul className="divide-y divide-white/8">{feitos.map((x) => (
            <li key={x.chave} className="flex items-center gap-3 py-2 opacity-60">
              {x.marcar && <Marcar feito onClick={x.marcar} rotulo={`Voltar para a lista: ${x.titulo}`} />}
              <p className="flex-1 min-w-0 break-words text-sm line-through">{x.titulo} <span className="text-xs text-suave no-underline">· {dataCurta(x.dia)}</span></p>
            </li>))}</ul>}
        </div>
      )}
      <Link to="/cadastros?aba=datas" className="inline-block py-1 text-sm text-suave hover:text-tinta">Ver e editar todos</Link>
    </section>
  );
}
