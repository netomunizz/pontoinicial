import { useMemo, useState } from 'react';
import { brl } from '../lib/dinheiro';
import { resumo, type Lancamento, type ParcelaMes } from '../lib/financas';
import type { Categoria } from '../lib/categorias';
import { duracao, itensDetalhados, pesoNoTrecho, saudeDoPeriodo, trechos, type CheckinRel, type PesoRel, type Saude } from '../lib/relatorios';
import type { Perfil } from '../lib/tipos';
import { Numero } from './Numero';
import { dataCurta } from './ui';

type Parcela = ParcelaMes & { competencia: string };
const n0 = (n: number) => n.toLocaleString('pt-BR');
const kg = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kg`;

const Linhas = ({ titulo, itens }: { titulo: string; itens: [string, string][] }) => (itens.length ? (
  <div><p className="rotulo">{titulo}</p>
    <ul className="divide-y divide-white/8 text-sm">{itens.map(([a, b]) => <li key={a} className="flex justify-between gap-3 py-1.5"><span className="min-w-0 break-words">{a}</span><span className="tabular-nums whitespace-nowrap text-suave">{b}</span></li>)}</ul>
  </div>
) : null);

/** Quanto cada um se exercitou entre as duas datas. */
export function Exercicios({ pessoas }: { pessoas: { id: string; nome: string; pesou: boolean; s: Saude }[] }) {
  return (
    <div className={`grid gap-5 items-start ${pessoas.length > 1 ? 'lg:grid-cols-2' : ''}`}>
      {pessoas.map(({ id, nome, pesou, s }) => {
        const tempo = s.minutosTreino + s.minutosCardio;
        const peso = !pesou || s.diferenca === null ? 'Sem pesagem' : s.diferenca < 0 ? `Perdeu ${kg(-s.diferenca)}` : s.diferenca > 0 ? `Ganhou ${kg(s.diferenca)}` : 'Peso igual';
        return (
          <section key={id} className="card space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="font-bold text-lg">{nome}</h2>
              {tempo > 0 && <p className="text-sm text-suave">{duracao(tempo)} cuidando do corpo</p>}</div>
            <div className="grid grid-cols-2 gap-3">
              <Numero titulo="Cardio" valor={s.minutosCardio ? duracao(s.minutosCardio) : s.cardios ? `${s.cardios}x` : '—'} />
              <Numero titulo="Treinos" valor={String(s.treinos)} />
              <Numero titulo="Calorias gastas" valor={s.kcal.total ? `${n0(s.kcal.total)} kcal` : '—'} />
              <Numero titulo="Peso" valor={peso} />
            </div>
            <Linhas titulo="Treinos" itens={[...s.treinosPorTipo.map(([k, n]): [string, string] => [k, `${n}x`]), ...(s.minutosTreino ? [['Tempo de treino', duracao(s.minutosTreino)] as [string, string]] : []),
              ...(s.feriados ? [['Academia fechada', `${s.feriados} ${s.feriados === 1 ? 'dia' : 'dias'}`] as [string, string]] : [])]} />
            <Linhas titulo="Cardio" itens={s.cardioPorTipo.map((c) => [c.tipo, `${c.vezes}x${c.minutos ? ` · ${duracao(c.minutos)}` : ''}`])} />
            {pesou && s.pesoInicio !== null && s.pesoFim !== null && <Linhas titulo="Peso" itens={[['No começo', kg(s.pesoInicio)], ['No fim', kg(s.pesoFim)]]} />}
            {s.diasCheckin === 0 && <p className="text-sm text-suave">Nenhum check-in entre essas datas.</p>}
          </section>
        );
      })}
    </div>
  );
}

const MEDIDAS = [['treinos', 'Treinos'], ['cardio', 'Tempo de cardio'], ['kcal', 'Calorias gastas'], ['peso', 'Peso'], ['gastos', 'Dinheiro gasto']] as const;
type Medida = (typeof MEDIDAS)[number][0];

/** Cada semana (ou mês) numa linha, com a diferença para a anterior. */
export function Evolucao({ de, ate, quem, uid, checkins, pesos, lancs, parcelas, pessoasPix }: {
  de: string; ate: string; quem: Perfil[]; uid: string; checkins: CheckinRel[]; pesos: PesoRel[]; lancs: Lancamento[]; parcelas: Parcela[]; pessoasPix: ReadonlySet<string>;
}) {
  const [medida, setMedida] = useState<Medida>('treinos');
  const { por, lista } = useMemo(() => trechos(de, ate), [de, ate]);
  const formato = (n: number) => (medida === 'gastos' ? brl(n) : medida === 'cardio' ? duracao(n) : medida === 'kcal' ? `${n0(n)} kcal` : medida === 'peso' ? kg(n) : n0(n));
  // dinheiro é do conjunto escolhido; o resto é uma lista por pessoa
  const series = useMemo(() => {
    if (medida === 'gastos') return [{ id: 'dinheiro', nome: '', valores: lista.map((x) => resumo(lancs.filter((l) => l.dia >= x.de && l.dia <= x.ate), parcelas.filter((q) => q.competencia >= x.de && q.competencia <= x.ate), pessoasPix).saidas as number | null) }];
    return quem.map((m) => {
      const meus = checkins.filter((c) => c.user_id === m.id);
      return { id: m.id, nome: m.id === uid ? 'Você' : m.nome.split(' ')[0], valores: lista.map((x): number | null => {
        if (medida === 'peso') return pesoNoTrecho(pesos, m.id, x);
        const s = saudeDoPeriodo(meus, [], x.de, x.ate);
        return medida === 'treinos' ? s.treinos : medida === 'cardio' ? s.minutosCardio : s.kcal.total;
      }) };
    });
  }, [medida, lista, lancs, parcelas, pessoasPix, quem, uid, checkins, pesos]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 no-print" role="group" aria-label="O que acompanhar">
        {MEDIDAS.map(([v, r]) => <button key={v} type="button" aria-pressed={medida === v} onClick={() => setMedida(v)} className={`chip py-2 px-3.5 ${medida === v ? 'bg-destaque text-sobre' : 'bg-white/5 text-suave'}`}>{r}</button>)}
      </div>
      <div className={`grid gap-5 items-start ${series.length > 1 ? 'lg:grid-cols-2' : ''}`}>
        {series.map((s) => {
          const max = Math.max(1, ...s.valores.map((v) => v ?? 0));
          const vazia = s.valores.every((v) => !v);
          return (
            <section key={s.id} className="card">
              <h2 className="font-bold text-lg">{[MEDIDAS.find((m) => m[0] === medida)![1], s.nome].filter(Boolean).join(' · ')}</h2>
              <p className="text-xs text-suave mb-2">{por === 'mes' ? 'Mês a mês' : 'Semana a semana'}</p>
              {vazia ? <p className="text-sm text-suave">Nada registrado entre essas datas.</p> : (
                <ul className="divide-y divide-white/8">
                  {lista.map((x, i) => {
                    const v = s.valores[i], antes = s.valores.slice(0, i).filter((a) => a !== null).pop() ?? null;
                    const dif = v === null || antes === null ? null : Math.round((v - antes) * 100) / 100;
                    return (
                      <li key={x.chave} className="py-2">
                        <div className="flex items-baseline justify-between gap-3"><span className="text-sm text-suave">{x.rotulo}</span>
                          <span className="text-right"><b className="tabular-nums">{v === null ? 'sem pesagem' : formato(v)}</b>
                            {dif !== null && dif !== 0 && <span className="block text-xs text-suave tabular-nums">{formato(Math.abs(dif))} a {dif > 0 ? 'mais' : 'menos'}</span>}</span></div>
                        {medida !== 'peso' && <div className="mt-1.5 h-2 rounded-full bg-white/[0.06] overflow-hidden"><div className="h-full rounded-full bg-destaque" style={{ width: `${v ? Math.max(2, (v / max) * 100) : 0}%` }} /></div>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {medida === 'gastos' && por === 'semana' && <p className="mt-2 text-xs text-suave">A fatura do cartão conta na semana do dia 1.</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** As dez saídas (ou entradas) maiores, uma a uma. */
export function MaioresGastos({ tipo = 'gastos', lancs, parcelas, cats, pessoasPix }: { tipo?: 'gastos' | 'entradas'; lancs: Lancamento[]; parcelas: Parcela[]; cats: Categoria[]; pessoasPix: ReadonlyMap<string, string> }) {
  const itens = itensDetalhados(tipo, lancs, parcelas, 'casal', pessoasPix).sort((a, b) => b.valor - a.valor).slice(0, 10);
  if (!itens.length) return null;
  return (
    <section className="card">
      <h2 className="font-bold text-lg mb-1">{tipo === 'gastos' ? 'Maiores gastos' : 'Maiores entradas'}</h2>
      <ol className="divide-y divide-white/8">
        {itens.map((x) => (
          <li key={x.chave} className="flex items-center gap-3 py-2.5">
            <span className="flex-1 min-w-0"><span className="block break-words leading-snug">{x.descricao || 'Sem descrição'}{x.parcela && <span className="text-suave"> · {x.parcela}</span>}</span>
              <span className="block text-xs text-suave">{[cats.find((c) => c.id === x.categoriaId)?.nome, x.origem === 'cartao' ? `cartão, fatura de ${x.dia.slice(5, 7)}/${x.dia.slice(0, 4)}` : dataCurta(x.dia)].filter(Boolean).join(' · ')}</span></span>
            <b className="tabular-nums whitespace-nowrap">{brl(x.valor)}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}
