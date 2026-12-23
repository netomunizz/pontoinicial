import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BriefcaseBusiness, ChevronRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAoMudar } from '../lib/eventos';
import { emQuantos, naHora, quanto, vezes, type DataCliente, type Tarefa } from '../lib/empreender';

/** Uma linha no Início, só para o dono das datas (o banco nem entrega as do par). Sem nada na hora, não aparece. */
export function AvisoEmpreender({ hoje }: { hoje: string }) {
  const [itens, setItens] = useState<string[]>([]);
  const carregar = useCallback(async () => {
    const [d, t] = await Promise.all([supabase.from('empreender_datas').select('*'), supabase.from('empreender_tarefas').select('id,titulo,dia,feito_em').is('feito_em', null).lte('dia', hoje)]);
    const datas = ((d.data ?? []) as DataCliente[]).filter((x) => naHora(x, hoje)).map((x) => ({ x, v: vezes(x, hoje).proxima! })).sort((a, b) => a.v.dia.localeCompare(b.v.dia));
    setItens([...((t.data ?? []) as Tarefa[]).map((x) => x.titulo), ...datas.map(({ x, v }) => { const q = quanto(x, v); return `${x.nome}: ${x.tipo === 'outra' ? x.ocasiao : q ? `faz ${q}` : 'aniversário'} ${emQuantos(hoje, v.dia)}`; })]);
  }, [hoje]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);
  if (!itens.length) return null;
  return (
    <Link to="/empreender" className="card flex items-center gap-3 py-3 transition-colors hover:border-white/20">
      <BriefcaseBusiness size={19} className="shrink-0 text-apoio" />
      <span className="flex-1 min-w-0"><span className="block text-xs text-suave">Empreender · só você vê</span><span className="block break-words leading-snug">{itens[0]}</span>
        {itens.length > 1 && <span className="block text-xs text-suave">e mais {itens.length - 1}</span>}</span>
      <ChevronRight size={18} className="shrink-0 text-suave" />
    </Link>
  );
}
