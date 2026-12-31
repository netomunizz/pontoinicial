// Relatório "Datas das metas": quando cada meta foi criada, marcada, avançou e foi batida.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, FileDown, Share2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { isoLocal } from '../lib/datas';
import { useAoMudar } from '../lib/eventos';
import { datasDasMetas, type Fato, type MetaDatas, type Registro } from '../lib/metasDatas';

const quando = (em: string) => {
  const d = new Date(em);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};
const cor: Record<Fato['tipo'], string> = {
  criada: 'bg-white/30', marcou: 'bg-destaque', avancou: 'bg-destaque', concluida: 'bg-emerald-400',
  desmarcou: 'bg-amber-400', voltou: 'bg-amber-400', apagada: 'bg-red-400', outro: 'bg-white/30',
};
const progresso = (m: MetaDatas) => m.tipo === 'mensal' ? `${m.feito} de ${m.alvo} meses` : `${m.feito.toLocaleString('pt-BR')} de ${m.alvo.toLocaleString('pt-BR')}${m.unidade ? ` ${m.unidade}` : ''}`;

export function RelatorioMetas() {
  const { sessao } = useSessao();
  const uid = sessao?.user.id;
  const [ano, setAno] = useState(() => Number(isoLocal(new Date()).slice(0, 4)));
  const [metas, setMetas] = useState<MetaDatas[]>([]);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'erro'>('carregando');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  const carregar = useCallback(async () => {
    if (!uid) return;
    // o histórico das metas só mostra o que a própria pessoa fez
    const { data, error } = await supabase.from('audit_logs').select('registro_id, acao, antes, depois, em')
      .eq('tabela', 'metas').eq('user_id', uid).order('em').limit(5000);
    if (error) { setErro(mensagemErro(error)); setEstado('erro'); return; }
    setMetas(datasDasMetas((data ?? []) as Registro[], (em) => new Date(em).getFullYear()));
    setEstado('pronto');
  }, [uid]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  const doAno = useMemo(() => metas.filter((m) => m.ano === ano), [metas, ano]);
  const marcacoes = doAno.reduce((s, m) => s + m.fatos.filter((f) => f.tipo === 'marcou' || f.tipo === 'avancou').length, 0);
  const batidas = doAno.filter((m) => !m.apagada && m.fatos.some((f) => f.tipo === 'concluida')).length;

  async function compartilhar() {
    const t = [`*Datas das metas · ${ano}*`, ...doAno.flatMap((m) => ['', `*${m.titulo}*${m.apagada ? ' (apagada)' : ''} · ${progresso(m)}`, ...m.fatos.map((f) => `${quando(f.em)} · ${f.texto}`)])].join('\n');
    try {
      if (navigator.share) { await navigator.share({ text: t }); return; }
      await navigator.clipboard.writeText(t); setAviso('Copiado! Cole na conversa do WhatsApp.');
    } catch (e) { if ((e as Error).name !== 'AbortError') setAviso('Não deu para compartilhar.'); }
    setTimeout(() => setAviso(''), 4000);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/relatorios" className="no-print inline-flex items-center gap-1.5 py-1 text-sm text-suave hover:text-tinta"><ArrowLeft size={15} /> Todos os relatórios</Link>
          <h1 className="text-3xl">Datas das metas</h1>
          <p className="text-suave text-sm mt-1">Quando cada meta foi criada, marcada e batida. Só você vê as suas.</p>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-black/40 border border-white/10 p-1">
          <button className="p-1.5 rounded-full hover:bg-white/10" aria-label="Ano anterior" onClick={() => setAno(ano - 1)}><ChevronLeft size={18} /></button>
          <span className="min-w-20 text-center text-sm font-medium">{ano}</span>
          <button className="p-1.5 rounded-full hover:bg-white/10" aria-label="Próximo ano" onClick={() => setAno(ano + 1)}><ChevronRight size={18} /></button>
        </div>
      </header>

      {estado === 'erro' && <p className="text-sm text-red-400">{erro}</p>}
      {estado === 'carregando' && <p className="text-suave">Carregando…</p>}
      {estado === 'pronto' && <>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button className="btn-claro" onClick={() => window.print()}><FileDown size={16} /> PDF</button>
          <button className="btn-claro" onClick={compartilhar}><Share2 size={16} /> WhatsApp</button>
          {aviso && <span className="text-sm text-emerald-400" role="status">{aviso}</span>}
        </div>
        <p className="hidden print:block text-sm">Ponto Inicial · Datas das metas · {ano}</p>

        {doAno.length === 0 ? <p className="card text-suave">Nenhuma meta sua em {ano}.</p> : <>
          <div className="grid grid-cols-3 gap-3">
            <div className="card"><p className="text-xs text-suave">Metas</p><p className="text-2xl font-bold tabular-nums">{doAno.filter((m) => !m.apagada).length}</p></div>
            <div className="card"><p className="text-xs text-suave">Marcações</p><p className="text-2xl font-bold tabular-nums">{marcacoes}</p></div>
            <div className="card"><p className="text-xs text-suave">Batidas</p><p className="text-2xl font-bold tabular-nums">{batidas}</p></div>
          </div>
          <ul className="space-y-3">
            {doAno.map((m) => (
              <li key={m.id} className={`card ${m.apagada ? 'opacity-70' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-bold leading-tight min-w-0 break-words">{m.titulo}{m.apagada && <span className="text-xs text-red-400 font-normal"> · apagada</span>}</h2>
                  <span className="text-sm text-suave shrink-0 tabular-nums">{progresso(m)}</span>
                </div>
                <ol className="mt-3 space-y-2 border-l border-white/10 ml-1.5">
                  {m.fatos.map((f, i) => (
                    <li key={i} className="relative pl-4 text-sm">
                      <span className={`absolute -left-[5px] top-1.5 size-2.5 rounded-full ${cor[f.tipo]}`} aria-hidden="true" />
                      <span className="flex items-center gap-1">{f.tipo === 'concluida' && <Check size={14} className="text-emerald-400" />}{f.texto}</span>
                      <span className="block text-xs text-suave tabular-nums">{quando(f.em)}</span>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </>}
      </>}
    </div>
  );
}
