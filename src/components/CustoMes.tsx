// "Janeiro vai custar R$ …": o total do mês e do que ele é feito. Usado no Início e em Finanças.
import { brl } from '../lib/dinheiro';
import type { Custo } from '../lib/custo';

export function ParcelasDoCusto({ c }: { c: Custo }) {
  const partes = [['Cartões', c.cartoes], ['Contas', c.contas], ['À vista e Pix', c.outros]] as const;
  return (
    <>
      <dl className="mt-3 space-y-1 text-sm">
        {partes.filter(([, v]) => v > 0).map(([r, v]) => <div key={r} className="flex justify-between gap-3"><dt className="text-suave">{r}</dt><dd className="tabular-nums font-semibold">{brl(v)}</dd></div>)}
      </dl>
      {c.total > 0 && <>
        <div className="mt-3 h-2 rounded-full bg-vazio overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${(c.pago / c.total) * 100}%` }} /></div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm tabular-nums">
          <span><span className="text-suave">Já pago</span> <b>{brl(c.pago)}</b></span>
          <span><span className="text-suave">Falta pagar</span> <b className={c.falta ? 'text-rose-300' : 'text-emerald-400'}>{brl(c.falta)}</b></span>
        </div>
      </>}
      {c.aConfirmar > 0 && <p className="mt-1 text-sm text-amber-300">+ {c.aConfirmar} {c.aConfirmar === 1 ? 'conta' : 'contas'} sem valor ainda</p>}
      {c.atrasadas > 0 && <p className="mt-1 text-sm text-red-400">+ {brl(c.atrasadas)} atrasado de antes</p>}
    </>
  );
}

export function CustoMes({ c, titulo, passado }: { c: Custo; titulo: string; passado: boolean }) {
  return (
    <section className="card">
      <p className="text-sm text-suave">{titulo} {passado ? 'custou' : 'vai custar'}</p>
      <p className="font-titulo text-3xl font-extrabold tabular-nums">{brl(c.total)}</p>
      <ParcelasDoCusto c={c} />
    </section>
  );
}
