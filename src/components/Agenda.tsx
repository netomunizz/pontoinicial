import { CampoData } from './CampoData';
import { useState, type FormEvent } from 'react';
import { Cake, CalendarHeart, BellRing, Trash2, Pencil } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { comAnos, diasAte, proximaData } from '../lib/datas';
import { ParaQuem } from './ui';
import { ocorrencia, textoPeriodo } from '../lib/periodo';

export interface ItemAgenda { id: string; user_id: string; compartilhado: boolean; tipo: 'lembrete' | 'data'; titulo: string; dia: string; repete_anual: boolean; feito_em: string | null; aniversario_de?: string | null; ate?: string | null }

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Dias até o próximo aniversário (0 = hoje). */
export function diasParaAniversario(nascimento: string, hoje: string) {
  return diasAte(hoje, proximaData(nascimento, true, hoje));
}

export function NovoItem({ onFeito, hoje, item, onCancelar }: { onFeito: () => Promise<void>; hoje: string; item?: ItemAgenda; onCancelar?: () => void }) {
  const [tipo, setTipo] = useState<'lembrete' | 'data'>(item?.tipo ?? 'lembrete');
  const [titulo, setTitulo] = useState(item?.titulo ?? ''); const [dia, setDia] = useState(item?.dia ?? hoje);
  const [ate, setAte] = useState(item?.ate ?? ''); const [varios, setVarios] = useState(!!item?.ate);
  const [anual, setAnual] = useState(item?.repete_anual ?? false); const [casal, setCasal] = useState(item?.compartilhado ?? true); const [erro, setErro] = useState('');
  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    if (varios && (!ate || ate < dia)) return setErro('O fim precisa ser no mesmo dia ou depois do começo.');
    const dados = { tipo, titulo: titulo.trim(), dia, ate: varios ? ate : null, repete_anual: tipo === 'data' ? anual : false, compartilhado: casal };
    const { error } = item ? await supabase.from('agenda').update(dados).eq('id', item.id) : await supabase.from('agenda').insert(dados);
    if (error) return setErro(mensagemErro(error));
    if (!item) setTitulo('');
    await onFeito();
  }
  return (
    <form onSubmit={salvar} className="rounded-2xl border border-white/10 bg-black/20 p-3 space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1">
        {([['lembrete', 'Lembrete'], ['data', 'Data especial']] as const).map(([k, r]) => (
          <button type="button" key={k} onClick={() => { setTipo(k); setAnual(k === 'data'); }} className={`py-1.5 rounded-lg text-sm ${tipo === k ? 'bg-destaque text-sobre' : 'text-suave'}`}>{r}</button>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
        <input className="campo" placeholder={tipo === 'data' ? 'Ex.: Aniversário de namoro' : 'Ex.: Levar o carro na revisão'} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} required />
        <CampoData valor={dia} mudar={(v) => setDia(v)} required />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={varios} onChange={(e) => { setVarios(e.target.checked); if (e.target.checked && !ate) setAte(dia); }} className="accent-destaque size-4" /> Dura vários dias (tem data de fim)</label>
      {varios && <label className="block text-sm"><span className="rotulo">Termina em</span><CampoData valor={ate} mudar={(v) => setAte(v)} required /></label>}
      {tipo === 'data' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={anual} onChange={(e) => setAnual(e.target.checked)} className="accent-destaque size-4" /> Repete todo ano</label>}
      <ParaQuem casal={casal} mudar={setCasal} dicaMeu="Só eu edito; meu par vê." dicaCasal="Nós dois editamos." />
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2">
        <button className="btn-primario">{item ? 'Salvar alteração' : 'Salvar'}</button>
        {onCancelar && <button type="button" className="btn-claro" onClick={onCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}


/** Cadastros › Datas especiais: criar, ver, editar e apagar lembretes e datas (aniversários vêm do Perfil). */
export function DatasEspeciais({ itens, uid, hoje, nomeDe, recarregar }: {
  itens: ItemAgenda[]; uid: string; hoje: string; nomeDe: (id: string) => string; recarregar: () => Promise<void>;
}) {
  const [erro, setErro] = useState(''); const [editando, setEditando] = useState<string | null>(null);
  const ordenados = [...itens].map((a) => { const o = ocorrencia(a.dia, a.ate, a.repete_anual, hoje); return { a, prox: o.inicio, fim: o.fim }; })
    .sort((x, y) => Number(!!x.a.feito_em) - Number(!!y.a.feito_em) || x.prox.localeCompare(y.prox));
  async function apagar(a: ItemAgenda) {
    if (!confirm(`Apagar "${a.titulo}"?`)) return;
    const { error } = await supabase.from('agenda').delete().eq('id', a.id);
    if (error) return setErro(mensagemErro(error));
    await recarregar();
  }
  return (
    <div className="grid md:grid-cols-2 gap-3 items-start">
      <section className="card space-y-3">
        <h2 className="font-bold text-lg">Novo lembrete ou data especial</h2>
        <NovoItem hoje={hoje} onFeito={recarregar} />
        <p className="text-xs text-suave">Aniversários entram sozinhos quando cada um coloca a data de nascimento no Perfil. Com a data do casamento ou do namoro aqui, o Início mostra há quanto tempo vocês estão juntos.</p>
      </section>
      <section className="card space-y-2">
        <h2 className="font-bold text-lg">Agenda</h2>
        {erro && <p className="text-sm text-red-400">{erro}</p>}
        {ordenados.length === 0 && <p className="text-sm text-suave">Nada cadastrado ainda.</p>}
        <ul className="divide-y divide-white/8">
          {ordenados.map(({ a, prox, fim }) => {
            const n = diasAte(hoje, prox);
            const Icone = a.aniversario_de ? Cake : a.tipo === 'data' ? CalendarHeart : BellRing;
            if (editando === a.id) return (
              <li key={a.id} className="py-2.5">
                <NovoItem hoje={hoje} item={a} onCancelar={() => setEditando(null)} onFeito={async () => { setEditando(null); await recarregar(); }} />
              </li>
            );
            return (
              <li key={a.id} className={`flex items-center gap-3 py-2.5 ${a.feito_em ? 'opacity-50' : ''}`}>
                <Icone size={17} className="text-apoio shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="break-words leading-snug">{a.repete_anual ? comAnos(a.titulo, a.dia, prox) : a.titulo}</p>
                  <p className="text-xs text-suave">{dataBr(prox)}{fim ? ` a ${dataBr(fim)}` : ''}{a.repete_anual ? ' · todo ano' : `/${(fim ?? prox).slice(0, 4)}`}
                    {fim ? ` · ${textoPeriodo(prox, fim, hoje)}` : n === 0 ? ' · hoje' : n > 0 ? ` · em ${n} ${n === 1 ? 'dia' : 'dias'}` : ' · passou'}
                    {' · '}{a.compartilhado ? 'do casal' : a.user_id === uid ? 'só meu' : `de ${nomeDe(a.user_id)}`}</p>
                </div>
                {!a.aniversario_de && (a.user_id === uid || a.compartilhado) && (<>
                  <button className="text-suave/60 hover:text-tinta p-1" aria-label={`Editar ${a.titulo}`} onClick={() => setEditando(a.id)}><Pencil size={15} /></button>
                  <button className="text-suave/60 hover:text-red-400 p-1" aria-label={`Apagar ${a.titulo}`} onClick={() => void apagar(a)}><Trash2 size={15} /></button>
                </>)}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
