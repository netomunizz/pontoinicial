import { useState } from 'react';
import { CreditCard, Pencil, Plus, Split, X } from 'lucide-react';
import { CampoData } from './CampoData';
import type { Limite } from './Cartoes';
import { Responsavel, SeletorCategoria, criarComId } from './Escolhas';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { competenciaCompra, type Proposta } from '../lib/assistente';
import { nomeCompleto, type Categoria } from '../lib/categorias';
import { isoLocal, somarDias } from '../lib/datas';
import { brl, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { mesAno } from '../lib/eventos';
import type { Saldo } from '../lib/financas';

export interface PropostaDividida { base: Proposta; total: number; partes: { descricao: string; valor: number; categoriaId: string | null }[]; certo: boolean }
const escrever = (c: number) => (c / 100).toFixed(2).replace('.', ',');

/** Uma compra só, repartida em categorias: uma conta, uma data, um Confirmar. */
export function CartaoDividido({ inicial, contas, cartoes, cats, membros, uid, onPronto, onCancelar }: {
  inicial: PropostaDividida; contas: Saldo[]; cartoes: Limite[]; cats: Categoria[]; membros: { id: string; nome: string }[]; uid: string;
  onPronto: (texto: string, divisao?: string) => void; onCancelar: () => void;
}) {
  const b = inicial.base;
  const [tipo, setTipo] = useState<'saida' | 'entrada' | 'cartao'>(b.tipo === 'entrada' || b.tipo === 'cartao' ? b.tipo : 'saida');
  const [forma, setForma] = useState(b.duvidas.includes('forma'));
  const [valor, setValor] = useState(escrever(inicial.total));
  const [partes, setPartes] = useState(() => inicial.partes.map((p, i) => ({ k: i, desc: p.descricao, valor: escrever(p.valor), cat: p.categoriaId ?? '' })));
  const [conta, setConta] = useState(b.contaId ?? '');
  const [cartao, setCartao] = useState(b.cartaoId ?? '');
  const [parcelas, setParcelas] = useState(String(b.parcelas));
  const [dia, setDia] = useState(b.dia);
  const [quem, setQuem] = useState(uid);
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  const [resumido, setResumido] = useState(inicial.certo && !b.duvidas.includes('forma') && inicial.partes.every((p) => p.descricao && p.categoriaId) && !!(b.tipo === 'cartao' ? b.cartaoId : b.contaId));

  const n = Math.max(1, Math.min(48, Number(parcelas) || 1));
  const total = lerValorDigitado(valor);
  const falta = (total ?? 0) - partes.reduce((s, p) => s + (lerValorDigitado(p.valor) ?? 0), 0);
  const k = cartoes.find((c) => c.cartao_id === cartao), nomeConta = contas.find((c) => c.conta_id === conta)?.nome ?? '';
  const tipoCat = tipo === 'entrada' ? 'receita' : 'despesa';
  const mudar = (i: number, x: Partial<(typeof partes)[number]>) => { setErro(''); setPartes((l) => l.map((p, j) => (j === i ? { ...p, ...x } : p))); };
  const nomeQuem = membros.length > 1 && tipo !== 'saida' ? ` · ${membros.find((m) => m.id === quem)?.nome ?? ''}` : '';

  async function confirmar() {
    setErro('');
    if (!total || total <= 0) return setErro('Informe o valor total.');
    if (partes.some((p) => !(lerValorDigitado(p.valor)! > 0))) return setErro('Informe o valor de cada parte.');
    if (partes.some((p) => !p.desc.trim())) return setErro('Escreva o que é cada parte.');
    if (falta !== 0) return setErro(falta > 0 ? `Ainda falta dividir ${brl(falta)}.` : `As partes passam ${brl(-falta)} do total.`);
    if (!dia) return setErro('Confira a data (ex.: 22/12/2026).');
    if (tipo === 'cartao' ? !k : !conta) return setErro(tipo === 'cartao' ? 'Escolha o cartão.' : 'Escolha a conta.');
    if (tipo === 'cartao' && (!k!.dia_fechamento || !k!.dia_vencimento)) return setErro(`Falta dizer em que dia a fatura do ${k!.nome} fecha e vence. É em Finanças, Lançar e cartões.`);
    setSalvando(true);
    try {
      const { error, id } = await criarComId(() => supabase.rpc('lancar_dividido', {
        p_pessoa: tipo === 'saida' ? uid : quem, p_tipo: tipo, p_alvo: tipo === 'cartao' ? cartao : conta, p_total: paraDecimal(total), p_dia: dia, p_parcelas: tipo === 'cartao' ? n : 1,
        p_partes: partes.map((p) => ({ descricao: p.desc.trim(), valor: paraDecimal(lerValorDigitado(p.valor)!), categoria: p.cat || null })),
      }));
      if (error) return setErro(mensagemErro(error));
      const onde = tipo === 'cartao' ? `${n > 1 ? `em ${n}x ` : ''}no crédito ${k!.nome}, ${n > 1 ? 'a primeira ' : ''}na fatura de ${mesAno(competenciaCompra(dia, k!.dia_fechamento!, k!.dia_vencimento!))}` : `${tipo === 'entrada' ? 'em' : 'de'} ${nomeConta}`;
      onPronto(`Pronto! ${tipo === 'entrada' ? 'Uma entrada' : 'Uma compra'} de ${brl(total)} ${onde}${nomeQuem}, dividida em:\n${partes.map((p) => `• ${p.desc.trim()}: ${brl(lerValorDigitado(p.valor)!)}${p.cat ? ` (${nomeCompleto(cats, p.cat)})` : ''}`).join('\n')}`, id);
    } finally { setSalvando(false); }
  }

  if (resumido) {
    const hoje = isoLocal(), quando = dia === hoje ? 'hoje' : dia === somarDias(hoje, -1) ? 'ontem' : `${dia.slice(8)}/${dia.slice(5, 7)}`;
    return (
      <div className="card p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-full bg-destaque-suave text-destaque-forte shrink-0"><Split size={19} /></span>
          <div className="flex-1 min-w-0">
            <p className="flex justify-between gap-3"><b>{tipo === 'entrada' ? 'Uma entrada' : 'Uma compra'}</b><b className="tabular-nums shrink-0">{brl(total ?? 0)}</b></p>
            <p className="text-sm text-suave">{[tipo === 'cartao' && n > 1 ? `${n}x` : '', tipo === 'cartao' ? `crédito ${k?.nome ?? ''}` : nomeConta, quando].filter(Boolean).join(' · ')}{nomeQuem}</p>
          </div>
        </div>
        <ul className="divide-y divide-white/8 border-y border-white/8">
          {partes.map((p) => (
            <li key={p.k} className="flex items-baseline justify-between gap-3 py-2">
              <span className="min-w-0"><span className="block break-words leading-snug">{p.desc}</span><span className="block text-xs text-suave">{nomeCompleto(cats, p.cat)}</span></span>
              <span className="tabular-nums shrink-0">{brl(lerValorDigitado(p.valor) ?? 0)}</span>
            </li>
          ))}
        </ul>
        {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
        <div className="flex gap-2 max-[359px]:gap-1.5">
          <button type="button" className="btn-primario flex-1 max-[359px]:px-3" disabled={salvando} onClick={() => void confirmar()}>{salvando ? 'Salvando…' : 'Confirmar'}</button>
          <button type="button" className="btn-claro max-[359px]:px-3" onClick={() => setResumido(false)}><Pencil size={14} className="max-[359px]:hidden" /> Ajustar</button>
          <button type="button" className="btn-claro px-3" aria-label="Cancelar" onClick={onCancelar}><X size={16} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="card p-3.5 space-y-3">
      {forma && (
        <div className="rounded-2xl border border-amber-300/40 bg-amber-300/[0.07] p-3 space-y-2">
          <p className="text-sm">Foi no <b>crédito</b> (vai para a fatura) ou no <b>débito/Pix</b> (sai da conta na hora)?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-claro" onClick={() => { setTipo('cartao'); setForma(false); }}><CreditCard size={15} /> Crédito</button>
            <button type="button" className="btn-claro" onClick={() => { setTipo('saida'); setForma(false); }}>Débito</button>
          </div>
        </div>
      )}
      {tipo !== 'entrada' && !forma && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1">
          {([['saida', 'Débito/Pix'], ['cartao', 'Crédito']] as const).map(([t, r]) => <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={`py-1.5 rounded-lg text-sm ${tipo === t ? 'bg-destaque text-sobre' : 'text-suave'}`}>{r}</button>)}
        </div>
      )}
      <div className={`grid gap-2 ${tipo === 'cartao' ? 'grid-cols-[1fr_5rem]' : ''}`}>
        <label className="block"><span className="rotulo">Valor total</span><input className="campo text-lg font-bold tabular-nums" inputMode="decimal" value={valor} onChange={(e) => { setErro(''); setValor(e.target.value); }} /></label>
        {tipo === 'cartao' && <label className="block"><span className="rotulo">Parcelas</span><input className="campo" type="number" min={1} max={48} value={parcelas} onChange={(e) => setParcelas(e.target.value)} /></label>}
      </div>
      {tipo === 'cartao' ? (
        <select className="campo" value={cartao} onChange={(e) => setCartao(e.target.value)} aria-label="Cartão"><option value="">Qual cartão?</option>{cartoes.map((c) => <option key={c.cartao_id} value={c.cartao_id}>{c.nome}</option>)}</select>
      ) : (
        <select className="campo" value={conta} onChange={(e) => setConta(e.target.value)} aria-label={tipo === 'entrada' ? 'Entra em' : 'Sai de'}><option value="">Qual conta?</option>{contas.map((c) => <option key={c.conta_id} value={c.conta_id}>{c.nome}</option>)}</select>
      )}
      <CampoData valor={dia} mudar={setDia} rotulo="Data" />
      <p className="rotulo">Dividida em</p>
      <ul className="space-y-3">
        {partes.map((p, i) => (
          <li key={p.k} className="space-y-2 rounded-2xl border border-white/10 p-2.5">
            <div className="grid grid-cols-[1fr_6rem_auto] items-center gap-2">
              <input className="campo min-w-0" value={p.desc} maxLength={120} placeholder="O que é" aria-label={`Descrição da parte ${i + 1}`} onChange={(e) => mudar(i, { desc: e.target.value })} />
              <input className="campo tabular-nums" inputMode="decimal" placeholder="0,00" value={p.valor} aria-label={`Valor da parte ${i + 1}`} onChange={(e) => mudar(i, { valor: e.target.value })} />
              {partes.length > 2 ? <button type="button" className="p-1.5 text-suave hover:text-red-400" aria-label={`Tirar a parte ${i + 1}`} onClick={() => setPartes((l) => l.filter((_, j) => j !== i))}><X size={16} /></button> : <span />}
            </div>
            <SeletorCategoria cats={cats} tipo={tipoCat} valor={p.cat} mudar={(v) => mudar(i, { cat: v })} className={`campo ${p.cat ? '' : 'ring-2 ring-amber-300/60'}`} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {partes.length < 10 && <button type="button" className="btn-claro" onClick={() => setPartes((l) => [...l, { k: Math.max(...l.map((p) => p.k)) + 1, desc: '', valor: falta > 0 ? escrever(falta) : '', cat: '' }])}><Plus size={15} /> Outra parte</button>}
        <p role="status" className={`text-sm ${falta ? 'text-amber-300' : 'text-emerald-400'}`}>{falta > 0 ? `Falta dividir ${brl(falta)}` : falta < 0 ? `Passou ${brl(-falta)} do total` : 'A soma bate com o total'}</p>
      </div>
      {tipo !== 'saida' && <Responsavel membros={membros} valor={quem} mudar={setQuem} pergunta={tipo === 'entrada' ? 'Quem recebeu?' : 'Quem usou o cartão?'} />}
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-primario flex-1" disabled={salvando || forma} onClick={() => void confirmar()}>{salvando ? 'Salvando…' : 'Confirmar'}</button>
        <button type="button" className="btn-claro" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
