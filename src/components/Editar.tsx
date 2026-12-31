// Formulários de edição de lançamento e de compra no cartão (usados no Extrato e nos Cartões).
import { CampoData } from './CampoData';
import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import type { Lancamento, Saldo } from '../lib/financas';
import type { Categoria } from '../lib/categorias';
import { Responsavel, SeletorCategoria } from './Escolhas';

type Enviar = (fn: () => PromiseLike<{ error: unknown }>, ok: string) => Promise<boolean>;
export interface CompraEditavel { id: string; categoria_id: string | null; user_id: string; responsavel_id?: string; descricao: string; parcelas: number; valor_total: number | string; dia_compra: string; cartao_id?: string }

export function EditarLancamento({ l, contas, cats, membros, enviar, fechar }: { l: Lancamento; contas: Saldo[]; cats: Categoria[]; membros: { id: string; nome: string }[]; enviar: Enviar; fechar: () => void }) {
  const [quem, setQuem] = useState(l.responsavel_id ?? l.user_id);
  const [conta, setConta] = useState(l.conta_id);
  const [valor, setValor] = useState((Math.abs(centavos(l.valor)) / 100).toFixed(2).replace('.', ','));
  const [dia, setDia] = useState(l.dia); const [desc, setDesc] = useState(l.descricao); const [cat, setCat] = useState(l.categoria_id ?? '');
  const [erro, setErro] = useState('');
  async function salvar(e: FormEvent) {
    e.preventDefault(); const c = lerValorDigitado(valor);
    if (!c || c <= 0) return setErro('Valor inválido.');
    if (await enviar(() => supabase.rpc('editar_lancamento_por', { p_pessoa: quem, p_transacao: l.id, p_conta: conta, p_valor: paraDecimal(c), p_dia: dia, p_descricao: desc, p_categoria: cat || null }), 'Lançamento atualizado.')) fechar();
  }
  return (
    <form onSubmit={salvar} className="mt-3 ml-12 rounded-2xl border border-white/10 bg-black/20 p-3 grid sm:grid-cols-2 gap-2">
      <input className="campo" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} required aria-label="Descrição" />
      <input className="campo tabular-nums" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required aria-label="Valor" />
      <SeletorCategoria cats={cats} tipo={l.tipo === 'entrada' ? 'receita' : 'despesa'} valor={cat} mudar={setCat} />
      <CampoData valor={dia} mudar={(v) => setDia(v)} required rotulo="Data" />
      <label className="block sm:col-span-2"><span className="rotulo">{l.tipo === 'entrada' ? 'Entrou em' : 'Saiu de'}</span>
        <select className="campo" value={conta} onChange={(e) => setConta(e.target.value)}>{contas.filter((x) => x.ativa || x.conta_id === l.conta_id).map((x) => <option key={x.conta_id} value={x.conta_id}>{x.nome}</option>)}</select></label>
      <div className="sm:col-span-2"><Responsavel membros={membros} valor={quem} mudar={setQuem} pergunta={l.tipo === 'entrada' ? 'Quem recebeu?' : 'Quem pagou?'} /></div>
      {erro && <p className="text-sm text-red-400 sm:col-span-2">{erro}</p>}
      <div className="flex gap-2 sm:col-span-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

/** Pix e transferência: valor, dia e descrição, nas duas pontas juntas. Para trocar as contas, apague e lance de novo. */
export function EditarTransferencia({ l, enviar, fechar }: { l: Lancamento; enviar: Enviar; fechar: () => void }) {
  const [valor, setValor] = useState((Math.abs(centavos(l.valor)) / 100).toFixed(2).replace('.', ','));
  const [dia, setDia] = useState(l.dia); const [desc, setDesc] = useState(l.descricao); const [erro, setErro] = useState('');
  async function salvar(e: FormEvent) {
    e.preventDefault(); const c = lerValorDigitado(valor);
    if (!c || c <= 0) return setErro('Valor inválido.');
    if (await enviar(() => supabase.rpc('editar_transferencia', { p_transferencia: l.transferencia_id, p_valor: paraDecimal(c), p_dia: dia, p_descricao: desc }), 'Pix atualizado nas duas contas.')) fechar();
  }
  return (
    <form onSubmit={salvar} className="mt-3 ml-12 rounded-2xl border border-white/10 bg-black/20 p-3 grid sm:grid-cols-2 gap-2">
      <input className="campo sm:col-span-2" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} required aria-label="Descrição" />
      <input className="campo tabular-nums" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required aria-label="Valor" />
      <CampoData valor={dia} mudar={(v) => setDia(v)} required rotulo="Data" />
      {erro && <p className="text-sm text-red-400 sm:col-span-2">{erro}</p>}
      <div className="flex gap-2 sm:col-span-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

export function EditarCompra({ c, cats, membros, cartoes = [], enviar, fechar }: { c: CompraEditavel; cats: Categoria[]; membros: { id: string; nome: string }[]; cartoes?: { cartao_id: string; nome: string; ativo?: boolean }[]; enviar: Enviar; fechar: () => void }) {
  const [quem, setQuem] = useState(c.responsavel_id ?? c.user_id);
  const [cartao, setCartao] = useState(c.cartao_id ?? '');
  const [valor, setValor] = useState((centavos(c.valor_total) / 100).toFixed(2).replace('.', ','));
  const [parc, setParc] = useState(String(c.parcelas));
  const [dia, setDia] = useState(c.dia_compra); const [desc, setDesc] = useState(c.descricao); const [cat, setCat] = useState(c.categoria_id ?? '');
  const [erro, setErro] = useState('');
  const total = lerValorDigitado(valor); const n = Number(parc) || 1;
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!total || total <= 0) return setErro('Valor inválido.');
    const trocou = !!cartao && !!c.cartao_id && cartao !== c.cartao_id;
    if (await enviar(() => supabase.rpc('editar_compra_cartao', { p_pessoa: quem, p_compra: c.id, p_cartao: cartao || null, p_descricao: desc, p_valor: paraDecimal(total), p_parcelas: n, p_dia: dia, p_categoria: cat || null }),
      trocou ? `Compra passada para o cartão ${cartoes.find((k) => k.cartao_id === cartao)?.nome ?? ''}.` : 'Compra atualizada em todos os meses.')) fechar();
  }
  return (
    <form onSubmit={salvar} className="mt-3 ml-12 rounded-2xl border border-white/10 bg-black/20 p-3 grid sm:grid-cols-2 gap-2">
      <input className="campo sm:col-span-2" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} aria-label="Descrição" />
      <label className="block"><span className="rotulo">Valor total</span><input className="campo tabular-nums" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required /></label>
      <label className="block"><span className="rotulo">Parcelas</span><input className="campo" type="number" min={1} max={48} value={parc} onChange={(e) => setParc(e.target.value)} required /></label>
      {cartoes.length > 1 && c.cartao_id && <label className="block sm:col-span-2"><span className="rotulo">Cartão</span>
        <select className="campo" value={cartao} onChange={(e) => setCartao(e.target.value)}>{cartoes.filter((k) => k.ativo !== false || k.cartao_id === c.cartao_id).map((k) => <option key={k.cartao_id} value={k.cartao_id}>{k.nome}</option>)}</select></label>}
      <SeletorCategoria cats={cats} tipo="despesa" valor={cat} mudar={setCat} />
      <CampoData valor={dia} mudar={(v) => setDia(v)} required rotulo="Data da compra" />
      <div className="sm:col-span-2"><Responsavel membros={membros} valor={quem} mudar={setQuem} /></div>
      {total && n > 1 ? <p className="text-xs text-suave sm:col-span-2">{n}x de {brl(Math.floor(total / n))} · as parcelas são refeitas em todos os meses</p> : null}
      {erro && <p className="text-sm text-red-400 sm:col-span-2">{erro}</p>}
      <div className="flex gap-2 sm:col-span-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

