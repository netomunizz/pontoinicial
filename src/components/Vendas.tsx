// Empreender do casal: pedidos (andamento, entrega, receber), clientes, produtos com variações e o negócio de cada um.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Pencil, Phone, Plus, Store, Trash2, Truck, Undo2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { brl, centavos, lerValorDigitado, paraDecimal, type Centavos } from '../lib/dinheiro';
import { nomeCompleto, type Categoria } from '../lib/categorias';
import { NOMES_MES } from '../lib/eventos';
import { soNumeros, telefoneBr } from '../lib/empreender';
import { pagamento, proximoStatus, ranking, resumoVendas, rotuloStatus, STATUS, totalVenda, type Cliente, type Item, type Venda } from '../lib/vendas';
import { CampoData } from './CampoData';
import { Abas, Marcar, dataCurta } from './ui';

export type Rodar = (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => Promise<boolean>;
export interface Produto { id: string; dono_id: string; nome: string; tipo: 'produto' | 'servico'; ativo: boolean; produto_variacoes: { id: string; nome: string; valor: number | string }[] }
export interface Negocio { id: string; dono_id: string; nome: string; categoria_entrada: string | null; categoria_gasto: string | null; categoria_taxa: string | null; categoria_motoboy: string | null }
export interface TarefaCliente { id: string; titulo: string; dia: string | null; feito_em: string | null; dono_id: string | null; cliente_id: string | null }
interface Base { uid: string; membros: { id: string; nome: string }[]; dono: string | null; hoje: string; rodar: Rodar; nomeDe: (id: string) => string }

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
  const p = pagamento(v), prox = proximoStatus(v.status);
  const atrasada = v.status !== 'entregue' && !!v.entrega && v.entrega < hoje;
  return (
    <article className={`card p-4 space-y-3 ${atrasada ? 'border-red-400/50' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="grid place-items-center size-10 shrink-0 rounded-full bg-destaque-suave text-apoio">{v.entrega_tipo === 'delivery' ? <Truck size={19} /> : <Store size={19} />}</span>
        <div className="flex-1 min-w-0">
          <p className="font-bold break-words leading-snug">{cliente?.nome ?? 'Sem cliente'}{membros.length > 1 && <span className="text-xs font-normal text-suave"> · de {primeiro(nomeDe(v.dono_id))}</span>}</p>
          <p className="text-sm break-words">{(v.venda_itens ?? []).map((i) => `${i.qtd > 1 ? `${i.qtd}× ` : ''}${i.nome}`).join(', ')}{v.descricao && <span className="text-suave"> · {v.descricao}</span>}</p>
          <p className={`text-xs ${atrasada ? 'text-red-400' : 'text-suave'}`}>
            {v.entrega_tipo === 'delivery' ? 'Delivery' : 'Retirada'}{v.entrega && ` · ${dataCurta(v.entrega)}`}{atrasada && ' (atrasado)'}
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
          {prox && <button className="btn-claro" onClick={() => void rodar(async () => await supabase.from('vendas').update({ status: prox, ...(prox === 'entregue' ? { entregue_em: hoje } : {}) }).eq('id', v.id))}>
            <Check size={16} /> {prox === 'entregue' ? rotuloStatus({ status: 'entregue', entrega_tipo: v.entrega_tipo }) : STATUS.find((s) => s.k === prox)!.rotulo}</button>}
          {v.status !== 'lancado' && <button className="p-2 text-suave hover:text-tinta" aria-label="Voltar um passo" title="Voltar um passo"
            onClick={() => void rodar(async () => await supabase.from('vendas').update({ status: STATUS[STATUS.findIndex((s) => s.k === v.status) - 1].k, entregue_em: null }).eq('id', v.id))}><Undo2 size={15} /></button>}
          {v.recebido_em ? <button className="btn-claro" onClick={() => confirm('Desfazer o recebimento? A entrada sai de Finanças.') && void rodar(async () => await supabase.rpc('desfazer_recebimento', { p_venda: v.id }), 'Recebimento desfeito.')}>Desfazer recebimento</button>
            : !receber && <button className="btn-primario" onClick={() => setReceber(true)}>Receber</button>}
        </div>
      </div>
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
      <p className="text-xs text-suave">{p.junto ? `Em Finanças: +${brl(p.produto)} venda, +${brl(p.taxa)} taxa de entrega e −${brl(p.taxa)} motoboy. Sobra ${brl(p.produto)}.`
        : p.motoboyDireto ? `Em Finanças entra ${brl(p.produto)}. A entrega (${brl(p.taxa)}) o cliente paga direto ao motoboy.` : `Em Finanças entra ${brl(p.produto)}.`}</p>
      <div className="flex gap-2"><button className="btn-primario" disabled={!conta}>Confirmar recebimento</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

function FormVenda({ venda, clientes, produtos, fechar, uid, membros, dono, hoje, rodar }: Base & { venda?: Venda; clientes: Cliente[]; produtos: Produto[]; fechar: () => void }) {
  const [quem, setQuem] = useState(venda?.dono_id ?? dono ?? uid);
  const [cliente, setCliente] = useState(venda?.cliente_id ?? '');
  const [novoCliente, setNovoCliente] = useState('');
  const [itens, setItens] = useState<Item[]>(venda?.venda_itens?.map((i) => ({ ...i })) ?? []);
  const [livre, setLivre] = useState({ nome: '', valor: '' });
  const [acr, setAcr] = useState(venda ? valorTxt(venda.acrescimo) : '');
  const [desc, setDesc] = useState(venda ? valorTxt(venda.desconto) : '');
  const [dia, setDia] = useState(venda?.dia ?? hoje);
  const [entrega, setEntrega] = useState(venda?.entrega ?? '');
  const [tipo, setTipo] = useState<Venda['entrega_tipo']>(venda?.entrega_tipo ?? 'retirada');
  const [taxa, setTaxa] = useState(venda && centavos(venda.taxa_entrega) ? valorTxt(venda.taxa_entrega) : '');
  const [paga, setPaga] = useState<Venda['entrega_paga']>(venda?.entrega_paga ?? 'junto');
  const [obs, setObs] = useState(venda?.descricao ?? '');
  const [erro, setErro] = useState('');
  const dele = produtos.filter((p) => p.ativo && p.dono_id === quem);
  const meusClientes = clientes.filter((c) => c.dono_id === quem || c.id === cliente);
  const total = totalVenda(itens, lerValorDigitado(acr) ?? 0, lerValorDigitado(desc) ?? 0);
  const t = tipo === 'delivery' ? lerValorDigitado(taxa) ?? 0 : 0;
  const add = (nome: string, valor: Centavos, produto_id: string | null) => setItens((l) => [...l, { produto_id, nome, valor: paraDecimal(valor), qtd: 1 }]);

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
      p_entrega_tipo: tipo, p_taxa: paraDecimal(t), p_entrega_paga: paga,
    }), venda ? 'Pedido alterado.' : 'Pedido lançado.');
    if (ok) fechar();
  }

  return (
    <form onSubmit={salvar} className="card space-y-3 max-w-xl">
      <h2 className="font-bold text-lg">{venda ? 'Editar pedido' : 'Novo pedido'}</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        {membros.length > 1 && <EscolheDono membros={membros} valor={quem} mudar={(v) => { setQuem(v); setCliente(''); }} />}
        <label className="block"><span className="rotulo">Cliente</span>
          <select className="campo" value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Sem cliente</option>{meusClientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}<option value="+">+ Novo cliente</option></select></label>
      </div>
      {cliente === '+' && <input className="campo" placeholder="Nome do cliente" value={novoCliente} onChange={(e) => setNovoCliente(e.target.value)} maxLength={80} />}

      <fieldset className="space-y-2"><legend className="rotulo">Itens</legend>
        {itens.map((i, k) => (
          <div key={k} className="flex items-center gap-2">
            <input className="campo w-16 text-center" inputMode="numeric" aria-label="Quantidade" value={i.qtd} onChange={(e) => setItens((l) => l.map((x, j) => (j === k ? { ...x, qtd: Math.min(999, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)) } : x)))} />
            <span className="flex-1 min-w-0 break-words text-sm">{i.nome}</span>
            <span className="tabular-nums text-sm">{brl(centavos(i.valor) * i.qtd)}</span>
            <button type="button" className="p-1 text-suave hover:text-red-400" aria-label={`Tirar ${i.nome}`} onClick={() => setItens((l) => l.filter((_, j) => j !== k))}><X size={15} /></button>
          </div>
        ))}
        {dele.length > 0 && <select className="campo" value="" aria-label="Adicionar produto" onChange={(e) => {
          const [pid, vid] = e.target.value.split('|'); const pr = dele.find((x) => x.id === pid); const va = pr?.produto_variacoes.find((x) => x.id === vid);
          if (pr && va) add(`${pr.nome} – ${va.nome}`, centavos(va.valor), pr.id);
        }}>
          <option value="">+ Adicionar do catálogo</option>
          {dele.map((pr) => <optgroup key={pr.id} label={pr.nome}>{pr.produto_variacoes.map((va) => <option key={va.id} value={`${pr.id}|${va.id}`}>{va.nome} · {brl(centavos(va.valor))}</option>)}</optgroup>)}
        </select>}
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
      <Abas itens={[['retirada', 'Retirada'], ['delivery', 'Delivery']] as const} atual={tipo} mudar={setTipo} />
      {tipo === 'delivery' && (
        <div className="space-y-2">
          <label className="block"><span className="rotulo">Taxa de entrega</span><input className="campo max-w-40" inputMode="decimal" placeholder="0,00" value={taxa} onChange={(e) => setTaxa(e.target.value)} /></label>
          <Abas itens={[['junto', 'Cliente paga junto (eu pago o motoboy)'], ['motoboy', 'Cliente paga direto ao motoboy']] as const} atual={paga} mudar={setPaga} />
        </div>
      )}
      <label className="block"><span className="rotulo">Observação</span><input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} placeholder="sabor, tema, endereço…" /></label>
      <p className="text-sm">Total do pedido <b className="tabular-nums">{brl(Math.max(0, total))}</b>{t > 0 && paga === 'junto' && <> · cliente paga <b className="tabular-nums">{brl(Math.max(0, total) + t)}</b> com a entrega</>}</p>
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

// ---- Clientes
export function Clientes({ clientes, vendas, tarefas, ...b }: Base & { clientes: Cliente[]; vendas: Venda[]; tarefas: TarefaCliente[] }) {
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
            {aberto === c.id && <DetalheCliente {...b} c={c} vendas={vendas.filter((v) => v.cliente_id === c.id)} tarefas={tarefas.filter((t) => t.cliente_id === c.id)} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FormCliente({ c, fechar, uid, membros, dono, rodar }: Base & { c?: Cliente; fechar: () => void }) {
  const [nome, setNome] = useState(c?.nome ?? '');
  const [tel, setTel] = useState(c?.telefone ?? '');
  const [obs, setObs] = useState(c?.obs ?? '');
  const [quem, setQuem] = useState(c?.dono_id ?? dono ?? uid);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const t = soNumeros(tel);
    const dados = { nome: nome.trim(), telefone: t.length >= 8 ? t : null, obs: obs.trim() || null, dono_id: quem };
    if (await rodar(async () => c ? await supabase.from('clientes').update(dados).eq('id', c.id) : await supabase.from('clientes').insert(dados), c ? 'Cliente alterado.' : 'Cliente guardado.')) fechar();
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

function DetalheCliente({ c, vendas, tarefas, ...b }: Base & { c: Cliente; vendas: Venda[]; tarefas: TarefaCliente[] }) {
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
export function Produtos({ produtos, ...b }: Base & { produtos: Produto[] }) {
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<'produto' | 'servico'>('produto');
  const [quem, setQuem] = useState(b.dono ?? b.uid);
  useEffect(() => { if (b.dono) setQuem(b.dono); }, [b.dono]);
  return (
    <div className="space-y-4 max-w-3xl">
      <form className="card space-y-3" onSubmit={async (e) => { e.preventDefault(); if (nome.trim() && await b.rodar(async () => await supabase.from('produtos').insert({ nome: nome.trim(), tipo, dono_id: quem }), 'Guardado. Agora coloque as variações e os valores.')) setNome(''); }}>
        <h2 className="font-bold text-lg">Novo produto ou serviço</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><span className="rotulo">Nome</span><input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Bolo, Torta, Site…" /></label>
          {b.membros.length > 1 && <EscolheDono membros={b.membros} valor={quem} mudar={setQuem} />}
        </div>
        <Abas itens={[['produto', 'Produto'], ['servico', 'Serviço']] as const} atual={tipo} mudar={setTipo} />
        <button className="btn-primario" disabled={!nome.trim()}><Plus size={16} /> Guardar</button>
      </form>
      {!produtos.length && <p className="text-suave">Nenhum produto ainda.</p>}
      {produtos.map((p) => <CartaoProduto key={p.id} p={p} {...b} />)}
    </div>
  );
}

function CartaoProduto({ p, rodar, membros, nomeDe }: Base & { p: Produto }) {
  const [vn, setVn] = useState('');
  const [vv, setVv] = useState('');
  return (
    <section className={`card space-y-2 ${p.ativo ? '' : 'opacity-60'}`}>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 font-bold break-words">{p.nome} <span className="text-xs font-normal text-suave">{p.tipo === 'servico' ? 'serviço' : 'produto'}{membros.length > 1 && ` · de ${primeiro(nomeDe(p.dono_id))}`}{!p.ativo && ' · fora de venda'}</span></h3>
        <button className="text-sm text-suave hover:text-tinta" onClick={() => void rodar(async () => await supabase.from('produtos').update({ ativo: !p.ativo }).eq('id', p.id))}>{p.ativo ? 'Tirar de venda' : 'Voltar a vender'}</button>
        <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${p.nome}`} onClick={() => confirm(`Apagar "${p.nome}" e as variações? Pedidos antigos continuam com o nome.`) && void rodar(async () => await supabase.from('produtos').delete().eq('id', p.id))}><Trash2 size={15} /></button>
      </div>
      <ul className="divide-y divide-white/8">{p.produto_variacoes.map((v) => (
        <li key={v.id} className="flex items-center gap-2 py-1.5 text-sm">
          <span className="flex-1 break-words">{v.nome}</span>
          <button className="tabular-nums hover:text-destaque-forte" title="Mudar valor" onClick={() => { const n = prompt(`Novo valor de ${v.nome}:`, valorTxt(v.valor)); const c = n ? lerValorDigitado(n) : null; if (c !== null) void rodar(async () => await supabase.from('produto_variacoes').update({ valor: paraDecimal(c) }).eq('id', v.id)); }}>{brl(centavos(v.valor))}</button>
          <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${v.nome}`} onClick={() => void rodar(async () => await supabase.from('produto_variacoes').delete().eq('id', v.id))}><X size={14} /></button>
        </li>))}</ul>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const c = lerValorDigitado(vv); if (vn.trim() && c !== null && await rodar(async () => await supabase.from('produto_variacoes').insert({ produto_id: p.id, nome: vn.trim(), valor: paraDecimal(c) }))) { setVn(''); setVv(''); } }}>
        <input className="campo flex-1" placeholder="Variação (ex.: 1 kg, Pequeno)" value={vn} onChange={(e) => setVn(e.target.value)} maxLength={60} />
        <input className="campo w-28" inputMode="decimal" placeholder="Valor" value={vv} onChange={(e) => setVv(e.target.value)} />
        <button className="btn-claro" aria-label="Adicionar variação"><Plus size={16} /></button>
      </form>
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
