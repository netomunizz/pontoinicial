// Empreender do casal: pedidos (andamento, entrega, receber), clientes, produtos com variações e o negócio de cada um.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { CalendarHeart, Check, ChevronLeft, ChevronRight, CircleHelp, Pencil, Percent, Phone, Plus, Search, Store, Trash2, Truck, Undo2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { brl, centavos, lerValorDigitado, paraDecimal, type Centavos } from '../lib/dinheiro';
import { nomeCompleto, type Categoria } from '../lib/categorias';
import { NOMES_MES } from '../lib/eventos';
import { emQuantos, soNumeros, telefoneBr, vezes, type DataCliente } from '../lib/empreender';
import { pagamento, proximoStatus, ranking, resumoVendas, rotuloStatus, STATUS, totalVenda, type Cliente, type Item, type Venda } from '../lib/vendas';
import { CampoData } from './CampoData';
import { Abas, Marcar, dataCurta } from './ui';

export type Rodar = (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => Promise<boolean>;
export interface Produto { id: string; dono_id: string; nome: string; tipo: 'produto' | 'servico' | 'adicional'; ativo: boolean; pede_adicionais: boolean; valor_livre: boolean; produto_variacoes: { id: string; nome: string; valor: number | string }[] }
export interface Negocio { id: string; dono_id: string; nome: string; categoria_entrada: string | null; categoria_gasto: string | null; categoria_taxa: string | null; categoria_motoboy: string | null }
export interface TarefaCliente { id: string; titulo: string; dia: string | null; feito_em: string | null; dono_id: string | null; cliente_id: string | null }
export type DataDoCliente = DataCliente & { cliente_id: string | null; dono_id: string | null };
interface Base { uid: string; membros: { id: string; nome: string }[]; dono: string | null; hoje: string; rodar: Rodar; nomeDe: (id: string) => string; verDono: (id: string) => void }

const FORMAS = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['transferencia', 'Transferência'], ['outro', 'Outro']] as const;
const primeiro = (n: string) => n.split(' ')[0];
const valorTxt = (v: number | string) => paraDecimal(centavos(v)).replace('.', ',');

function EscolheDono({ membros, valor, mudar }: { membros: Base['membros']; valor: string; mudar: (v: string) => void }) {
  return (
    <label className="block"><span className="rotulo">De quem é</span>
      <select className="campo" value={valor} onChange={(e) => mudar(e.target.value)}>{membros.map((m) => <option key={m.id} value={m.id}>{primeiro(m.nome)}</option>)}</select></label>
  );
}

// ---- Pedidos
export function Pedidos({ vendas, clientes, produtos, contas, ...b }: Base & { vendas: Venda[]; clientes: Cliente[]; produtos: Produto[]; contas: { conta_id: string; nome: string }[] }) {
  const [filtro, setFiltro] = useState<'abertos' | 'receber' | 'todos'>('abertos');
  const [novo, setNovo] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const lista = vendas.filter((v) => filtro === 'todos' || (filtro === 'abertos' ? v.status !== 'entregue' : !v.recebido_em))
    .sort((a, c) => (a.entrega ?? a.dia).localeCompare(c.entrega ?? c.dia));
  return (
    <div className="space-y-4">
      {novo ? <FormVenda {...b} clientes={clientes} produtos={produtos} fechar={() => setNovo(false)} />
        : <button className="btn-primario" onClick={() => { setNovo(true); setEditando(null); }}><Plus size={16} /> Novo pedido</button>}
      <Abas itens={[['abertos', 'Para fazer e entregar'], ['receber', 'A receber'], ['todos', 'Todos']] as const} atual={filtro} mudar={setFiltro} />
      {!lista.length && <p className="card text-suave max-w-xl">{vendas.length ? 'Nada aqui.' : 'Nenhum pedido ainda. Toque em "Novo pedido": escolha o cliente, os produtos, a entrega, e depois marque Fazendo, Pronto e Entregue.'}</p>}
      <ul className="grid lg:grid-cols-2 gap-3 items-start">
        {lista.map((v) => <li key={v.id} className="min-w-0">{editando === v.id
          ? <FormVenda {...b} venda={v} clientes={clientes} produtos={produtos} fechar={() => setEditando(null)} />
          : <CartaoVenda {...b} v={v} cliente={clientes.find((c) => c.id === v.cliente_id)} contas={contas} editar={() => { setEditando(v.id); setNovo(false); }} />}</li>)}
      </ul>
    </div>
  );
}

function CartaoVenda({ v, cliente, contas, editar, hoje, rodar, nomeDe, membros }: Base & { v: Venda; cliente?: Cliente; contas: { conta_id: string; nome: string }[]; editar: () => void }) {
  const [receber, setReceber] = useState(false);
  const [entrega, setEntrega] = useState<null | 'pronto' | 'entregue' | 'mudar'>(null);
  const p = pagamento(v), prox = proximoStatus(v.status);
  const avancar = (s: string) => rodar(async () => await supabase.from('vendas').update({ status: s, ...(s === 'entregue' ? { entregue_em: hoje } : {}) }).eq('id', v.id));
  const atrasada = v.status !== 'entregue' && !!v.entrega && v.entrega < hoje;
  return (
    <article className={`card p-4 space-y-3 ${atrasada ? 'border-red-400/50' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="grid place-items-center size-10 shrink-0 rounded-full bg-destaque-suave text-apoio">{v.entrega_tipo === 'delivery' ? <Truck size={19} /> : v.entrega_tipo === 'retirada' ? <Store size={19} /> : <CircleHelp size={19} />}</span>
        <div className="flex-1 min-w-0">
          <p className="font-bold break-words leading-snug">{cliente?.nome ?? 'Sem cliente'}{membros.length > 1 && <span className="text-xs font-normal text-suave"> · de {primeiro(nomeDe(v.dono_id))}</span>}</p>
          <p className="text-sm break-words">{(v.venda_itens ?? []).map((i) => `${i.qtd > 1 ? `${i.qtd}× ` : ''}${i.nome}`).join(', ')}{v.descricao && <span className="text-suave"> · {v.descricao}</span>}</p>
          <p className={`text-xs ${atrasada ? 'text-red-400' : 'text-suave'}`}>
            {v.entrega_tipo === 'delivery' ? 'Delivery' : v.entrega_tipo === 'retirada' ? 'Retirada' : 'Entrega a definir'}{v.entrega && ` · ${dataCurta(v.entrega)}`}{atrasada && ' (atrasado)'}
            {p.taxa > 0 && ` · entrega ${brl(p.taxa)} ${p.junto ? 'paga junto' : 'paga ao motoboy'}`}</p>
        </div>
        {!v.recebido_em && <>
          <button className="p-1 text-suave hover:text-tinta" aria-label="Editar pedido" onClick={editar}><Pencil size={16} /></button>
          <button className="p-1 text-suave hover:text-red-400" aria-label="Apagar pedido" onClick={() => confirm('Apagar este pedido?') && void rodar(async () => await supabase.from('vendas').delete().eq('id', v.id), 'Pedido apagado.')}><Trash2 size={16} /></button></>}
      </div>
      <ol className="flex flex-wrap gap-1.5 text-xs" aria-label="Andamento">
        {STATUS.map((s, i) => { const feito = STATUS.findIndex((x) => x.k === v.status) >= i; return <li key={s.k} className={`rounded-full px-2.5 py-1 ${feito ? 'bg-destaque text-sobre' : 'bg-vazio text-suave'}`}>{s.k === 'entregue' ? rotuloStatus({ status: 'entregue', entrega_tipo: v.entrega_tipo }) : s.rotulo}</li>; })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
        <div className="text-sm">
          <p><b className="tabular-nums">{brl(p.clientePaga)}</b> {p.junto && <span className="text-suave">({brl(p.produto)} + entrega {brl(p.taxa)})</span>}</p>
          <p className={`text-xs ${v.recebido_em ? 'text-emerald-400' : 'text-amber-300'}`}>{v.recebido_em ? `Recebido ${dataCurta(v.recebido_em)}${v.forma ? ` (${FORMAS.find((f) => f[0] === v.forma)?.[1]})` : ''}` : 'A receber'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {prox && <button className="btn-claro" onClick={() => (prox === 'pronto' || (prox === 'entregue' && v.entrega_tipo === 'definir')) && !v.recebido_em ? setEntrega(prox) : void avancar(prox)}>
            <Check size={16} /> {prox === 'entregue' ? rotuloStatus({ status: 'entregue', entrega_tipo: v.entrega_tipo }) : STATUS.find((s) => s.k === prox)!.rotulo}</button>}
          {v.status !== 'lancado' && <button className="p-2 text-suave hover:text-tinta" aria-label="Voltar um passo" title="Voltar um passo"
            onClick={() => void rodar(async () => await supabase.from('vendas').update({ status: STATUS[STATUS.findIndex((s) => s.k === v.status) - 1].k, entregue_em: null }).eq('id', v.id))}><Undo2 size={15} /></button>}
          {v.recebido_em ? <button className="btn-claro" onClick={() => confirm('Desfazer o recebimento? A entrada sai de Finanças.') && void rodar(async () => await supabase.rpc('desfazer_recebimento', { p_venda: v.id }), 'Recebimento desfeito.')}>Desfazer recebimento</button>
            : !receber && <button className="btn-primario" onClick={() => setReceber(true)}>Receber</button>}
          {!v.recebido_em && v.status !== 'lancado' && v.status !== 'fazendo' && !entrega && <button className="text-sm text-suave hover:text-tinta underline-offset-2 hover:underline" onClick={() => setEntrega('mudar')}>Mudar entrega</button>}
        </div>
      </div>
      {entrega && <EscolherEntrega v={v} rodar={rodar} fechar={() => setEntrega(null)} depois={entrega === 'mudar' ? undefined : () => avancar(entrega)} />}
      {receber && <Receber v={v} contas={contas} hoje={hoje} rodar={rodar} fechar={() => setReceber(false)} />}
    </article>
  );
}

function Receber({ v, contas, hoje, rodar, fechar }: { v: Venda; contas: { conta_id: string; nome: string }[]; hoje: string; rodar: Rodar; fechar: () => void }) {
  const p = pagamento(v);
  const [forma, setForma] = useState<string>('pix');
  const [conta, setConta] = useState(contas[0]?.conta_id ?? '');
  const [contaMoto, setContaMoto] = useState(contas[0]?.conta_id ?? '');
  const [dia, setDia] = useState(hoje);
  async function ok(e: FormEvent) {
    e.preventDefault();
    if (await rodar(async () => await supabase.rpc('receber_venda', { p_venda: v.id, p_conta: conta, p_forma: forma, p_dia: dia, p_conta_motoboy: p.junto ? contaMoto : null }),
      p.junto ? `Recebido: entrou ${brl(p.clientePaga)} e saiu ${brl(p.taxa)} do motoboy. Ficou ${brl(p.produto)} em Finanças.` : `Recebido: ${brl(p.produto)} entrou em Finanças.`)) fechar();
  }
  return (
    <form onSubmit={ok} className="space-y-3 rounded-xl bg-vazio p-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="rotulo">Como pagou</span>
          <select className="campo" value={forma} onChange={(e) => setForma(e.target.value)}>{FORMAS.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
        <label className="block"><span className="rotulo">Entrou na conta</span>
          <select className="campo" value={conta} onChange={(e) => setConta(e.target.value)} required>{contas.map((c) => <option key={c.conta_id} value={c.conta_id}>{c.nome}</option>)}</select></label>
      </div>
      <label className="block"><span className="rotulo">Dia</span><CampoData valor={dia} mudar={(x) => setDia(x || hoje)} /></label>
      {p.junto && <label className="block"><span className="rotulo">Paguei o motoboy ({brl(p.taxa)}) com</span>
        <select className="campo" value={contaMoto} onChange={(e) => setContaMoto(e.target.value)}>{contas.map((c) => <option key={c.conta_id} value={c.conta_id}>{c.nome}</option>)}</select></label>}
      {v.entrega_tipo === 'definir' && <p className="text-xs text-amber-300">A entrega ainda está a definir: se for delivery com taxa paga junto, escolha a entrega antes de receber.</p>}
      <p className="text-xs text-suave">{p.junto ? `Em Finanças: +${brl(p.produto)} venda, +${brl(p.taxa)} taxa de entrega e −${brl(p.taxa)} motoboy. Sobra ${brl(p.produto)}.`
        : p.motoboyDireto ? `Em Finanças entra ${brl(p.produto)}. A entrega (${brl(p.taxa)}) o cliente paga direto ao motoboy.` : `Em Finanças entra ${brl(p.produto)}.`}</p>
      <div className="flex gap-2"><button className="btn-primario" disabled={!conta}>Confirmar recebimento</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

function EscolherEntrega({ v, rodar, fechar, depois }: { v: Venda; rodar: Rodar; fechar: () => void; depois?: () => Promise<boolean> }) {
  const [tipo, setTipo] = useState<'retirada' | 'delivery'>(v.entrega_tipo === 'delivery' ? 'delivery' : 'retirada');
  const [taxa, setTaxa] = useState(centavos(v.taxa_entrega) ? valorTxt(v.taxa_entrega) : '');
  const [paga, setPaga] = useState<Venda['entrega_paga']>(v.entrega_paga);
  const t = tipo === 'delivery' ? lerValorDigitado(taxa) ?? 0 : 0;
  async function ok(e: FormEvent) {
    e.preventDefault();
    if (!(await rodar(async () => await supabase.rpc('definir_entrega', { p_venda: v.id, p_tipo: tipo, p_taxa: paraDecimal(t), p_paga: paga }), depois ? undefined : 'Entrega alterada.'))) return;
    if (depois) await depois();
    fechar();
  }
  return (
    <form onSubmit={ok} className="space-y-3 rounded-xl bg-vazio p-3">
      <p className="font-medium text-sm">Como vai sair este pedido?</p>
      <Abas itens={[['retirada', 'Cliente retira'], ['delivery', 'Delivery']] as const} atual={tipo} mudar={setTipo} />
      {tipo === 'delivery' && (
        <div className="space-y-2">
          <label className="block"><span className="rotulo">Taxa de entrega</span><input className="campo max-w-40" inputMode="decimal" placeholder="0,00" value={taxa} onChange={(e) => setTaxa(e.target.value)} /></label>
          <Abas itens={[['junto', 'Cliente paga junto (eu pago o motoboy)'], ['motoboy', 'Cliente paga direto ao motoboy']] as const} atual={paga} mudar={setPaga} />
          {t > 0 && paga === 'junto' && <p className="text-xs text-suave">O cliente paga {brl(centavos(v.total) + t)}: {brl(centavos(v.total))} do pedido + {brl(t)} da entrega.</p>}
        </div>
      )}
      <div className="flex gap-2"><button className="btn-primario">{depois ? 'Confirmar' : 'Salvar entrega'}</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

function FormVenda({ venda, clientes, produtos, fechar, uid, membros, dono, hoje, rodar, nomeDe, verDono }: Base & { venda?: Venda; clientes: Cliente[]; produtos: Produto[]; fechar: () => void }) {
  const [quem, setQuem] = useState(venda?.dono_id ?? dono ?? uid);
  const [cliente, setCliente] = useState(venda?.cliente_id ?? '');
  const [novoCliente, setNovoCliente] = useState('');
  const [buscaCli, setBuscaCli] = useState('');
  const [montando, setMontando] = useState<{ p: Produto; nome: string; valor: Centavos } | null>(null);
  const [livreDe, setLivreDe] = useState<Produto | null>(null);
  const [itens, setItens] = useState<Item[]>(venda?.venda_itens?.map((i) => ({ ...i })) ?? []);
  const [livre, setLivre] = useState({ nome: '', valor: '' });
  const [acr, setAcr] = useState(venda ? valorTxt(venda.acrescimo) : '');
  const [desc, setDesc] = useState(venda ? valorTxt(venda.desconto) : '');
  const [dia, setDia] = useState(venda?.dia ?? hoje);
  const [entrega, setEntrega] = useState(venda?.entrega ?? '');
  const [obs, setObs] = useState(venda?.descricao ?? '');
  const [erro, setErro] = useState('');
  const dele = produtos.filter((p) => p.ativo && p.dono_id === quem && p.tipo !== 'adicional');
  const adicionais = produtos.filter((p) => p.ativo && p.dono_id === quem && p.tipo === 'adicional' && p.produto_variacoes.length);
  const limpar = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const achados = buscaCli.trim() ? clientes.filter((c) => limpar(c.nome).includes(limpar(buscaCli.trim())) || (soNumeros(buscaCli).length >= 3 && c.telefone?.includes(soNumeros(buscaCli))))
    .sort((a, b) => Number(b.dono_id === quem) - Number(a.dono_id === quem)).slice(0, 8) : [];
  const escolhido = clientes.find((c) => c.id === cliente);
  const total = totalVenda(itens, lerValorDigitado(acr) ?? 0, lerValorDigitado(desc) ?? 0);
  // item igual (mesmo nome e valor) soma na quantidade
  const add = (nome: string, valor: Centavos, produto_id: string | null, qtd = 1) => setItens((l) => {
    const k = l.findIndex((x) => x.nome === nome && centavos(x.valor) === valor);
    return k >= 0 ? l.map((x, j) => (j === k ? { ...x, qtd: Math.min(999, x.qtd + qtd) } : x)) : [...l, { produto_id, nome, valor: paraDecimal(valor), qtd }];
  });

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    if (!itens.length) return setErro('Coloque pelo menos um item.');
    if (total < 0) return setErro('O desconto passou do valor.');
    let cli: string | null = cliente || null;
    if (cliente === '+' ) {
      if (!novoCliente.trim()) return setErro('Escreva o nome do cliente.');
      const r = await supabase.from('clientes').insert({ nome: novoCliente.trim(), dono_id: quem }).select('id').single();
      if (r.error) return setErro('Não deu para criar o cliente.');
      cli = r.data.id;
    }
    const ok = await rodar(async () => await supabase.rpc('salvar_venda', {
      p_venda: venda?.id ?? null, p_dono: quem, p_cliente: cli, p_dia: dia, p_entrega: entrega || null, p_descricao: obs,
      p_acrescimo: paraDecimal(lerValorDigitado(acr) ?? 0), p_desconto: paraDecimal(lerValorDigitado(desc) ?? 0),
      p_itens: itens.map((i) => ({ produto_id: i.produto_id, nome: i.nome, valor: paraDecimal(centavos(i.valor)), qtd: i.qtd })),
      p_entrega_tipo: venda?.entrega_tipo ?? 'definir', p_taxa: venda ? paraDecimal(centavos(venda.taxa_entrega)) : 0, p_entrega_paga: venda?.entrega_paga ?? 'junto',
    }), `${venda ? 'Pedido alterado' : 'Pedido lançado'}${membros.length > 1 ? ` (de ${primeiro(nomeDe(quem))})` : ''}.`);
    if (ok) verDono(quem);
    if (ok) fechar();
  }

  return (
    <form onSubmit={salvar} className="card space-y-3 max-w-xl">
      <h2 className="font-bold text-lg">{venda ? 'Editar pedido' : 'Novo pedido'}</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        {membros.length > 1 && <EscolheDono membros={membros} valor={quem} mudar={(v) => { setQuem(v); setItens([]); }} />}
      </div>
      <div className="space-y-1.5">
        <span className="rotulo">Cliente</span>
        {escolhido ? (
          <div className="flex items-center gap-2 rounded-xl bg-vazio px-3 py-2"><span className="flex-1 min-w-0 break-words font-medium">{escolhido.nome}</span>
            <button type="button" className="text-sm text-suave hover:text-tinta" onClick={() => { setCliente(''); setBuscaCli(''); }}>Trocar</button></div>
        ) : cliente === '+' ? (
          <div className="flex gap-2"><input className="campo flex-1" placeholder="Nome do cliente novo" value={novoCliente} onChange={(e) => setNovoCliente(e.target.value)} maxLength={80} autoFocus />
            <button type="button" className="btn-claro" onClick={() => setCliente('')}>Voltar</button></div>
        ) : (
          <>
            <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" aria-hidden="true" />
              <input className="campo pl-9" type="search" placeholder="Procurar por nome ou número" aria-label="Procurar cliente" value={buscaCli} onChange={(e) => setBuscaCli(e.target.value)} /></div>
            {achados.length > 0 && <ul className="rounded-xl border border-white/10 divide-y divide-white/8">{achados.map((c) => (
              <li key={c.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-white/5" onClick={() => setCliente(c.id)}>{c.nome}{c.telefone && <span className="text-xs text-suave"> · {telefoneBr(c.telefone)}</span>}</button></li>))}</ul>}
            {buscaCli.trim() && !achados.length && <p className="text-xs text-suave">Ninguém com esse nome.</p>}
            <button type="button" className="text-sm text-destaque-forte" onClick={() => { setCliente('+'); setNovoCliente(buscaCli.trim()); }}>+ Cliente novo{buscaCli.trim() && `: ${buscaCli.trim()}`}</button>
          </>
        )}
      </div>

      <fieldset className="space-y-2"><legend className="rotulo">Itens</legend>
        {itens.map((i, k) => (
          <div key={k} className="flex items-center gap-2">
            <input className="campo w-16 text-center" inputMode="numeric" aria-label="Quantidade" value={i.qtd} onChange={(e) => setItens((l) => l.map((x, j) => (j === k ? { ...x, qtd: Math.min(999, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)) } : x)))} />
            <span className="flex-1 min-w-0 break-words text-sm">{i.nome}</span>
            <span className="tabular-nums text-sm">{brl(centavos(i.valor) * i.qtd)}</span>
            <button type="button" className="p-1 text-suave hover:text-red-400" aria-label={`Tirar ${i.nome}`} onClick={() => setItens((l) => l.filter((_, j) => j !== k))}><X size={15} /></button>
          </div>
        ))}
        {dele.length > 0 && <Catalogo produtos={dele} adicionar={(l) => l.forEach((x) => add(x.nome, x.valor, x.produto_id, x.qtd))}
          livre={(pr) => { setLivreDe(pr); setMontando(null); }}
          montar={(pr, va) => { setLivreDe(null); setMontando({ p: pr, nome: `${pr.nome} ${va.nome.split(' (')[0]}`, valor: centavos(va.valor) }); }}
          temAdicionais={adicionais.length > 0} />}
        {livreDe && <ValorLivre p={livreDe} fechar={() => setLivreDe(null)} adicionar={(nome, valor) => { add(nome, valor, livreDe.id); setLivreDe(null); }} />}
        {montando && <Montar m={montando} adicionais={adicionais} fechar={() => setMontando(null)} adicionar={(nome, valor) => { add(nome, valor, montando.p.id); setMontando(null); }} />}
        <div className="flex gap-2">
          <input className="campo flex-1" placeholder="Outro item" value={livre.nome} onChange={(e) => setLivre({ ...livre, nome: e.target.value })} maxLength={120} />
          <input className="campo w-28" inputMode="decimal" placeholder="Valor" value={livre.valor} onChange={(e) => setLivre({ ...livre, valor: e.target.value })} />
          <button type="button" className="btn-claro" aria-label="Adicionar item" onClick={() => { const v = lerValorDigitado(livre.valor); if (livre.nome.trim() && v !== null) { add(livre.nome.trim(), v, null); setLivre({ nome: '', valor: '' }); } }}><Plus size={16} /></button>
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="rotulo">Acréscimo</span><input className="campo" inputMode="decimal" placeholder="0,00" value={acr} onChange={(e) => setAcr(e.target.value)} /></label>
        <label className="block"><span className="rotulo">Desconto</span><input className="campo" inputMode="decimal" placeholder="0,00" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <label className="block"><span className="rotulo">Dia do pedido</span><CampoData valor={dia} mudar={(x) => setDia(x || hoje)} /></label>
        <label className="block"><span className="rotulo">Entregar dia</span><CampoData valor={entrega} mudar={setEntrega} /></label>
      </div>
      <label className="block"><span className="rotulo">Observação</span><input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} placeholder="sabor, tema, endereço…" /></label>
      <p className="text-sm">Total do pedido <b className="tabular-nums">{brl(Math.max(0, total))}</b> <span className="text-xs text-suave">· retirada ou delivery você escolhe quando ficar pronto</span></p>
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

/** catálogo com busca: marca a quantidade de vários itens e adiciona tudo de uma vez */
function Catalogo({ produtos, adicionar, livre, montar, temAdicionais }: { produtos: Produto[]; temAdicionais: boolean;
  adicionar: (l: { nome: string; valor: Centavos; produto_id: string; qtd: number }[]) => void; livre: (p: Produto) => void; montar: (p: Produto, v: Produto['produto_variacoes'][number]) => void }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const limpar = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = limpar(busca.trim());
  type Linha = { p: Produto; v: Produto['produto_variacoes'][number] | null };
  const linhas = produtos.flatMap((p): Linha[] => (p.valor_livre ? [{ p, v: null }] : p.produto_variacoes.map((v) => ({ p, v }))))
    .filter(({ p, v }) => !q || q.split(/\s+/).every((w) => limpar(`${p.nome} ${v?.nome ?? ''}`).includes(w)));
  const marcados = linhas.filter(({ v }) => v && qtd[v.id]);
  const todos = produtos.flatMap((p) => p.produto_variacoes.map((v) => ({ p, v }))).filter(({ v }) => qtd[v.id]);
  const soma = todos.reduce((s, { v }) => s + centavos(v.valor) * qtd[v.id], 0), n = todos.reduce((s, { v }) => s + qtd[v.id], 0);
  const mudar = (id: string, d: number) => setQtd((x) => ({ ...x, [id]: Math.max(0, Math.min(999, (x[id] ?? 0) + d)) }));
  if (!aberto) return <button type="button" className="btn-claro w-full" onClick={() => setAberto(true)}><Plus size={16} /> Adicionar do catálogo</button>;
  return (
    <div className="space-y-2 rounded-xl bg-vazio p-3">
      <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" aria-hidden="true" />
        <input className="campo pl-9" type="search" placeholder="Procurar produto (ex.: brigadeiro, 18 cm)" aria-label="Procurar produto" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus /></div>
      <ul className="max-h-80 overflow-y-auto divide-y divide-white/8">
        {linhas.map(({ p, v }) => {
          const k = v?.id ?? p.id, n1 = v ? qtd[v.id] ?? 0 : 0;
          return (
            <li key={k} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="flex-1 min-w-0 break-words">{p.nome}{v && <span className="text-suave"> · {v.nome}</span>}</span>
              {!v ? <button type="button" className="btn-claro px-3 py-1" onClick={() => livre(p)}>Valor livre</button>
                : p.pede_adicionais && temAdicionais ? <><span className="tabular-nums text-suave">{brl(centavos(v.valor))}</span><button type="button" className="btn-claro px-3 py-1" onClick={() => montar(p, v)}>Montar</button></>
                : <>
                  <span className="tabular-nums text-suave">{brl(centavos(v.valor))}</span>
                  {n1 > 0 && <button type="button" className="grid place-items-center size-8 rounded-full bg-white/10" aria-label={`Menos ${v.nome}`} onClick={() => mudar(v.id, -1)}>−</button>}
                  {n1 > 0 && <input className="w-10 bg-transparent text-center tabular-nums" inputMode="numeric" aria-label={`Quantidade de ${v.nome}`} value={n1}
                    onChange={(e) => setQtd((x) => ({ ...x, [v.id]: Math.min(999, Number(e.target.value.replace(/\D/g, '')) || 0) }))} />}
                  <button type="button" className={`grid place-items-center size-8 rounded-full ${n1 ? 'bg-destaque text-sobre' : 'bg-white/10'}`} aria-label={`Mais ${v.nome}`} onClick={() => mudar(v.id, 1)}>+</button>
                </>}
            </li>
          );
        })}
        {!linhas.length && <li className="py-2 text-sm text-suave">Nada com esse nome. Use "Outro item" abaixo.</li>}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-primario" disabled={!n} onClick={() => {
          adicionar(todos.map(({ p, v }) => ({ nome: `${p.nome} – ${v.nome}`, valor: centavos(v.valor), produto_id: p.id, qtd: qtd[v.id] })));
          setQtd({}); setBusca(''); setAberto(false);
        }}>{n ? `Adicionar ${n} ${n === 1 ? 'item' : 'itens'} · ${brl(soma)}` : 'Toque em + para marcar'}</button>
        <button type="button" className="btn-claro" onClick={() => { setAberto(false); setQtd({}); setBusca(''); }}>Fechar</button>
        {marcados.length < todos.length && <span className="text-xs text-suave">{todos.length - marcados.length} marcado(s) fora da busca também entram</span>}
      </div>
    </div>
  );
}

function ValorLivre({ p, adicionar, fechar }: { p: Produto; adicionar: (nome: string, valor: Centavos) => void; fechar: () => void }) {
  const [oque, setOque] = useState('');
  const [valor, setValor] = useState('');
  const v = lerValorDigitado(valor);
  return (
    <div className="space-y-2 rounded-xl bg-vazio p-3">
      <p className="text-sm font-medium">{p.nome}</p>
      <div className="flex gap-2">
        <input className="campo flex-1" placeholder="O que é (opcional)" value={oque} onChange={(e) => setOque(e.target.value)} maxLength={100} autoFocus />
        <input className="campo w-28" inputMode="decimal" placeholder="Valor" value={valor} onChange={(e) => setValor(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-primario" disabled={v === null} onClick={() => v !== null && adicionar(oque.trim() ? `${p.nome} – ${oque.trim()}` : p.nome, v)}>Adicionar{v !== null && ` ${brl(v)}`}</button>
        <button type="button" className="btn-claro" onClick={fechar}>Cancelar</button>
      </div>
    </div>
  );
}

/** produto que pergunta os adicionais (ex.: bolo: massa e recheio); cada adicional soma ao preço */
function Montar({ m, adicionais, adicionar, fechar }: { m: { p: Produto; nome: string; valor: Centavos }; adicionais: Produto[]; adicionar: (nome: string, valor: Centavos) => void; fechar: () => void }) {
  const [esc, setEsc] = useState<Record<string, string>>({});
  const extra = adicionais.reduce((s, a) => s + centavos(a.produto_variacoes.find((v) => v.id === esc[a.id])?.valor ?? 0), 0);
  const falta = adicionais.filter((a) => !esc[a.id]);
  const nome = `${m.nome} – ${adicionais.map((a) => { const v = a.produto_variacoes.find((x) => x.id === esc[a.id]); return v ? `${a.nome.toLowerCase()} ${v.nome}` : ''; }).filter(Boolean).join(', ')}`;
  return (
    <div className="space-y-2 rounded-xl bg-vazio p-3">
      <p className="text-sm font-medium">{m.nome} · {brl(m.valor)}</p>
      {adicionais.map((a) => (
        <label key={a.id} className="block"><span className="rotulo">{a.nome}</span>
          <select className="campo" value={esc[a.id] ?? ''} onChange={(e) => setEsc({ ...esc, [a.id]: e.target.value })}>
            <option value="">Escolha…</option>{a.produto_variacoes.map((v) => <option key={v.id} value={v.id}>{v.nome}{centavos(v.valor) ? ` (+ ${brl(centavos(v.valor))})` : ''}</option>)}</select></label>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-primario" disabled={falta.length > 0} onClick={() => adicionar(nome.slice(0, 120), m.valor + extra)}>Adicionar {brl(m.valor + extra)}</button>
        <button type="button" className="btn-claro" onClick={fechar}>Cancelar</button>
        {falta.length > 0 && <span className="text-xs text-suave">Falta escolher: {falta.map((a) => a.nome.toLowerCase()).join(', ')}</span>}
      </div>
    </div>
  );
}

// ---- Clientes
export function Clientes({ clientes, vendas, tarefas, datas, novaData, ...b }: Base & { clientes: Cliente[]; vendas: Venda[]; tarefas: TarefaCliente[]; datas: DataDoCliente[]; novaData: (c: Cliente, fechar: () => void, item?: DataDoCliente) => ReactNode }) {
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const limpo = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const r = ranking(vendas, clientes).filter(({ c }) => !busca.trim() || limpo(c.nome).includes(limpo(busca.trim())) || (soNumeros(busca).length >= 3 && c.telefone?.includes(soNumeros(busca))));
  return (
    <div className="space-y-4">
      {novo ? <FormCliente {...b} fechar={() => setNovo(false)} /> : <button className="btn-primario" onClick={() => setNovo(true)}><Plus size={16} /> Novo cliente</button>}
      {clientes.length > 5 && <input className="campo max-w-xl" type="search" placeholder="Procurar por nome ou número" aria-label="Procurar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />}
      {!clientes.length && !novo && <p className="card text-suave max-w-xl">Nenhum cliente ainda.</p>}
      <ul className="space-y-2 max-w-3xl">
        {r.map(({ c, vendas: n, total, ultima }, i) => (
          <li key={c.id} className="card p-0 overflow-hidden">
            <button type="button" className="w-full flex items-center gap-3 p-4 text-left" aria-expanded={aberto === c.id} onClick={() => setAberto(aberto === c.id ? null : c.id)}>
              <span className={`grid place-items-center size-8 shrink-0 rounded-full text-sm font-bold ${i < 3 && n ? 'bg-destaque text-sobre' : 'bg-vazio text-suave'}`}>{n ? i + 1 : '–'}</span>
              <span className="flex-1 min-w-0"><span className="block font-medium break-words">{c.nome}</span>
                <span className="block text-xs text-suave">{n ? `${n} ${n === 1 ? 'pedido' : 'pedidos'} · último ${dataCurta(ultima)}` : 'Sem pedidos'}{b.membros.length > 1 && ` · de ${primeiro(b.nomeDe(c.dono_id))}`}</span></span>
              <span className="tabular-nums text-sm font-semibold">{n ? brl(total) : ''}</span>
            </button>
            {aberto === c.id && <DetalheCliente {...b} c={c} vendas={vendas.filter((v) => v.cliente_id === c.id)} tarefas={tarefas.filter((t) => t.cliente_id === c.id)} datas={datas.filter((d) => d.cliente_id === c.id)} novaData={novaData} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FormCliente({ c, fechar, uid, membros, dono, rodar, verDono }: Base & { c?: Cliente; fechar: () => void }) {
  const [nome, setNome] = useState(c?.nome ?? '');
  const [tel, setTel] = useState(c?.telefone ?? '');
  const [obs, setObs] = useState(c?.obs ?? '');
  const [quem, setQuem] = useState(c?.dono_id ?? dono ?? uid);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const t = soNumeros(tel);
    const dados = { nome: nome.trim(), telefone: t.length >= 8 ? t : null, obs: obs.trim() || null, dono_id: quem };
    if (await rodar(async () => c ? await supabase.from('clientes').update(dados).eq('id', c.id) : await supabase.from('clientes').insert(dados), c ? 'Cliente alterado.' : 'Cliente guardado.')) { verDono(quem); fechar(); }
  }
  return (
    <form onSubmit={salvar} className="card space-y-3 max-w-xl">
      <label className="block"><span className="rotulo">Nome</span><input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required /></label>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block"><span className="rotulo">Telefone</span><input className="campo" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="(71) 99999-0000" /></label>
        {membros.length > 1 && <EscolheDono membros={membros} valor={quem} mudar={setQuem} />}
      </div>
      <label className="block"><span className="rotulo">Observação</span><input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} placeholder="gosta de chocolate, alergia…" /></label>
      <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

function DetalheCliente({ c, vendas, tarefas, datas, novaData, ...b }: Base & { c: Cliente; vendas: Venda[]; tarefas: TarefaCliente[]; datas: DataDoCliente[]; novaData: (c: Cliente, fechar: () => void, item?: DataDoCliente) => ReactNode }) {
  const [formData, setFormData] = useState<null | 'nova' | DataDoCliente>(null);
  const repete = (d: DataDoCliente) => (!d.repete ? 'uma vez' : d.tipo === 'bebe' ? 'todo mês até 1 ano' : d.tipo === 'outra' && d.a_cada === 'mes' ? 'todo mês' : d.tipo === 'outra' && d.a_cada === 'semana' ? 'toda semana' : 'todo ano');
  const [editar, setEditar] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [dia, setDia] = useState('');
  if (editar) return <div className="px-4 pb-4"><FormCliente {...b} c={c} fechar={() => setEditar(false)} /></div>;
  return (
    <div className="space-y-3 border-t border-white/8 p-4 text-sm">
      {c.telefone && <a href={`tel:${c.telefone}`} className="inline-flex items-center gap-1.5 text-destaque-forte tabular-nums"><Phone size={14} /> {telefoneBr(c.telefone)}</a>}
      {c.obs && <p className="break-words text-suave">{c.obs}</p>}
      {vendas.length > 0 && <div><p className="rotulo">Pedidos</p><ul className="space-y-1">{[...vendas].sort((a, d) => d.dia.localeCompare(a.dia)).map((v) => (
        <li key={v.id} className="flex justify-between gap-2"><span className="break-words">{dataCurta(v.dia)} · {(v.venda_itens ?? []).map((i) => i.nome).join(', ')}</span><span className="tabular-nums">{brl(centavos(v.total))}</span></li>))}</ul></div>}
      <div><p className="rotulo">Datas deste cliente (o app lembra sempre)</p>
        {datas.length > 0 && <ul className="space-y-1">{datas.map((d) => { const v = vezes(d, b.hoje).proxima; return (
          <li key={d.id} className="flex items-center gap-2">
            <CalendarHeart size={14} className="shrink-0 text-apoio" />
            <span className="flex-1 break-words">{d.tipo === 'aniversario' ? 'Aniversário' : d.tipo === 'bebe' ? `Mesversário de ${d.nome}` : d.ocasiao} <span className="text-suave">· {repete(d)}{v && ` · próxima ${dataCurta(v.dia)} (${emQuantos(b.hoje, v.dia)})`}</span></span>
            <button className="p-1 text-suave hover:text-tinta" aria-label="Editar data" onClick={() => setFormData(d)}><Pencil size={14} /></button>
            <button className="p-1 text-suave hover:text-red-400" aria-label="Apagar data" onClick={() => confirm('Apagar esta data?') && void b.rodar(async () => await supabase.from('empreender_datas').delete().eq('id', d.id))}><Trash2 size={14} /></button>
          </li>); })}</ul>}
        {formData ? <div className="mt-2">{novaData(c, () => setFormData(null), formData === 'nova' ? undefined : formData)}</div>
          : <button className="mt-1 text-sm text-destaque-forte" onClick={() => setFormData('nova')}>+ Data (aniversário, todo mês, toda semana…)</button>}
      </div>
      <div><p className="rotulo">Lembretes deste cliente</p>
        <ul className="space-y-1">{tarefas.map((t) => (
          <li key={t.id} className={`flex items-center gap-2 ${t.feito_em ? 'opacity-50' : ''}`}>
            <Marcar feito={!!t.feito_em} rotulo={`${t.feito_em ? 'Desmarcar' : 'Concluir'} ${t.titulo}`} onClick={() => void b.rodar(async () => await supabase.from('empreender_tarefas').update({ feito_em: t.feito_em ? null : new Date().toISOString() }).eq('id', t.id))} />
            <span className={`flex-1 break-words ${t.feito_em ? 'line-through' : ''}`}>{t.titulo}{t.dia && <span className="text-suave"> · {dataCurta(t.dia)}</span>}</span>
            <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${t.titulo}`} onClick={() => void b.rodar(async () => await supabase.from('empreender_tarefas').delete().eq('id', t.id))}><Trash2 size={14} /></button>
          </li>))}</ul>
        <form className="mt-2 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (titulo.trim() && await b.rodar(async () => await supabase.from('empreender_tarefas').insert({ titulo: titulo.trim(), dia: dia || null, cliente_id: c.id, dono_id: c.dono_id }))) { setTitulo(''); setDia(''); } }}>
          <input className="campo flex-1 min-w-40" placeholder="Ex.: ligar para oferecer o bolo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} />
          <div className="w-40"><CampoData valor={dia} mudar={setDia} rotulo="Dia (opcional)" /></div>
          <button className="btn-claro" aria-label="Adicionar lembrete"><Plus size={16} /></button>
        </form>
      </div>
      <div className="flex gap-3 pt-1">
        <button className="inline-flex items-center gap-1 text-suave hover:text-tinta" onClick={() => setEditar(true)}><Pencil size={14} /> Editar</button>
        <button className="inline-flex items-center gap-1 text-suave hover:text-red-400" onClick={() => confirm(`Apagar "${c.nome}"? As datas e lembretes dele saem; os pedidos ficam sem cliente.`) && void b.rodar(async () => await supabase.from('clientes').delete().eq('id', c.id), 'Cliente apagado.')}><Trash2 size={14} /> Apagar</button>
      </div>
    </div>
  );
}

// ---- Produtos
const DICA: Record<Produto['tipo'], string> = { produto: 'Variação (ex.: Pequeno, 1 kg)', servico: 'Opção (ex.: Básico, Completo)', adicional: 'Opção (ex.: Chocolate)' };
const TIPOS = [['produto', 'Produto'], ['servico', 'Serviço'], ['adicional', 'Adicional (massa, recheio…)']] as const;

export function Produtos({ produtos, ...b }: Base & { produtos: Produto[] }) {
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<Produto['tipo']>('produto');
  const [valor, setValor] = useState('');
  const [livre, setLivre] = useState(false);
  const [quem, setQuem] = useState(b.dono ?? b.uid);
  const [lote, setLote] = useState(false);
  useEffect(() => { if (b.dono) setQuem(b.dono); }, [b.dono]);
  const ordem = (p: Produto) => (p.tipo === 'adicional' ? 1 : 0);
  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    const v = livre ? null : lerValorDigitado(valor);
    const r = await supabase.from('produtos').insert({ nome: nome.trim(), tipo, dono_id: quem, valor_livre: tipo !== 'adicional' && livre }).select('id').single();
    if (r.error) { await b.rodar(async () => r); return; }
    // com valor: já cria a opção "Valor único" (serviço sem variações)
    if (v !== null) await supabase.from('produto_variacoes').insert({ produto_id: r.data.id, nome: 'Valor único', valor: paraDecimal(v) });
    await b.rodar(async () => ({ error: null }), v !== null ? 'Guardado.' : 'Guardado. Agora coloque as opções e os valores.');
    b.verDono(quem);
    setNome(''); setValor(''); setLivre(false);
  }
  return (
    <div className="space-y-4 max-w-3xl">
      <form className="card space-y-3" onSubmit={criar}>
        <h2 className="font-bold text-lg">Novo produto ou serviço</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><span className="rotulo">Nome</span><input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder={tipo === 'servico' ? 'Ex.: Restauração de servidor' : tipo === 'adicional' ? 'Ex.: Massa, Recheio' : 'Ex.: Bolo, Docinhos'} /></label>
          {b.membros.length > 1 && <EscolheDono membros={b.membros} valor={quem} mudar={setQuem} />}
        </div>
        <Abas itens={TIPOS} atual={tipo} mudar={setTipo} />
        {tipo !== 'adicional' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-destaque size-5" checked={livre} onChange={(e) => setLivre(e.target.checked)} /> Valor livre (no pedido pergunto o que é e quanto custa)</label>}
        {tipo !== 'adicional' && !livre && <label className="block"><span className="rotulo">Valor (se tiver um só; com opções, deixe vazio)</span><input className="campo max-w-40" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></label>}
        {tipo === 'adicional' && <p className="text-xs text-suave">Adicional é perguntado ao montar um produto (ex.: no bolo, a massa e o recheio). O valor de cada opção soma ao preço; use 0 quando não muda.</p>}
        <button className="btn-primario" disabled={!nome.trim()}><Plus size={16} /> Guardar</button>
      </form>
      {produtos.length > 0 && (lote ? <Lote produtos={produtos} rodar={b.rodar} fechar={() => setLote(false)} />
        : <button className="btn-claro" onClick={() => setLote(true)}><Percent size={15} /> Mudar preços em lote</button>)}
      {!produtos.length && <p className="text-suave">Nenhum produto ainda.</p>}
      {[...produtos].sort((x, y) => ordem(x) - ordem(y) || x.nome.localeCompare(y.nome)).map((p) => <CartaoProduto key={p.id} p={p} {...b} />)}
    </div>
  );
}

function Lote({ produtos, rodar, fechar }: { produtos: Produto[]; rodar: Rodar; fechar: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set(produtos.filter((p) => p.tipo !== 'adicional').map((p) => p.id)));
  const [modo, setModo] = useState<'percentual' | 'valor'>('percentual');
  const [txt, setTxt] = useState('');
  const n = Number(txt.trim().replace(',', '.'));
  const valido = txt.trim() !== '' && Number.isFinite(n) && n !== 0;
  const novo = (v: number | string) => { const c = centavos(v); return modo === 'percentual' ? Math.round(c * (1 + n / 100)) : c + Math.round(n * 100); };
  const exemplo = produtos.filter((p) => sel.has(p.id)).flatMap((p) => p.produto_variacoes.map((v) => ({ p, v }))).slice(0, 4);
  async function aplicar(e: FormEvent) {
    e.preventDefault();
    if (!valido || !sel.size) return;
    if (await rodar(async () => await supabase.rpc('reajustar_precos', { p_produtos: [...sel], p_modo: modo, p_valor: n }), 'Preços atualizados. Pedidos antigos continuam com o valor da época.')) fechar();
  }
  return (
    <form onSubmit={aplicar} className="card space-y-3">
      <h2 className="font-bold text-lg">Mudar preços em lote</h2>
      <Abas itens={[['percentual', 'Em %'], ['valor', 'Em R$']] as const} atual={modo} mudar={setModo} />
      <label className="block"><span className="rotulo">{modo === 'percentual' ? 'Quanto % (use - para baixar)' : 'Quantos reais em cada opção (use - para baixar)'}</span>
        <input className="campo max-w-40" inputMode="decimal" placeholder={modo === 'percentual' ? '10' : '5,00'} value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
      <fieldset><legend className="rotulo">Em quais</legend>
        <div className="flex flex-wrap gap-1.5">
          {produtos.map((p) => <button key={p.id} type="button" aria-pressed={sel.has(p.id)} onClick={() => { const s = new Set(sel); if (s.has(p.id)) s.delete(p.id); else s.add(p.id); setSel(s); }}
            className={`rounded-full border px-3 py-1 text-sm ${sel.has(p.id) ? 'bg-destaque border-destaque text-sobre' : 'border-white/10 text-suave'}`}>{p.nome}</button>)}
        </div>
      </fieldset>
      {valido && exemplo.length > 0 && <ul className="text-xs text-suave space-y-0.5">{exemplo.map(({ p, v }) => <li key={v.id}>{p.nome} {v.nome}: {brl(centavos(v.valor))} → <b className="text-tinta">{brl(novo(v.valor))}</b></li>)}</ul>}
      <div className="flex gap-2"><button className="btn-primario" disabled={!valido || !sel.size}>Aplicar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

function CartaoProduto({ p, rodar, membros, nomeDe }: Base & { p: Produto }) {
  const [vn, setVn] = useState('');
  const [vv, setVv] = useState('');
  const [editar, setEditar] = useState(false);
  const [nome, setNome] = useState(p.nome);
  const [tipo, setTipo] = useState(p.tipo);
  const [pede, setPede] = useState(p.pede_adicionais);
  const [livreP, setLivreP] = useState(p.valor_livre);
  const [ev, setEv] = useState<{ id: string; nome: string; valor: string } | null>(null);
  return (
    <section className={`card space-y-2 ${p.ativo ? '' : 'opacity-60'}`}>
      {editar ? (
        <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (nome.trim() && await rodar(async () => await supabase.from('produtos').update({ nome: nome.trim(), tipo, pede_adicionais: tipo === 'adicional' ? false : pede, valor_livre: tipo === 'adicional' ? false : livreP }).eq('id', p.id), 'Alterado.')) setEditar(false); }}>
          <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} aria-label="Nome" />
          <Abas itens={TIPOS} atual={tipo} mudar={setTipo} />
          {tipo !== 'adicional' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-destaque size-5" checked={livreP} onChange={(e) => setLivreP(e.target.checked)} /> Valor livre (no pedido pergunto o que é e quanto custa)</label>}
          {tipo !== 'adicional' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-destaque size-5" checked={pede} onChange={(e) => setPede(e.target.checked)} /> Ao vender, perguntar os adicionais (ex.: massa e recheio)</label>}
          <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={() => { setEditar(false); setNome(p.nome); setTipo(p.tipo); setPede(p.pede_adicionais); }}>Cancelar</button></div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 min-w-40 font-bold break-words">{p.nome} <span className="text-xs font-normal text-suave">{p.tipo === 'servico' ? 'serviço' : p.tipo}{p.pede_adicionais && ' · pergunta adicionais'}{p.valor_livre && ' · valor livre'}{membros.length > 1 && ` · de ${primeiro(nomeDe(p.dono_id))}`}{!p.ativo && ' · fora de venda'}</span></h3>
          <button className="p-1 text-suave hover:text-tinta" aria-label={`Editar ${p.nome}`} onClick={() => setEditar(true)}><Pencil size={15} /></button>
          <button className="text-sm text-suave hover:text-tinta" onClick={() => void rodar(async () => await supabase.from('produtos').update({ ativo: !p.ativo }).eq('id', p.id))}>{p.ativo ? 'Tirar de venda' : 'Voltar a vender'}</button>
          <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${p.nome}`} onClick={() => confirm(`Apagar "${p.nome}" e as opções? Pedidos antigos continuam com o nome.`) && void rodar(async () => await supabase.from('produtos').delete().eq('id', p.id))}><Trash2 size={15} /></button>
        </div>
      )}
      {p.valor_livre ? <p className="text-sm text-suave">No pedido, escolha "{p.nome} (valor livre)" e digite o que é e o valor.</p> : <>
      <ul className="divide-y divide-white/8">{p.produto_variacoes.map((v) => ev?.id === v.id ? (
        <li key={v.id} className="py-1.5">
          <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const c = lerValorDigitado(ev.valor); if (ev.nome.trim() && c !== null && await rodar(async () => await supabase.from('produto_variacoes').update({ nome: ev.nome.trim(), valor: paraDecimal(c) }).eq('id', v.id))) setEv(null); }}>
            <input className="campo flex-1" value={ev.nome} onChange={(e) => setEv({ ...ev, nome: e.target.value })} maxLength={60} aria-label="Nome da opção" />
            <input className="campo w-28" inputMode="decimal" value={ev.valor} onChange={(e) => setEv({ ...ev, valor: e.target.value })} aria-label="Valor" />
            <button className="btn-primario px-3" aria-label="Salvar opção"><Check size={16} /></button>
            <button type="button" className="btn-claro px-3" aria-label="Cancelar" onClick={() => setEv(null)}><X size={16} /></button>
          </form>
        </li>
      ) : (
        <li key={v.id} className="flex items-center gap-2 py-1.5 text-sm">
          <span className="flex-1 break-words">{v.nome}</span>
          <span className="tabular-nums">{p.tipo === 'adicional' ? (centavos(v.valor) ? `+ ${brl(centavos(v.valor))}` : 'sem acréscimo') : brl(centavos(v.valor))}</span>
          <button className="p-1 text-suave hover:text-tinta" aria-label={`Editar ${v.nome}`} onClick={() => setEv({ id: v.id, nome: v.nome, valor: valorTxt(v.valor) })}><Pencil size={14} /></button>
          <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${v.nome}`} onClick={() => void rodar(async () => await supabase.from('produto_variacoes').delete().eq('id', v.id))}><X size={14} /></button>
        </li>))}</ul>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const c = lerValorDigitado(vv || (p.tipo === 'adicional' ? '0' : '')); if (c !== null && await rodar(async () => await supabase.from('produto_variacoes').insert({ produto_id: p.id, nome: vn.trim() || 'Valor único', valor: paraDecimal(c) }))) { setVn(''); setVv(''); } }}>
        <input className="campo flex-1" placeholder={DICA[p.tipo]} value={vn} onChange={(e) => setVn(e.target.value)} maxLength={60} />
        <input className="campo w-28" inputMode="decimal" placeholder={p.tipo === 'adicional' ? '+ 0,00' : 'Valor'} value={vv} onChange={(e) => setVv(e.target.value)} />
        <button className="btn-claro" aria-label="Adicionar opção"><Plus size={16} /></button>
      </form>
      </>}
    </section>
  );
}

// ---- Negócio: categorias de cada um e o resumo do mês
export function Negocios({ negocios, vendas, clientes, cats, ...b }: Base & { negocios: Negocio[]; vendas: Venda[]; clientes: Cliente[]; cats: Categoria[] }) {
  const [mes, setMes] = useState(b.hoje.slice(0, 7));
  const [gastos, setGastos] = useState<{ dono: string; valor: Centavos }[]>([]);
  const quem = b.dono ? b.membros.filter((m) => m.id === b.dono) : b.membros;
  const ate = `${mes}-31`, de = `${mes}-01`;
  const doMes = vendas.filter((v) => v.dia >= de && v.dia <= ate);
  const r = resumoVendas(doMes);
  const top = ranking(doMes, clientes).filter((x) => x.vendas)[0];
  const abaixo = useMemo(() => (id: string | null) => { const s = new Set<string>(); if (!id) return s; const ir = (x: string) => { s.add(x); cats.filter((c) => c.pai_id === x).forEach((c) => ir(c.id)); }; ir(id); return s; }, [cats]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const lista: { dono: string; valor: Centavos }[] = [];
      for (const n of negocios.filter((x) => quem.some((m) => m.id === x.dono_id) && x.categoria_gasto)) {
        const ids = [...abaixo(n.categoria_gasto)];
        const [t, k] = await Promise.all([
          supabase.from('transactions').select('valor').eq('tipo', 'saida').is('estornado_em', null).in('categoria_id', ids).gte('dia', de).lte('dia', ate),
          supabase.from('card_purchases').select('valor_total').is('estornado_em', null).in('categoria_id', ids).gte('dia_compra', de).lte('dia_compra', ate),
        ]);
        lista.push({ dono: n.dono_id, valor: (t.data ?? []).reduce((s, x) => s - centavos(x.valor), 0) + (k.data ?? []).reduce((s, x) => s + centavos(x.valor_total), 0) });
      }
      if (vivo) setGastos(lista);
    })();
    return () => { vivo = false; };
  }, [negocios, mes, b.dono, abaixo]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalGastos = gastos.reduce((s, g) => s + g.valor, 0);
  const mover = (n: number) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n; setMes(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`); };
  return (
    <div className="space-y-4 max-w-3xl">
      <section className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-lg">{b.dono ? `Negócio de ${primeiro(b.nomeDe(b.dono))}` : 'Os dois juntos'}</h2>
          <div className="flex items-center gap-1 rounded-full bg-black/40 border border-white/10 p-1">
            <button className="p-1.5 rounded-full hover:bg-white/10" aria-label="Mês anterior" onClick={() => mover(-1)}><ChevronLeft size={18} /></button>
            <span className="min-w-28 text-center text-sm font-medium first-letter:uppercase">{NOMES_MES[Number(mes.slice(5)) - 1]}/{mes.slice(0, 4)}</span>
            <button className="p-1.5 rounded-full hover:bg-white/10" aria-label="Próximo mês" onClick={() => mover(1)}><ChevronRight size={18} /></button>
          </div>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div><dt className="text-suave">Vendido</dt><dd className="text-xl font-bold tabular-nums">{brl(r.vendido)}</dd><dd className="text-xs text-suave">{r.pedidos} {r.pedidos === 1 ? 'pedido' : 'pedidos'}</dd></div>
          <div><dt className="text-suave">Recebido</dt><dd className="text-xl font-bold tabular-nums text-emerald-400">{brl(r.recebido)}</dd></div>
          <div><dt className="text-suave">A receber</dt><dd className="text-xl font-bold tabular-nums text-amber-300">{brl(r.aReceber)}</dd></div>
          <div><dt className="text-suave">Gastos do negócio</dt><dd className="text-xl font-bold tabular-nums">{brl(totalGastos)}</dd></div>
        </dl>
        <p className="text-sm text-suave">{r.recebido || totalGastos ? <>Recebido − gastos: <b className="text-tinta tabular-nums">{brl(r.recebido - totalGastos)}</b>. </> : ''}{top && <>Quem mais comprou: <b className="text-tinta">{top.c.nome}</b> ({brl(top.total)}).</>}</p>
      </section>
      {quem.map((m) => <ConfigNegocio key={m.id} m={m} n={negocios.find((x) => x.dono_id === m.id)} cats={cats} {...b} />)}
    </div>
  );
}

function ConfigNegocio({ m, n, cats, rodar }: Base & { m: { id: string; nome: string }; n?: Negocio; cats: Categoria[] }) {
  const [nome, setNome] = useState(n?.nome ?? '');
  const [ent, setEnt] = useState(n?.categoria_entrada ?? '');
  const [gas, setGas] = useState(n?.categoria_gasto ?? '');
  const [tx, setTx] = useState(n?.categoria_taxa ?? '');
  const [mo, setMo] = useState(n?.categoria_motoboy ?? '');
  const opcoes = (tipo: Categoria['tipo']) => cats.filter((c) => c.tipo === tipo && c.ativa).map((c) => ({ id: c.id, nome: nomeCompleto(cats, c.id) })).sort((a, b) => a.nome.localeCompare(b.nome));
  const sel = (rot: string, v: string, set: (x: string) => void, tipo: Categoria['tipo'], vazio: string) => (
    <label className="block"><span className="rotulo">{rot}</span>
      <select className="campo" value={v} onChange={(e) => set(e.target.value)}><option value="">{vazio}</option>{opcoes(tipo).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
  );
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const dados = { nome: nome.trim() || 'Meu negócio', categoria_entrada: ent || null, categoria_gasto: gas || null, categoria_taxa: tx || null, categoria_motoboy: mo || null };
    await rodar(async () => n ? await supabase.from('negocios').update(dados).eq('id', n.id) : await supabase.from('negocios').insert({ ...dados, dono_id: m.id }), 'Negócio salvo.');
  }
  return (
    <form onSubmit={salvar} className="card space-y-3">
      <h3 className="font-bold">Negócio de {primeiro(m.nome)}</h3>
      <label className="block"><span className="rotulo">Nome</span><input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Confeitaria, Serviços…" /></label>
      <div className="grid sm:grid-cols-2 gap-3">
        {sel('Vendas entram em', ent, setEnt, 'receita', 'Escolha…')}
        {sel('Gastos do negócio ficam em', gas, setGas, 'despesa', 'Escolha…')}
        {sel('Taxa de entrega entra em', tx, setTx, 'receita', 'A mesma das vendas')}
        {sel('Pagamento do motoboy sai em', mo, setMo, 'despesa', 'A mesma dos gastos')}
      </div>
      <button className="btn-primario">Salvar</button>
    </form>
  );
}
