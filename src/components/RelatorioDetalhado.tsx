// Relatório item por item: escolhe a pessoa (ou o casal) e vê o que gastou, o que entrou e o que foi pago, com total.
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CreditCard } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { brl } from '../lib/dinheiro';
import { nomeCompleto, type Categoria } from '../lib/categorias';
import type { Lancamento, ParcelaMes } from '../lib/financas';
import { itensDetalhados, type TipoDetalhe } from '../lib/relatorios';
import { Abas } from './ui';

export function RelatorioDetalhado({ lancs, brutos, parcelas, cats, membros, uid, pessoasPix, de, ate }: {
  lancs: Lancamento[]; brutos: Lancamento[]; parcelas: (ParcelaMes & { competencia: string })[]; cats: Categoria[]; membros: { id: string; nome: string }[]; uid: string;
  pessoasPix: ReadonlyMap<string, string>; de: string; ate: string;
}) {
  const [pessoa, setPessoa] = useState<string>(uid);
  const [tipo, setTipo] = useState<TipoDetalhe>('gastos');
  const [contasPagas, setContasPagas] = useState<Set<string>>(new Set());
  useEffect(() => {
    void supabase.from('bills').select('transacao_id').eq('status', 'paga').not('transacao_id', 'is', null)
      .then(({ data }) => setContasPagas(new Set((data ?? []).map((b) => b.transacao_id as string))));
  }, [de, ate]);
  const no = (d: string) => d >= de && d <= ate;
  const itens = useMemo(() => itensDetalhados(tipo, (tipo === 'pagamentos' ? brutos : lancs).filter((l) => no(l.dia)), parcelas.filter((p) => no(p.competencia)), pessoa, pessoasPix),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tipo, lancs, brutos, parcelas, pessoa, pessoasPix, de, ate]);
  const total = itens.reduce((t, x) => t + x.valor, 0);
  const nome = (id: string) => (id === uid ? 'Você' : membros.find((m) => m.id === id)?.nome.split(' ')[0] ?? '');
  const quemTxt = pessoa === 'casal' ? 'Nós dois' : pessoa === uid ? 'Você' : nome(pessoa);
  const titulo = tipo === 'gastos' ? `${quemTxt} · gastos` : tipo === 'entradas' ? `${quemTxt} · dinheiro que entrou` : `${quemTxt} · o que foi pago`;
  const ajuda = tipo === 'gastos' ? 'Gastos à vista, contas que vencem neste período (pagas ou não), Pix para pessoas e parcelas do cartão no mês da fatura.'
    : tipo === 'entradas' ? 'Só entradas de verdade: Pix entre as nossas contas não conta.'
      : 'Dinheiro que saiu das contas: gastos à vista, contas pagas, faturas e Pix para pessoas.';
  const pessoas = [...membros.filter((m) => m.id === uid), ...membros.filter((m) => m.id !== uid)];

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap gap-2">
        <Abas itens={[...pessoas.map((m) => [m.id, m.id === uid ? 'Eu' : m.nome.split(' ')[0]] as const), ['casal', 'Nós dois'] as const]} atual={pessoa} mudar={setPessoa} />
        <Abas itens={[['gastos', 'Gastos'], ['entradas', 'Entradas'], ['pagamentos', 'O que foi pago']] as const} atual={tipo} mudar={setTipo} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <div><h2 className="font-bold text-lg">{titulo}</h2><p className="text-xs text-suave">{ajuda}</p></div>
        <div className="text-right shrink-0"><p className="rotulo mb-0">Total</p><p className="text-xl font-bold tabular-nums">{brl(total)}</p></div>
      </div>
      {itens.length === 0 ? <p className="text-sm text-suave">Nada neste período.</p> : (
        <ul className="divide-y divide-white/8">
          {itens.map((x) => (
            <li key={x.chave} className="py-2.5 flex items-center gap-3">
              <span className="text-xs text-suave tabular-nums w-11 shrink-0">{x.origem === 'cartao' ? x.dia.slice(5, 7) + '/' + x.dia.slice(2, 4) : `${x.dia.slice(8)}/${x.dia.slice(5, 7)}`}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm break-words">{x.descricao}{x.parcela && <span className="text-suave"> · {x.parcela}</span>}</p>
                <p className="text-xs text-suave truncate flex items-center gap-1">
                  {x.origem === 'cartao' && <><CreditCard size={11} /> fatura · </>}
                  {x.conta === 'pendente' && <span className="text-amber-300">a pagar · </span>}
                  {(x.conta === 'paga' || (x.transacaoId && contasPagas.has(x.transacaoId))) && <><CheckCircle2 size={11} className="text-emerald-400" /> conta paga · </>}
                  {x.origem === 'fatura' ? 'fatura paga' : x.origem === 'pix' ? 'Pix' : nomeCompleto(cats, x.categoriaId) || 'Sem categoria'}
                  {pessoa === 'casal' && membros.length > 1 && ` · ${nome(x.quem)}`}
                </p>
              </div>
              <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${tipo === 'entradas' ? 'text-emerald-400' : ''}`}>{brl(x.valor)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
