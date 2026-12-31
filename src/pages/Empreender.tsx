import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Baby, BriefcaseBusiness, Cake, CalendarHeart, Check, ChartColumn, Copy, MessageCircle, Pencil, Phone, Plus, Trash2, Undo2 } from 'lucide-react';
import { CampoData } from '../components/CampoData';
import { Abas, Marcar, dataCurta } from '../components/ui';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { CAMPOS_CATEGORIA, type Categoria } from '../lib/categorias';
import { brl } from '../lib/dinheiro';
import { pagamento } from '../lib/vendas';
import type { Cliente, Venda } from '../lib/vendas';
import { Clientes, Negocios, Pedidos, Produtos, type Negocio, type Produto, type TarefaCliente } from '../components/Vendas';
import { isoLocal } from '../lib/datas';
import { NOMES_MES, useAoMudar } from '../lib/eventos';
import { contato, emQuantos, jaFalei, mensagem, naHora, nascimento, quanto, soNumeros, telefoneBr, vezes, type DataCliente, type Tarefa } from '../lib/empreender';

type Rodar = (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => Promise<boolean>;
type Aba = 'pedidos' | 'clientes' | 'produtos' | 'lembretes' | 'negocio';
const ICONES = { aniversario: Cake, bebe: Baby, outra: CalendarHeart };

export function Empreender() {
  const hoje = isoLocal();
  const { sessao, membros } = useSessao();
  const uid = sessao!.user.id;
  const [aba, setAba] = useState<Aba>('pedidos');
  const [ver, setVer] = useState<string>(uid); // de quem: uma pessoa ou 'juntos'
  const [datasTodas, setDatas] = useState<(DataCliente & { dono_id: string })[]>([]);
  const [tarefasTodas, setTarefas] = useState<(Tarefa & TarefaCliente)[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [negocios, setNegocios] = useState<Negocio[]>([]);
  const [contas, setContas] = useState<{ conta_id: string; nome: string }[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [nova, setNova] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [msg, setMsg] = useState<{ erro: boolean; texto: string } | null>(null);
  const [pronto, setPronto] = useState(false);

  const carregar = useCallback(async () => {
    const [d, t, c, p, v, n, k, g] = await Promise.all([
      supabase.from('empreender_datas').select('*'), supabase.from('empreender_tarefas').select('*').order('criado_em', { ascending: false }),
      supabase.from('clientes').select('id,dono_id,nome,telefone,obs').order('nome'),
      supabase.from('produtos').select('id,dono_id,nome,tipo,ativo,pede_adicionais,valor_livre,produto_variacoes(id,nome,valor)').order('nome'),
      supabase.from('vendas').select('*,venda_itens(produto_id,nome,valor,qtd)').order('dia', { ascending: false }).limit(1000),
      supabase.from('negocios').select('*'), supabase.from('saldos').select('conta_id,nome,ativa,tipo'), supabase.from('categories').select(CAMPOS_CATEGORIA),
    ]);
    const err = d.error ?? t.error ?? c.error ?? p.error ?? v.error ?? n.error ?? k.error ?? g.error;
    if (err) { setMsg({ erro: true, texto: mensagemErro(err) }); return; }
    setDatas(d.data as never); setTarefas(t.data as never); setClientes(c.data as Cliente[]); setVendas(v.data as Venda[]); setNegocios(n.data as Negocio[]);
    setProdutos((p.data as Produto[]).map((x) => ({ ...x, produto_variacoes: [...x.produto_variacoes].sort((a, b) => Number(a.valor) - Number(b.valor)) })));
    setContas((k.data ?? []).filter((x) => x.ativa && x.tipo !== 'pessoa')); setCats(g.data as Categoria[]); setPronto(true);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  const rodar: Rodar = async (fn, ok) => {
    setMsg(null);
    const { error } = await fn();
    if (error) { setMsg({ erro: true, texto: mensagemErro(error) }); return false; }
    if (ok) setMsg({ erro: false, texto: ok });
    await carregar(); return true;
  };

  const dono = ver === 'juntos' ? null : ver;
  const doDono = <T extends { dono_id?: string | null }>(l: T[]) => (dono ? l.filter((x) => (x.dono_id ?? '') === dono) : l);
  const datas = doDono(datasTodas), tarefas = doDono(tarefasTodas);
  const nomeDe = (id: string) => membros.find((m) => m.id === id)?.nome ?? '';
  // salvou algo de outra pessoa: a tela passa a mostrar o dela (senão parece que não salvou)
  const verDono = (id: string) => setVer((v) => (v === 'juntos' || v === id ? v : id));
  const servicoDe = (id: string) => negocios.find((n) => n.dono_id === id)?.tipo === 'servicos';
  const base = { uid, membros, dono, hoje, rodar, nomeDe, verDono, servicoDe };
  const limpo = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const alvo = limpo(busca.trim()), numero = soNumeros(busca);
  const lista = datas.filter((x) => !alvo || limpo([x.nome, x.ocasiao, x.comprador_nome, x.comprador_relacao, x.pedido].filter(Boolean).join(' ')).includes(alvo) || (numero.length >= 3 && [x.telefone, x.comprador_telefone].some((t) => t?.includes(numero))))
    .map((x) => ({ x, v: vezes(x, hoje) })).sort((a, b) => (a.v.proxima?.dia ?? '9999').localeCompare(b.v.proxima?.dia ?? '9999') || a.x.nome.localeCompare(b.x.nome));
  const grupos = [
    { titulo: 'Hora de falar', itens: lista.filter(({ x }) => naHora(x, hoje)) },
    { titulo: 'Próximas datas', itens: lista.filter(({ x, v }) => !naHora(x, hoje) && v.proxima) },
    { titulo: 'Já passaram', itens: lista.filter(({ v }) => !v.proxima) },
  ].filter((g) => g.itens.length);

  return (
    <div className="space-y-5">
      <header><h1 className="text-3xl">Empreender</h1></header>
      <div className="grid grid-cols-2 gap-2 max-w-2xl">
        {membros.map((m) => {
          const n = negocios.find((x) => x.dono_id === m.id);
          const vs = vendas.filter((v) => v.dono_id === m.id);
          const abertos = vs.filter((v) => v.status !== 'entregue').length, receber = vs.filter((v) => !v.recebido_em).reduce((t, v) => t + pagamento(v).produto, 0);
          const sel = ver === m.id;
          return (
            <button key={m.id} type="button" aria-pressed={sel} onClick={() => { setVer(m.id); if (aba === 'negocio' && ver === 'juntos') setAba('pedidos'); setMsg(null); }}
              className={`card p-3 text-left transition-colors ${sel ? 'border-destaque bg-destaque/10' : 'hover:border-white/20'}`}>
              <BriefcaseBusiness size={18} className={sel ? 'text-destaque-forte' : 'text-suave'} />
              <span className="mt-1 block font-bold break-words leading-snug">{n?.nome ?? `Negócio de ${m.nome.split(' ')[0]}`}</span>
              <span className="block text-xs text-suave">{m.id === uid ? 'Seu' : m.nome.split(' ')[0]}{pronto && ` · ${abertos} em aberto`}{pronto && receber > 0 && ` · ${brl(receber)} a receber`}</span>
            </button>
          );
        })}
      </div>
      {membros.length > 1 && <button type="button" onClick={() => { setVer(ver === 'juntos' ? uid : 'juntos'); setMsg(null); }} className={`inline-flex items-center gap-1.5 text-sm ${ver === 'juntos' ? 'text-destaque-forte' : 'text-suave hover:text-tinta'}`}>
        <ChartColumn size={15} /> {ver === 'juntos' ? 'Voltar para um negócio' : 'Ver os dois juntos (resumo)'}</button>}
      {ver !== 'juntos' && <Abas itens={[['pedidos', 'Pedidos'], ['clientes', 'Clientes'], ['produtos', 'Produtos'], ['lembretes', 'Lembretes'], ['negocio', 'Resumo']] as const} atual={aba} mudar={(a) => { setAba(a); setMsg(null); }} />}
      {msg && <p role={msg.erro ? 'alert' : 'status'} className={`text-sm ${msg.erro ? 'text-red-400' : 'text-emerald-400'}`}>{msg.texto}</p>}
      {!pronto && !msg && <p className="text-suave">Carregando…</p>}

      {pronto && ver !== 'juntos' && aba === 'lembretes' && <Tarefas itens={tarefas} hoje={hoje} rodar={rodar} dono={dono ?? uid} />}
      {pronto && ver !== 'juntos' && aba === 'lembretes' && (
        <div className="space-y-5">
          <h2 className="font-bold text-lg pt-2">Datas de clientes</h2>
          {nova ? <FormData hoje={hoje} rodar={rodar} fechar={() => setNova(false)} dono={dono ?? uid} /> : <button className="btn-primario" onClick={() => { setNova(true); setEditando(null); }}><Plus size={16} /> Nova pessoa ou data</button>}
          {datas.length > 5 && <input className="campo max-w-xl" type="search" placeholder="Procurar por nome, parente ou número" aria-label="Procurar" value={busca} onChange={(e) => setBusca(e.target.value)} />}
          {!datas.length && !nova && <p className="card text-suave max-w-xl">Guarde aqui o aniversário dos clientes, o mesversário dos bebês e quem comprou. Perto do dia, aparece nos Lembretes do Início.</p>}
          {datas.length > 0 && !lista.length && <p className="text-suave">Ninguém encontrado.</p>}
          {grupos.map((g) => (
            <section key={g.titulo} className="space-y-3">
              <h2 className="font-bold text-lg">{g.titulo}</h2>
              <ul className="grid lg:grid-cols-2 gap-3 items-start">
                {g.itens.map(({ x }) => (
                  <li key={x.id} className="min-w-0">
                    {editando === x.id ? <FormData hoje={hoje} item={x} rodar={rodar} fechar={() => setEditando(null)} dono={x.dono_id} />
                      : <Cartao x={x} hoje={hoje} rodar={rodar} editar={() => { setEditando(x.id); setNova(false); }} />}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {pronto && ver !== 'juntos' && aba === 'pedidos' && <Pedidos {...base} vendas={doDono(vendas)} clientes={clientes} produtos={produtos} contas={contas} negocios={negocios} />}
      {pronto && ver !== 'juntos' && aba === 'clientes' && <Clientes {...base} clientes={doDono(clientes)} vendas={vendas} tarefas={tarefasTodas} datas={datasTodas as never}
        novaData={(c, fechar, item) => <FormData hoje={hoje} rodar={rodar} fechar={fechar} dono={c.dono_id} cliente={c} item={item} />} />}
      {pronto && ver !== 'juntos' && aba === 'produtos' && <Produtos {...base} produtos={doDono(produtos)} />}
      {pronto && (ver === 'juntos' || aba === 'negocio') && <Negocios {...base} negocios={negocios} vendas={doDono(vendas)} clientes={clientes} cats={cats} contas={contas} />}
    </div>
  );
}

function Cartao({ x, hoje, rodar, editar }: { x: DataCliente; hoje: string; rodar: Rodar; editar: () => void }) {
  const [aviso, setAviso] = useState('');
  const { proxima, ultima } = vezes(x, hoje), q = quanto(x, proxima), antes = quanto(x, ultima), Icone = ICONES[x.tipo];
  const falar = contato(x), falado = jaFalei(x, proxima), agora = naHora(x, hoje);
  const oque = x.tipo === 'outra' ? x.ocasiao! + (q ? `: ${q}` : '') : q ? `faz ${q}` : 'aniversário';
  const avisar = (t: string) => { setAviso(t); setTimeout(() => setAviso(''), 3500); };
  async function copiar(t: string, ok: string) { try { await navigator.clipboard.writeText(t); avisar(ok); } catch { avisar('Não deu para copiar.'); } }
  // o número nunca vai em endereço de site: a mensagem sai pelo compartilhar do próprio celular
  async function mandar() {
    const t = mensagem(x, proxima!);
    if (!navigator.share) return copiar(t, 'Mensagem copiada. Cole na conversa.');
    try { await navigator.share({ text: t }); } catch (e) { if ((e as Error).name !== 'AbortError') void copiar(t, 'Mensagem copiada. Cole na conversa.'); }
  }
  return (
    <article className={`card p-4 space-y-3 ${agora ? 'border-destaque/50' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="grid place-items-center size-10 shrink-0 rounded-full bg-destaque-suave text-apoio"><Icone size={19} /></span>
        <div className="flex-1 min-w-0">
          <p className="font-bold break-words leading-snug">{x.nome}</p>
          <p className="text-sm break-words">{oque}{proxima && <> · <span className={agora ? 'text-amber-300' : 'text-suave'}>{dataCurta(proxima.dia)}, {emQuantos(hoje, proxima.dia)}</span></>}{!proxima && ultima && <span className="text-suave"> · foi em {ultima.dia.split('-').reverse().join('/')}</span>}</p>
          {proxima && ultima && antes && <p className="text-xs text-suave">Da última vez {x.tipo === 'outra' ? 'foram' : 'fez'} {antes} ({ultima.dia.split('-').reverse().join('/')})</p>}
        </div>
        <button className="p-1 text-suave hover:text-tinta" aria-label={`Editar ${x.nome}`} onClick={editar}><Pencil size={16} /></button>
        <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${x.nome}`} onClick={() => confirm(`Apagar "${x.nome}" e o número guardado? Não dá para desfazer.`) && void rodar(async () => await supabase.from('empreender_datas').delete().eq('id', x.id), 'Apagado.')}><Trash2 size={16} /></button>
      </div>
      {(x.comprou !== 'pessoa' || x.pedido || falar.telefone || x.telefone) && (
        <div className="text-sm space-y-1 border-t border-white/8 pt-3">
          {x.comprou === 'parente' && <p className="break-words"><span className="text-suave">Quem comprou:</span> {x.comprador_nome}{x.comprador_relacao && ` (${x.comprador_relacao})`}</p>}
          {x.comprou === 'ninguem' && <p className="text-suave">Ainda não comprou.</p>}
          {x.pedido && <p className="break-words"><span className="text-suave">O que foi:</span> {x.pedido}</p>}
          {([[x.comprou === 'parente' ? x.comprador_telefone : null, x.comprador_nome], [x.telefone, x.nome]] as const).filter(([t]) => t).map(([t, de]) => (
            <p key={t} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <a href={`tel:${t}`} className="inline-flex items-center gap-1.5 py-1 text-destaque-forte tabular-nums" aria-label={`Ligar para ${de}`}><Phone size={14} /> {telefoneBr(t!)}</a>
              <button className="inline-flex items-center gap-1 py-1 text-suave hover:text-tinta" onClick={() => void copiar(t!, 'Número copiado.')} aria-label={`Copiar número de ${de}`}><Copy size={14} /> Copiar</button>
              {x.comprou === 'parente' && x.telefone && x.comprador_telefone && <span className="text-xs text-suave break-words">{de}</span>}
            </p>
          ))}
        </div>
      )}
      {proxima && (agora || falado) && (
        <div className="flex flex-wrap items-center gap-2">
          {agora && <button className="btn-primario" onClick={() => void mandar()}><MessageCircle size={16} /> Mensagem</button>}
          {agora ? <button className="btn-claro" onClick={() => void rodar(async () => await supabase.from('empreender_datas').update({ falado_ate: proxima.dia }).eq('id', x.id), x.tipo === 'bebe' || x.repete ? 'Anotado. Eu lembro de novo na próxima.' : 'Anotado.')}><Check size={16} /> Já falei</button>
            : <><span className="inline-flex items-center gap-1 text-sm text-emerald-400"><Check size={15} /> Já falei desta vez</span>
              <button className="inline-flex items-center gap-1 px-1 py-1 text-sm text-suave hover:text-tinta" onClick={() => void rodar(async () => await supabase.from('empreender_datas').update({ falado_ate: null }).eq('id', x.id))}><Undo2 size={14} /> Desfazer</button></>}
        </div>
      )}
      {aviso && <p role="status" className="text-sm text-emerald-400">{aviso}</p>}
    </article>
  );
}

function Escolha<T extends string>({ nome, itens, atual, mudar }: { nome: string; itens: readonly (readonly [T, string])[]; atual: T; mudar: (v: T) => void }) {
  return (
    <div role="group" aria-label={nome}>
      <span className="rotulo">{nome}</span>
      <div className="flex flex-wrap gap-1.5">
        {itens.map(([k, r]) => <button key={k} type="button" aria-pressed={atual === k} onClick={() => mudar(k)} className={`rounded-full border px-3.5 py-1.5 text-sm ${atual === k ? 'bg-destaque border-destaque text-sobre' : 'border-white/10 text-suave'}`}>{r}</button>)}
      </div>
    </div>
  );
}

export function FormData({ hoje, item, rodar, fechar, dono, cliente }: { hoje: string; item?: DataCliente; rodar: Rodar; fechar: () => void; dono: string; cliente?: { id: string; nome: string; telefone: string | null } }) {
  const ini = item && item.tipo === 'aniversario' && item.com_ano ? vezes(item, hoje).ultima : null;
  const [tipo, setTipo] = useState<DataCliente['tipo']>(item?.tipo ?? (cliente ? 'outra' : 'aniversario'));
  const [nome, setNome] = useState(item?.nome ?? cliente?.nome ?? '');
  const [d, setD] = useState(item ? Number(item.dia.slice(8)) : 0), [m, setM] = useState(item ? Number(item.dia.slice(5, 7)) : 0);
  const [idade, setIdade] = useState(ini ? String(ini.meses / 12) : '');
  const [dia, setDia] = useState(item && item.tipo !== 'aniversario' ? item.dia : '');
  const [ocasiao, setOcasiao] = useState(item?.ocasiao ?? ''); const [repete, setRepete] = useState(item?.repete ?? true);
  const [aCada, setACada] = useState<'ano' | 'mes' | 'semana'>(item?.a_cada ?? 'ano');
  const [comprou, setComprou] = useState<DataCliente['comprou']>(item?.comprou ?? 'pessoa');
  const [tel, setTel] = useState(item?.telefone ? telefoneBr(item.telefone) : cliente?.telefone ? telefoneBr(cliente.telefone) : '');
  const [cNome, setCNome] = useState(item?.comprador_nome ?? ''); const [cRel, setCRel] = useState(item?.comprador_relacao ?? ''); const [cTel, setCTel] = useState(item?.comprador_telefone ? telefoneBr(item.comprador_telefone) : '');
  const [pedido, setPedido] = useState(item?.pedido ?? ''); const [avisar, setAvisar] = useState(item?.avisar_dias ?? 15);
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);

  const anos = idade.trim() === '' ? null : Number(idade);
  const quando = tipo === 'aniversario' ? (d && m && (anos === null || (Number.isInteger(anos) && anos >= 0 && anos <= 120)) ? nascimento(m, d, anos, hoje) : '') : dia;
  const previa = quando && !(tipo === 'bebe' && quando > hoje) ? { tipo, dia: quando, repete: tipo !== 'outra' || repete, a_cada: tipo === 'outra' ? aCada : 'ano', com_ano: tipo !== 'aniversario' || anos !== null } : null;
  const pv = previa && vezes(previa, hoje).proxima;

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const t1 = soNumeros(tel), t2 = soNumeros(cTel);
    if (!nome.trim()) return setErro('Escreva o nome.');
    if (tipo === 'aniversario' && (!d || !m)) return setErro('Escolha o dia e o mês.');
    if (!quando) return setErro(tipo === 'aniversario' ? 'A idade vai de 0 a 120.' : 'Informe a data.');
    if (tipo === 'bebe' && quando > hoje) return setErro('A data de nascimento ainda não chegou.');
    if (tipo === 'outra' && !ocasiao.trim()) return setErro('Escreva que data é essa.');
    if (comprou === 'parente' && !cNome.trim()) return setErro('Escreva o nome de quem comprou.');
    if ([t1, comprou === 'parente' ? t2 : ''].some((t) => t && (t.length < 8 || t.length > 13))) return setErro('Confira o número: com DDD, ex.: (11) 90000-0000.');
    const parente = comprou === 'parente';
    const dados = { nome: nome.trim(), tipo, ocasiao: tipo === 'outra' ? ocasiao.trim() : null, dia: quando, com_ano: tipo !== 'aniversario' || anos !== null, repete: tipo !== 'outra' || repete, a_cada: tipo === 'outra' && repete ? aCada : 'ano', telefone: t1 || null, comprou,
      ...(cliente && !item ? { cliente_id: cliente.id } : {}),
      dono_id: dono, comprador_nome: parente ? cNome.trim() : null, comprador_relacao: parente ? cRel.trim() || null : null, comprador_telefone: parente ? t2 || null : null, pedido: pedido.trim() || null, avisar_dias: avisar,
      // mudou a data: volta a lembrar
      ...(item && item.dia !== quando ? { falado_ate: null } : {}) };
    setSalvando(true);
    const ok = await rodar(async () => item ? await supabase.from('empreender_datas').update(dados).eq('id', item.id) : await supabase.from('empreender_datas').insert(dados), item ? 'Alterado.' : `Guardado: ${dados.nome}.`);
    setSalvando(false);
    if (ok) fechar();
  }

  return (
    <form onSubmit={salvar} className="card space-y-4 max-w-xl">
      <h2 className="font-bold text-lg">{item ? 'Editar' : 'Nova pessoa ou data'}</h2>
      <Escolha nome="Que data é?" itens={[['aniversario', 'Aniversário'], ['bebe', 'Bebê (mesversário)'], ['outra', 'Outra data']] as const} atual={tipo} mudar={(t) => { setTipo(t); if (t === 'bebe' && comprou === 'pessoa') setComprou('parente'); }} />
      <label className="block"><span className="rotulo">{tipo === 'bebe' ? 'Nome do bebê' : 'Nome da pessoa'}</span><input className="campo" value={nome} maxLength={80} required onChange={(e) => setNome(e.target.value)} /></label>
      {tipo === 'aniversario' && (
        <>
          <div className="grid grid-cols-[5.5rem_1fr] gap-2">
            <label className="block"><span className="rotulo">Dia</span><select className="campo" aria-label="Dia" value={d} onChange={(e) => setD(Number(e.target.value))}><option value={0}>--</option>{Array.from({ length: m === 2 ? 29 : [4, 6, 9, 11].includes(m) ? 30 : 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
            <label className="block"><span className="rotulo">Mês</span><select className="campo" aria-label="Mês" value={m} onChange={(e) => setM(Number(e.target.value))}><option value={0}>Escolha</option>{NOMES_MES.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select></label>
          </div>
          <label className="block"><span className="rotulo">Quantos anos fez da última vez? (se souber)</span><input className="campo max-w-28" inputMode="numeric" value={idade} onChange={(e) => setIdade(soNumeros(e.target.value).slice(0, 3))} /></label>
        </>
      )}
      {tipo === 'bebe' && <label className="block"><span className="rotulo">Nasceu em</span><CampoData valor={dia} mudar={setDia} required /></label>}
      {tipo === 'outra' && (
        <>
          <label className="block"><span className="rotulo">Que data é essa?</span><input className="campo" placeholder="Ex.: Casamento, formatura" value={ocasiao} maxLength={60} onChange={(e) => setOcasiao(e.target.value)} /></label>
          <label className="block"><span className="rotulo">Data</span><CampoData valor={dia} mudar={setDia} required /></label>
          <Escolha nome="Repete?" itens={[['nao', 'Não repete'], ['ano', 'Todo ano'], ['mes', 'Todo mês'], ['semana', 'Toda semana']] as const} atual={repete ? aCada : 'nao'}
            mudar={(x) => { if (x === 'nao') setRepete(false); else { setRepete(true); setACada(x); if (x === 'semana' && avisar > 6) setAvisar(1); if (x === 'mes' && avisar > 27) setAvisar(3); } }} />
        </>
      )}
      {previa && pv && <p role="status" className="text-sm text-suave">Próxima: <b className="text-tinta">{pv.dia.split('-').reverse().join('/')}{quanto(previa, pv) && `, ${quanto(previa, pv)}`}</b>.{tipo === 'bebe' && pv.meses <= 12 && ' Lembro todo mês até fazer 1 ano; depois, uma vez por ano.'}</p>}

      <Escolha nome="Quem comprou?" itens={[...(tipo === 'bebe' ? [] : [['pessoa', 'A própria pessoa']] as const), ['parente', tipo === 'bebe' ? 'Mãe, pai ou parente' : 'Parente ou outra pessoa'], ['ninguem', 'Ainda ninguém']] as const} atual={comprou} mudar={setComprou} />
      {comprou === 'parente' && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
          <label className="block"><span className="rotulo">Nome de quem comprou</span><input className="campo" value={cNome} maxLength={80} onChange={(e) => setCNome(e.target.value)} /></label>
          <label className="block"><span className="rotulo">O que é da pessoa</span><input className="campo" placeholder="Ex.: mãe, tia" value={cRel} maxLength={40} onChange={(e) => setCRel(e.target.value)} /></label>
          <label className="block"><span className="rotulo">Número de quem comprou</span><input className="campo" type="tel" inputMode="tel" placeholder="(11) 90000-0000" value={cTel} maxLength={20} onChange={(e) => setCTel(e.target.value)} /></label>
        </div>
      )}
      <label className="block"><span className="rotulo">{comprou === 'parente' ? `Número ${tipo === 'bebe' ? 'da família' : 'da pessoa'} (opcional)` : 'Número'}</span><input className="campo" type="tel" inputMode="tel" placeholder="(11) 90000-0000" value={tel} maxLength={20} onChange={(e) => setTel(e.target.value)} /></label>
      <label className="block"><span className="rotulo">O que comprou ou anotação (opcional)</span><textarea className="campo" rows={2} maxLength={300} placeholder="Ex.: bolo de 2 kg, tema safári" value={pedido} onChange={(e) => setPedido(e.target.value)} /></label>
      <label className="block"><span className="rotulo">Me lembrar</span><select className="campo" value={avisar} onChange={(e) => setAvisar(Number(e.target.value))}>{[...new Set([0, 1, 3, 7, 15, 30, avisar])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? `${n} dias antes` : 'no dia'}</option>)}</select></label>
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2"><button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}

function Tarefas({ itens, hoje, rodar, dono }: { itens: Tarefa[]; hoje: string; rodar: Rodar; dono: string }) {
  const [titulo, setTitulo] = useState(''); const [dia, setDia] = useState('');
  const [editando, setEditando] = useState<string | null>(null); const [verFeitas, setVerFeitas] = useState(false);
  const abertas = itens.filter((t) => !t.feito_em).sort((a, b) => (a.dia ?? '9999').localeCompare(b.dia ?? '9999')), feitas = itens.filter((t) => t.feito_em);
  async function criar(e: FormEvent) {
    e.preventDefault();
    if (titulo.trim() && await rodar(async () => await supabase.from('empreender_tarefas').insert({ titulo: titulo.trim(), dia: dia || null, dono_id: dono }))) { setTitulo(''); setDia(''); }
  }
  const linha = (t: Tarefa) => editando === t.id ? <li key={t.id} className="py-2.5"><EditarTarefa t={t} rodar={rodar} fechar={() => setEditando(null)} /></li> : (
    <li key={t.id} className={`flex items-center gap-3 py-2.5 ${t.feito_em ? 'opacity-60' : ''}`}>
      <Marcar feito={!!t.feito_em} rotulo={`${t.feito_em ? 'Desmarcar' : 'Marcar como feita:'} ${t.titulo}`} onClick={() => void rodar(async () => await supabase.from('empreender_tarefas').update({ feito_em: t.feito_em ? null : new Date().toISOString() }).eq('id', t.id))} />
      <div className="flex-1 min-w-0"><p className={`break-words leading-snug ${t.feito_em ? 'line-through' : ''}`}>{t.titulo}</p>
        {t.dia && <p className={`text-xs ${!t.feito_em && t.dia < hoje ? 'text-red-400' : !t.feito_em && t.dia === hoje ? 'text-amber-300' : 'text-suave'}`}>{dataCurta(t.dia)}{!t.feito_em && ` · ${t.dia < hoje ? 'passou do dia' : emQuantos(hoje, t.dia)}`}</p>}</div>
      <button className="p-1 text-suave hover:text-tinta" aria-label={`Editar ${t.titulo}`} onClick={() => setEditando(t.id)}><Pencil size={15} /></button>
      <button className="p-1 text-suave hover:text-red-400" aria-label={`Apagar ${t.titulo}`} onClick={() => confirm(`Apagar "${t.titulo}"?`) && void rodar(async () => await supabase.from('empreender_tarefas').delete().eq('id', t.id))}><Trash2 size={15} /></button>
    </li>
  );
  return (
    <section className="card space-y-3 max-w-xl">
      <form onSubmit={criar} className="space-y-2">
        <input className="campo" placeholder="O que preciso fazer?" aria-label="Nova tarefa" value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} />
        <div className="grid grid-cols-[1fr_auto] items-end gap-2"><label className="block"><span className="rotulo">Para quando? (opcional)</span><CampoData valor={dia} mudar={setDia} /></label><button className="btn-primario" disabled={!titulo.trim()}><Plus size={16} /> Anotar</button></div>
      </form>
      {abertas.length ? <ul className="divide-y divide-white/8">{abertas.map(linha)}</ul> : <p className="text-sm text-suave">Nada para fazer.</p>}
      {feitas.length > 0 && <button className="py-1 text-sm text-suave hover:text-tinta" aria-expanded={verFeitas} onClick={() => setVerFeitas(!verFeitas)}>{verFeitas ? 'Esconder feitas' : `Ver feitas (${feitas.length})`}</button>}
      {verFeitas && <ul className="divide-y divide-white/8">{feitas.map(linha)}</ul>}
    </section>
  );
}

function EditarTarefa({ t, rodar, fechar }: { t: Tarefa; rodar: Rodar; fechar: () => void }) {
  const [titulo, setTitulo] = useState(t.titulo); const [dia, setDia] = useState(t.dia ?? '');
  return (
    <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (titulo.trim() && await rodar(async () => await supabase.from('empreender_tarefas').update({ titulo: titulo.trim(), dia: dia || null }).eq('id', t.id))) fechar(); }}>
      <input className="campo" aria-label="Tarefa" value={titulo} maxLength={160} required onChange={(e) => setTitulo(e.target.value)} />
      <CampoData valor={dia} mudar={setDia} rotulo="Data" />
      <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={fechar}>Cancelar</button></div>
    </form>
  );
}
