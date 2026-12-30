import { CampoData } from './CampoData';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CreditCard, Pencil, SendHorizontal, Undo2, X } from 'lucide-react';
import { IconeIA } from './Icones';
import { supabase } from '../lib/supabase';
import { buscarContas } from '../lib/buscarContas';
import { buscarCompras, buscarLancados } from '../lib/buscarLancados';
import { comContas } from '../lib/custo';
import { mensagemErro, useSessao } from '../lib/sessao';
import { isoLocal, somarDias } from '../lib/datas';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { categoriaDoTexto, competenciaCompra, interpretar, normalizar, type Proposta, type TipoProposta } from '../lib/assistente';
import { avisarMudanca, mesAno } from '../lib/eventos';
import type { Pessoa, Saldo } from '../lib/financas';
import type { Limite } from './Cartoes';
import { EscolheFornecedor, Responsavel, SeletorCategoria, criarComId } from './Escolhas';
import { CAMPOS_CATEGORIA, nomeCompleto, type Categoria, fornecedorDoTexto, nomeFornecedor, trocarValor, valorVigente } from '../lib/categorias';
import { entender, type Intencao, type Pergunta } from '../lib/chat';
import { prepararFrase } from '../lib/linguagem';
import { dividirCompra } from '../lib/dividir';
import { categoriaAprendida, contaDeSempre, type Passado } from '../lib/aprender';
import { ehRotina, responderRotina, type DadosRotina } from '../lib/rotina';
import { separarLancamentos } from '../lib/separar';
import { responder as responderPergunta } from '../lib/perguntas';
import { comprasComoGasto, periodoCurto, responderLancados } from '../lib/lancados';
import { precisaAgenda, responderConversa, type ItemAgenda } from '../lib/conversa';
import type { Lancamento, ParcelaMes } from '../lib/financas';
import { TREINOS, CARDIOS } from '../lib/checkin';
import { CartaoDividido, type PropostaDividida } from './CartaoDividido';
import { CartaoCheckin, CartaoContas, CartaoEstudo, CartaoLembrete } from './CartoesChat';
interface Msg { id: number; de: 'eu' | 'app'; texto: string; proposta?: Proposta; dividida?: PropostaDividida; outra?: Exclude<Intencao, { tipo: 'lancamento' | 'pergunta' | 'conversa' | 'naoEntendi' }>; fechada?: boolean; desfazer?: Desfazer; opcoes?: string }
interface Desfazer { tipo: 'lancamento' | 'compra' | 'transferencia' | 'divisao'; id: string }

const EXEMPLOS = [
  'lance água e luz com vencimento em janeiro',
  'almocei 35, uber 20 e mercado 150 no débito',
  'gastei 100, 50 da moto e 50 do bolo',
  'treinei peito, gastei 700 calorias e bebi toda a água',
  'fiz 2 compras hoje, não lembro se lancei',
  'o que vence essa semana?',
  'quantos treinos fiz esse mês?',
];

let seq = 1;

export function Assistente({ fechar }: { fechar: () => void }) {
  const { sessao, membros, casal } = useSessao();
  const uid = sessao!.user.id;
  const [contas, setContas] = useState<Saldo[]>([]);
  const [cartoes, setCartoes] = useState<Limite[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [ficha, setFicha] = useState<{ nome: string; treinos: string[] } | null>(null);
  const [cardios, setCardios] = useState<string[]>([]);
  const [materias, setMaterias] = useState<{ id: string; nome: string }[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([{ id: 0, de: 'app', texto: 'Escreva como falaria com alguém. Eu monto e você confirma.\n\nTambém crio lembretes: "me lembra do dentista dia 15".' }]);
  const [texto, setTexto] = useState('');
  const [passado, setPassado] = useState<Passado[]>([]);
  const [anterior, setAnterior] = useState<Pergunta | null>(null);
  const [pensando, setPensando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    const [s, l, c, pe, ct, mt, fi, ht, hc] = await Promise.all([
      supabase.from('saldos').select('*').order('nome'),
      supabase.from('limites').select('*').order('nome'),
      supabase.from('categories').select(CAMPOS_CATEGORIA).order('nome'),
      supabase.from('pessoas').select('*').order('nome'),
      supabase.from('cardio_tipos').select('nome').order('nome'),
      supabase.from('study_subjects').select('id,nome').eq('ativo', true).order('nome'),
      supabase.from('fichas').select('id,nome').eq('user_id', uid).eq('ativa', true).maybeSingle(),
      supabase.from('transactions').select('descricao,categoria_id,conta_id,dia').in('tipo', ['entrada', 'saida']).is('estornado_em', null).order('dia', { ascending: false }).limit(400),
      supabase.from('card_purchases').select('descricao,categoria_id').is('estornado_em', null).order('dia_compra', { ascending: false }).limit(200),
    ]);
    setPassado([...(ht.data ?? []), ...(hc.data ?? [])]);
    setCardios((ct.data ?? []).map((x) => x.nome));
    setMaterias(mt.data ?? []);
    if (fi.data) {
      const t = await supabase.from('workout_plans').select('nome').eq('grupo_id', fi.data.id).eq('ativo', true).order('ordem');
      setFicha({ nome: fi.data.nome, treinos: (t.data ?? []).map((x) => x.nome) });
    }
    setPessoas((pe.data ?? []).filter((x: Pessoa) => x.ativa));
    // tudo é do casal: qualquer conta ou cartão ativo
    setContas((s.data ?? []).filter((x: Saldo) => x.ativa));
    setCartoes((l.data ?? []).filter((x: Limite) => x.ativo));
    setCats((c.data ?? []).filter((x: Categoria) => x.ativa));
  }, [uid]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { fim.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar]);

  async function enviar(e?: FormEvent, frase?: string) {
    e?.preventDefault();
    const t = (frase ?? texto).trim();
    if (!t || pensando) return;
    setTexto('');
    setPensando(true);
    try { await tratar(t); } finally { setPensando(false); }
  }

  async function tratar(original: string, soLancar = false) {
    const nomesConta = [...contas, ...cartoes].map((c) => c.nome);
    const t = prepararFrase(original, [...cats.map((c) => c.nome), ...nomesConta, ...pessoas.map((x) => x.nome), ...membros.map((x) => x.nome), ...materias.map((x) => x.nome)]);
    const treinos = ficha?.treinos.length ? ficha.treinos : TREINOS;
    const conhecidas = [...new Set([...passado.map((x) => x.descricao), ...nomesConta].map((x) => normalizar(x ?? '').trim()).filter(Boolean))];
    const it: Intencao = soLancar ? { tipo: 'lancamento' }
      : entender(t, { hoje: isoLocal(), uid, categorias: cats, membros, treinos, cardios: cardios.length ? cardios : CARDIOS, materias, anterior, conhecidas });
    if (it.tipo === 'naoEntendi') {
      const texto = it.pergunta ? 'Essa eu ainda não sei responder. Sei de gastos, contas, check-in, estudos, datas e lembretes.'
        : 'Não entendi se você quer lançar alguma coisa, consultar algo ou só conversar. Me explica?';
      setMsgs((m) => [...m, { id: seq++, de: 'eu', texto: original }, { id: seq++, de: 'app', texto, opcoes: original }]);
      return;
    }
    if (it.tipo === 'conversa') {
      setMsgs((m) => [...m, { id: seq++, de: 'eu', texto: original }]);
      let agenda: ItemAgenda[] = [], erro: unknown = null;
      if (precisaAgenda(it.c)) {
        const r = await supabase.from('agenda').select('titulo,dia,tipo,repete_anual,compartilhado,feito_em').order('dia');
        agenda = r.data ?? []; erro = r.error;
      }
      const resposta = erro ? `Não consegui buscar a agenda: ${mensagemErro(erro)}` : responderConversa(it.c, isoLocal(), agenda, casal);
      setMsgs((m) => [...m, { id: seq++, de: 'app', texto: resposta }]);
      return;
    }
    if (it.tipo === 'pergunta') {
      setMsgs((m) => [...m, { id: seq++, de: 'eu', texto: original }]);
      const q = it.p;
      setAnterior(q);
      if (ehRotina(q)) {
        const { dados, erro } = await buscarRotina(q);
        const resposta = erro ? `Não consegui buscar os dados: ${mensagemErro(erro)}` : responderRotina(q, { ...dados, hoje: isoLocal(), uid, membros });
        setMsgs((m) => [...m, { id: seq++, de: 'app', texto: resposta }]);
        return;
      }
      if (q.assunto === 'lancados') {
        const { dados, erro } = await buscarLancados(q, isoLocal());
        const resposta = erro ? `Não consegui buscar os dados: ${mensagemErro(erro)}` : responderLancados(q, { ...dados, cats, membros, uid, hoje: isoLocal() });
        setMsgs((m) => [...m, { id: seq++, de: 'app', texto: resposta }]);
        return;
      }
      const curto = periodoCurto(q.de, q.ate); // dia ou semana: o que foi gasto naqueles dias
      const [tr, ip, pe, ct, cc] = await Promise.all([
        supabase.from('transactions').select('id,user_id,responsavel_id,conta_id,tipo,valor,dia,categoria_id,descricao,transferencia_id,estornado_em').gte('dia', q.de).lte('dia', q.ate),
        supabase.from('installments').select('valor, competencia, card_purchases(categoria_id, estornado_em, user_id, responsavel_id, descricao)').gte('competencia', `${q.de.slice(0, 7)}-01`).lte('competencia', q.ate),
        supabase.from('pessoas').select('conta_id,nome'),
        buscarContas(q.de, q.ate),
        curto ? buscarCompras(q.de, q.ate) : { compras: [], error: null },
      ]);
      const e = tr.error ?? ip.error ?? pe.error ?? ct.error ?? cc.error;
      const brutos = (tr.data ?? []) as Lancamento[]; // "o que foi pago" é o dinheiro que saiu; gasto é a conta no mês em que vence
      const resposta = e ? `Não consegui buscar os dados: ${mensagemErro(e)}`
        : responderPergunta(q, { lancs: q.assunto === 'pagamentos' || curto ? brutos : comContas(brutos, ct.contas, ct.ligadas), parcelas: curto ? comprasComoGasto(cc.compras) : (ip.data ?? []) as unknown as ParcelaMes[], curto, cats, pessoasPix: new Map((pe.data ?? []).map((x) => [x.conta_id, x.nome])), membros, uid });
      setMsgs((m) => [...m, { id: seq++, de: 'app', texto: resposta }]);
      return;
    }
    if (it.tipo === 'contas') {
      // sem dia escrito: usa o dia em que a mesma conta costuma vencer
      for (const i of it.p.itens) {
        if (i.diaInformado || !i.categoriaId) continue;
        const { data } = await supabase.from('bills').select('vencimento').eq('categoria_id', i.categoriaId).order('vencimento', { ascending: false }).limit(1);
        const d = data?.[0]?.vencimento as string | undefined;
        if (d) { const fim = new Date(Number(i.vencimento.slice(0, 4)), Number(i.vencimento.slice(5, 7)), 0).getDate(); i.vencimento = `${i.vencimento.slice(0, 8)}${String(Math.min(Number(d.slice(8)), fim)).padStart(2, '0')}`; }
      }
    }
    if (it.tipo !== 'lancamento') {
      const aviso = it.tipo === 'contas' ? `Entendi ${it.p.itens.length === 1 ? '1 conta a pagar' : `${it.p.itens.length} contas a pagar separadas`}. Confira:`
        : it.tipo === 'checkin' ? 'Entendi este check-in. Confira e confirme:' : it.tipo === 'lembrete' ? (it.p.dia ? 'Entendi este lembrete. Confira:' : 'Para que dia é o lembrete?') : 'Entendi este estudo. Confira:';
      setMsgs((m) => [...m, { id: seq++, de: 'eu', texto: original }, { id: seq++, de: 'app', texto: aviso, outra: it }]);
      return;
    }
    const nomes = [...contas, ...cartoes].map((c) => c.nome);
    const div = dividirCompra(t, nomes);
    if (div) {
      const { p } = await montar(div.base);
      const receita = p.tipo === 'entrada', validas = new Set(cats.filter((c) => c.tipo === (receita ? 'receita' : 'despesa')).map((c) => c.id));
      const partes = div.partes.map((x) => {
        const alvo = normalizar(x.descricao).trim();
        return { ...x, categoriaId: !alvo ? null : categoriaAprendida(x.descricao, passado.filter((y) => normalizar(y.descricao).trim() === alvo), validas)
          ?? categoriaDoTexto(x.descricao, cats, receita ? 'receita' : 'despesa') ?? categoriaAprendida(x.descricao, passado, validas) };
      });
      setMsgs((m) => [...m, { id: seq++, de: 'eu', texto: original }, { id: seq++, de: 'app', texto: div.certo ? `Entendi: é ${receita ? 'uma entrada' : 'uma compra'} só, dividida em ${partes.length}. Confira:` : 'É uma compra só, mas as partes não somam o total. Ajuste os valores:',
        dividida: { base: p, total: div.total, partes, certo: div.certo } }]);
      return;
    }
    const frases = separarLancamentos(t, nomes);
    const novas: Msg[] = [];
    for (const f of frases) {
      const { p, aviso } = await montar(f);
      novas.push({ id: seq++, de: 'app', texto: frases.length > 1 ? '' : aviso, proposta: p });
    }
    setMsgs((m) => [...m, { id: seq++, de: 'eu', texto: original }, ...(frases.length > 1 ? [{ id: seq++, de: 'app' as const, texto: `São ${frases.length} lançamentos. Confirme um por um:` }] : []), ...novas]);
  }

  /** Uma frase vira uma proposta, completada com o que vocês já lançaram antes. */
  async function montar(t: string): Promise<{ p: Proposta; aviso: string }> {
    const p = interpretar(t, {
      hoje: isoLocal(),
      contas: contas.map((c) => ({ id: c.conta_id, nome: c.nome, tipo: c.tipo })),
      cartoes: cartoes.map((c) => ({ id: c.cartao_id, nome: c.nome })),
      pessoas: pessoas.map((x) => ({ id: x.conta_id, nome: x.nome })),
      categorias: cats,
    });
    let aviso = 'Entendi assim:';
    if (p.tipo !== 'transferencia') {
      // a mesma descrição já lançada manda; depois a palavra reconhecida; por fim, algo parecido
      const validas = new Set(cats.filter((c) => c.tipo === (p.tipo === 'entrada' ? 'receita' : 'despesa')).map((c) => c.id));
      const alvo = normalizar(p.descricao).trim();
      const cat = categoriaAprendida(p.descricao, passado.filter((x) => normalizar(x.descricao).trim() === alvo), validas) ?? p.categoriaId ?? categoriaAprendida(p.descricao, passado, validas);
      if (cat) { p.categoriaId = cat; p.duvidas = p.duvidas.filter((d) => d !== 'categoria'); }
    }
    if (p.tipo === 'saida' && !p.contaId && !p.duvidas.includes('forma')) {
      const sempre = contaDeSempre(passado, new Set(contas.map((c) => c.conta_id)));
      if (sempre) { p.contaId = sempre; p.duvidas = p.duvidas.filter((d) => d !== 'conta'); aviso = 'Coloquei na conta que vocês mais usam:'; }
    }
    // valor preso no fornecedor ou na categoria: vale quando a frase não diz o valor
    const cat = p.tipo !== 'transferencia' ? cats.find((c) => c.id === p.categoriaId) : undefined;
    const forn = cat ? fornecedorDoTexto(cats, cat.id, t) : null;
    // "água, embasa, 120" vira "Água – Embasa"; se a frase diz outra coisa, fica o que foi escrito
    if (cat && forn) {
      const sobra = normalizar(p.descricao).replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w && !normalizar(nomeFornecedor(cat, forn)).split(/[^a-z0-9]+/).includes(w) && !/^(de|da|do|a|o|e|conta|valor)$/.test(w));
      if (!sobra.length) p.descricao = nomeFornecedor(cat, forn);
    }
    const fixo = p.valorTotal === null && cat ? centavos(valorVigente(cat, forn) ?? 0) : 0;
    if (fixo) {
      p.valorTotal = fixo; p.duvidas = p.duvidas.filter((d) => d !== 'valor');
      aviso = `Usei o valor fixo de ${forn ? nomeFornecedor(cat!, forn) : cat!.nome} (${brl(fixo)}):`;
    }
    // "YouTube Music pago esse mês": sem valor, sugere o último valor lançado nessa categoria
    if (p.valorTotal === null && p.categoriaId) {
      const [tr, cp] = await Promise.all([
        supabase.from('transactions').select('valor,dia').eq('categoria_id', p.categoriaId).is('estornado_em', null).order('dia', { ascending: false }).limit(1),
        supabase.from('card_purchases').select('valor_total,parcelas,dia_compra').eq('categoria_id', p.categoriaId).is('estornado_em', null).order('dia_compra', { ascending: false }).limit(1),
      ]);
      const t1 = tr.data?.[0], c1 = cp.data?.[0];
      const ultimo = t1 && (!c1 || t1.dia >= c1.dia_compra) ? Math.abs(centavos(t1.valor)) : c1 ? Math.round(centavos(c1.valor_total) / c1.parcelas) : null;
      if (ultimo) {
        p.valorTotal = ultimo; p.duvidas = p.duvidas.filter((d) => d !== 'valor');
        aviso = `Usei o último valor dessa categoria (${brl(ultimo)}). Ajuste se mudou:`;
      }
    }
    return { p, aviso };
  }

  async function desfazer(id: number, d: Desfazer) {
    let alvo = d.id;
    if (d.tipo === 'transferencia') {
      const r = await supabase.from('transactions').select('id').eq('transferencia_id', d.id).limit(1).maybeSingle();
      if (r.error || !r.data) return void setMsgs((m) => [...m, { id: seq++, de: 'app', texto: 'Não consegui desfazer. Use o Extrato, em Finanças.' }]);
      alvo = r.data.id;
    }
    const { error } = d.tipo === 'divisao' ? await supabase.rpc('estornar_divisao', { p_divisao: alvo }) : d.tipo === 'compra' ? await supabase.rpc('estornar_compra', { p_compra: alvo }) : await supabase.rpc('estornar', { p_transacao: alvo });
    setMsgs((m) => [...m.map((x) => (x.id === id && !error ? { ...x, desfazer: undefined } : x)), { id: seq++, de: 'app', texto: error ? `Não consegui desfazer: ${mensagemErro(error)}` : 'Desfeito. É como se não tivesse sido lançado.' }]);
    if (!error) { void carregar(); avisarMudanca(); }
  }

  // a resposta entra no lugar do cartão, para não se perder quando há vários na tela
  const responder = (id: number, texto: string, desfazer?: Desfazer) =>
    setMsgs((m) => m.map((x) => (x.id === id ? { ...x, fechada: true, texto, desfazer } : x)));

  const outro = membros.find((m) => m.id !== uid)?.nome.split(' ')[0];
  const comPeriodo = anterior && !['saldo', 'cartoes', 'vencer', 'comparar', 'peso', 'lancados'].includes(anterior.assunto);
  const dicas = anterior
    ? [...(comPeriodo ? ['e mês passado?'] : anterior.assunto === 'lancados' ? ['e ontem?'] : []), ...(outro && !['saldo', 'cartoes', 'vencer'].includes(anterior.assunto) && anterior.pessoa !== membros.find((m) => m.id !== uid)?.id ? [`e ${outro}?`] : []), 'o que vence essa semana?', 'quanto temos na conta?']
    : ['o que lancei hoje?', 'quanto gastamos esse mês?', 'o que vence essa semana?', 'quantos dias faltam para o natal?', 'o que você sabe fazer?'];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Assistente">
      <button className="absolute inset-0 veu bg-[#050811]/60" aria-label="Fechar" onClick={fechar} />
      <div className="relative w-full sm:max-w-md folha h-dvh flex flex-col bg-fundo border-l border-white/10">
        <header className="flex items-center gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] border-b border-white/8">
          <span className="grid place-items-center size-9 rounded-2xl bg-destaque text-sobre"><IconeIA size={19} suave="#ffffff" /></span>
          <div className="flex-1"><p className="font-titulo font-bold text-lg leading-tight">Assistente</p><p className="text-xs text-suave">Nada é salvo sem você confirmar.</p></div>
          <button className="text-suave hover:text-tinta p-1" onClick={fechar} aria-label="Fechar"><X size={20} /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {msgs.map((m) => (
            <div key={m.id} className={m.de === 'eu' ? 'flex justify-end' : ''}>
              <div className={m.de === 'eu' ? 'max-w-[85%] rounded-2xl rounded-br-md bg-destaque px-3.5 py-2 text-sobre' : 'max-w-full space-y-2'}>
                {m.texto && <p className={m.de === 'app' ? 'text-[15px] whitespace-pre-line leading-relaxed' : ''}>{m.texto}</p>}
                {m.opcoes !== undefined && !m.fechada && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="rounded-full bg-cartao border border-white/10 px-3.5 py-1.5 text-sm hover:bg-vazio"
                      onClick={() => { const f = m.opcoes!; responder(m.id, m.texto); setPensando(true); void tratar(f, true).finally(() => setPensando(false)); }}>Era um lançamento</button>
                    <button type="button" className="rounded-full bg-cartao border border-white/10 px-3.5 py-1.5 text-sm hover:bg-vazio"
                      onClick={() => { responder(m.id, m.texto); void enviar(undefined, 'o que você sabe fazer?'); }}>O que você sabe fazer?</button>
                    <button type="button" className="rounded-full bg-cartao border border-white/10 px-3.5 py-1.5 text-sm hover:bg-vazio"
                      onClick={() => { responder(m.id, m.texto); setMsgs((x) => [...x, { id: seq++, de: 'app', texto: 'Tô por aqui. Quando precisar, é só falar.' }]); }}>Só conversando</button>
                  </div>
                )}
                {m.desfazer && <button type="button" className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/6 px-3 py-1.5 text-sm text-suave hover:text-tinta" onClick={() => void desfazer(m.id, m.desfazer!)}><Undo2 size={14} /> Desfazer</button>}
                {m.outra && !m.fechada && (() => {
                  const pronto = (t: string) => { responder(m.id, t); void carregar(); avisarMudanca(); };
                  const cancelar = () => responder(m.id, 'Tudo bem, não salvei nada.');
                  if (m.outra.tipo === 'contas') return <CartaoContas inicial={m.outra.p} cats={cats} onPronto={pronto} onCancelar={cancelar} />;
                  if (m.outra.tipo === 'checkin') return <CartaoCheckin inicial={m.outra.p} uid={uid} treinos={ficha?.treinos.length ? ficha.treinos : TREINOS} ficha={ficha?.nome ?? null}
                    metaAgua={membros.find((x) => x.id === uid)?.meta_agua_ml ?? 2000} onPronto={pronto} onCancelar={cancelar} />;
                  if (m.outra.tipo === 'lembrete') return <CartaoLembrete inicial={m.outra.p} onPronto={pronto} onCancelar={cancelar} />;
                  return <CartaoEstudo inicial={m.outra.p} materias={materias} onPronto={pronto} onCancelar={cancelar} />;
                })()}
                {m.dividida && !m.fechada && (
                  <CartaoDividido inicial={m.dividida} contas={contas} cartoes={cartoes} cats={cats} membros={membros} uid={uid}
                    onPronto={(t, d) => { responder(m.id, t, d ? { tipo: 'divisao', id: d } : undefined); void carregar(); avisarMudanca(); }}
                    onCancelar={() => responder(m.id, 'Tudo bem, não salvei nada.')} />
                )}
                {m.proposta && !m.fechada && (
                  <CartaoProposta inicial={m.proposta} contas={contas} pessoas={pessoas} cartoes={cartoes} cats={cats} membros={membros} uid={uid}
                    onPronto={(t, d) => { responder(m.id, t, d); void carregar(); avisarMudanca(); }}
                    onCancelar={() => responder(m.id, 'Tudo bem, não salvei nada.')} />
                )}
              </div>
            </div>
          ))}
          {msgs.length === 1 && (
            <div className="space-y-2 pt-2">
              <p className="rotulo">Por exemplo</p>
              {EXEMPLOS.map((x) => (
                <button key={x} onClick={() => void enviar(undefined, x)} className="block w-full text-left text-sm rounded-2xl bg-cartao px-4 py-3 transition-colors hover:bg-vazio">{x}</button>
              ))}
            </div>
          )}
          {pensando && <p className="text-sm text-suave animate-pulse" role="status">Só um instante…</p>}
          <div ref={fim} />
        </div>

        {msgs.length > 1 && (
          <div className="barra-oculta flex gap-2 overflow-x-auto px-3 pt-2.5">
            {dicas.map((x) => <button key={x} type="button" className="shrink-0 rounded-full bg-cartao border border-white/10 px-3.5 py-1.5 text-sm transition-colors hover:bg-vazio" onClick={() => void enviar(undefined, x)}>{x}</button>)}
          </div>
        )}
        <form onSubmit={(e) => void enviar(e)} className="p-3 flex gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <input className="campo flex-1" autoFocus placeholder="Ex.: gastei 25 no ifood no digio" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} aria-label="Mensagem" />
          <button className="btn-primario px-4" disabled={!texto.trim() || pensando} aria-label="Enviar"><SendHorizontal size={18} /></button>
        </form>
      </div>
    </div>
  );
}

/** Busca só o que cada pergunta de rotina precisa. */
async function buscarRotina(q: Pergunta): Promise<{ dados: Partial<DadosRotina>; erro: unknown }> {
  const hoje = isoLocal();
  switch (q.assunto) {
    case 'treinos': case 'cardio': case 'calorias': {
      const [c, w] = await Promise.all([
        supabase.from('daily_checkins').select('user_id,dia,treino,treino_tipo,treino_kcal,cardio,cardios,dieta_kcal').gte('dia', q.de).lte('dia', q.ate),
        supabase.from('workout_sessions').select('user_id,dia').eq('concluido', true).gte('dia', q.de).lte('dia', q.ate),
      ]);
      const cs = (c.data ?? []) as NonNullable<DadosRotina['checkins']>;
      // treino concluído na Saúde sem check-in no mesmo dia também conta
      const extras = (w.data ?? []).filter((x, i, l) => !cs.some((y) => y.user_id === x.user_id && y.dia === x.dia && y.treino) && l.findIndex((y) => y.user_id === x.user_id && y.dia === x.dia) === i)
        .map((x) => ({ user_id: x.user_id, dia: x.dia, treino: true, treino_tipo: null, treino_kcal: null, cardio: null, cardios: [], dieta_kcal: null }));
      return { dados: { checkins: [...cs, ...(q.assunto === 'treinos' ? extras : [])] }, erro: c.error ?? w.error };
    }
    case 'estudos': { const r = await supabase.from('study_sessions').select('user_id,dia,minutos').gte('dia', q.de).lte('dia', q.ate).not('minutos', 'is', null); return { dados: { estudos: r.data ?? [] }, erro: r.error }; }
    case 'agua': {
      const [r, m] = await Promise.all([supabase.from('water_logs').select('user_id,dia,ml').gte('dia', q.de).lte('dia', q.ate), supabase.from('metas_agua').select('user_id,desde,ml')]);
      return { dados: { agua: r.data ?? [], metasAgua: m.data ?? [] }, erro: r.error };
    }
    case 'peso': { const r = await supabase.from('body_metrics').select('user_id,dia,peso_kg').lte('dia', q.ate).order('dia'); return { dados: { pesos: r.data ?? [] }, erro: r.error }; }
    case 'saldo': { const r = await supabase.from('saldos').select('*').order('nome'); return { dados: { saldos: r.data ?? [] }, erro: r.error }; }
    case 'cartoes': { const r = await supabase.from('limites').select('nome,utilizado').order('nome'); return { dados: { cartoes: r.data ?? [] }, erro: r.error }; }
    case 'vencer': { const r = await supabase.from('bills').select('id,user_id,descricao,valor,vencimento,status,categoria_id,variavel').eq('status', 'pendente').lte('vencimento', q.ate).order('vencimento'); return { dados: { contas: r.data ?? [] }, erro: r.error }; }
    default: {
      // este mês até hoje contra o mês passado até o mesmo dia
      const mes = `${hoje.slice(0, 7)}-01`, antes = `${somarDias(mes, -1).slice(0, 7)}-01`;
      const [t, p, pe] = await Promise.all([
        supabase.from('transactions').select('id,user_id,responsavel_id,conta_id,tipo,valor,dia,categoria_id,descricao,transferencia_id,estornado_em').gte('dia', antes).lte('dia', hoje),
        supabase.from('installments').select('valor, competencia, card_purchases(categoria_id, estornado_em, user_id, responsavel_id, descricao)').gte('competencia', antes).lte('competencia', mes),
        supabase.from('pessoas').select('conta_id'),
      ]);
      const l = (t.data ?? []) as Lancamento[], ps = (p.data ?? []) as unknown as (ParcelaMes & { competencia: string })[];
      return {
        dados: {
          lancs: l.filter((x) => x.dia >= mes), lancsAntes: l.filter((x) => x.dia < mes && x.dia.slice(8) <= hoje.slice(8)),
          parcelas: ps.filter((x) => x.competencia === mes), parcelasAntes: ps.filter((x) => x.competencia === antes), idsPessoas: new Set((pe.data ?? []).map((x) => x.conta_id)),
        },
        erro: t.error ?? p.error ?? pe.error,
      };
    }
  }
}

const TIPOS: [TipoProposta, string, typeof ArrowUpRight][] = [['saida', 'Gasto', ArrowUpRight], ['entrada', 'Entrada', ArrowDownLeft], ['cartao', 'Crédito', CreditCard], ['transferencia', 'Pix/Transf.', ArrowLeftRight]];

function CartaoProposta({ inicial, contas, pessoas, cartoes, cats, membros, uid, onPronto, onCancelar }: {
  inicial: Proposta; contas: Saldo[]; pessoas: Pessoa[]; cartoes: Limite[]; cats: Categoria[]; membros: { id: string; nome: string }[]; uid: string;
  onPronto: (texto: string, desfazer?: Desfazer) => void; onCancelar: () => void;
}) {
  const [tipo, setTipo] = useState<TipoProposta>(inicial.tipo);
  const [parcelas, setParcelas] = useState(String(inicial.parcelas));
  // mostra o TOTAL (dividir e multiplicar de volta perdia centavos: 89,90 em 3x virava 89,91)
  const [valor, setValor] = useState(inicial.valorTotal === null ? '' : (inicial.valorTotal / 100).toFixed(2).replace('.', ','));
  const [porParcela, setPorParcela] = useState(false);
  const [conta, setConta] = useState(inicial.contaId ?? '');
  const [destino, setDestino] = useState(inicial.destinoId ?? (inicial.novaPessoa ? 'nova' : ''));
  const [novaPessoa, setNovaPessoa] = useState(inicial.novaPessoa ?? '');
  const [cartao, setCartao] = useState(inicial.cartaoId ?? '');
  const [cat, setCat] = useState(inicial.categoriaId ?? '');
  const [dia, setDia] = useState(inicial.dia);
  const [desc, setDesc] = useState(inicial.descricao);
  const [fech, setFech] = useState(''); const [venc, setVenc] = useState('');
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  const [quem, setQuem] = useState(uid);
  // tudo entendido: mostra só o resumo; os campos aparecem em "Ajustar"
  const [resumido, setResumido] = useState(inicial.duvidas.length === 0 && !inicial.novaPessoa);
  const [forma, setForma] = useState(inicial.duvidas.includes('forma'));

  const n = Math.max(1, Math.min(48, Number(parcelas) || 1));
  const digitado = lerValorDigitado(valor);
  const total = digitado === null ? null : tipo === 'cartao' && porParcela ? digitado * n : digitado;
  const k = cartoes.find((c) => c.cartao_id === cartao);
  const semDias = tipo === 'cartao' && k && (!k.dia_fechamento || !k.dia_vencimento);
  const rotuloConta = (s: Saldo) => s.nome;
  const nomeQuem = membros.length > 1 && (tipo === 'cartao' || tipo === 'entrada') ? ` · ${membros.find((m) => m.id === quem)?.nome ?? ''}` : '';
  const catTxt = cat ? ` em ${nomeCompleto(cats, cat)}` : '';

  async function confirmar() {
    setErro('');
    if (!total || total <= 0) return setErro('Informe o valor.');
    if (!dia) return setErro('Confira a data (ex.: 22/12/2026).');
    setSalvando(true);
    try {
      if (tipo === 'cartao') {
        if (!k) return setErro('Escolha o cartão.');
        let f = k.dia_fechamento, v = k.dia_vencimento;
        if (semDias) {
          f = Number(fech); v = Number(venc);
          if (!(f >= 1 && f <= 31 && v >= 1 && v <= 31)) return setErro('Informe o dia em que a fatura fecha e o dia em que vence.');
          const { error } = await supabase.from('credit_cards').update({ dia_fechamento: f, dia_vencimento: v }).eq('id', k.cartao_id);
          if (error) return setErro(mensagemErro(error));
        }
        const { error, id } = await criarComId(() => supabase.rpc('comprar_por', { p_pessoa: quem, p_cartao: k.cartao_id, p_descricao: desc, p_valor: paraDecimal(total), p_parcelas: n, p_dia: dia, p_categoria: cat || null }));
        if (error) return setErro(mensagemErro(error));
        const comp = competenciaCompra(dia, f!, v!);
        const ultima = n > 1 ? (() => { const [a, m] = comp.split('-').map(Number); const t = a * 12 + (m - 1) + n - 1; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`; })() : '';
        onPronto(n > 1
          ? `Pronto! ${desc}: ${n}x de ${brl(Math.round(total / n))} no crédito ${k.nome}, de ${mesAno(comp)} até ${mesAno(ultima)}. Total ${brl(total)}${catTxt}${nomeQuem}.`
          : `Pronto! ${brl(total)} de ${desc} na fatura do ${k.nome} que vence em ${mesAno(comp)}${catTxt}${nomeQuem}.`, id ? { tipo: 'compra', id } : undefined);
      } else if (tipo === 'transferencia') {
        if (!conta || !destino || conta === destino) return setErro('Escolha a conta de onde sai e para onde vai.');
        let para = destino, nomePara = contas.find((c) => c.conta_id === destino)?.nome ?? pessoas.find((x) => x.conta_id === destino)?.nome ?? '';
        if (destino === 'nova') {
          if (!novaPessoa.trim()) return setErro('Escreva o nome da pessoa.');
          const r = await supabase.from('accounts').insert({ nome: novaPessoa.trim(), tipo: 'pessoa' }).select('id').single();
          if (r.error) return setErro(mensagemErro(r.error));
          para = r.data.id; nomePara = novaPessoa.trim();
        }
        const praPessoa = destino === 'nova' || pessoas.some((x) => x.conta_id === destino);
        const { error, id } = await criarComId(() => supabase.rpc('transferir', { p_origem: conta, p_destino: para, p_valor: paraDecimal(total), p_dia: dia, p_descricao: desc || 'Pix' }));
        if (error) return setErro(mensagemErro(error));
        onPronto(praPessoa
          ? `Pronto! Pix de ${brl(total)} para ${nomePara}, saiu de ${contas.find((c) => c.conta_id === conta)?.nome}. Conta como gasto do mês.`
          : `Pronto! ${brl(total)} saiu de ${contas.find((c) => c.conta_id === conta)?.nome} e entrou em ${nomePara}. Não conta como gasto.`, id ? { tipo: 'transferencia', id } : undefined);
      } else {
        if (!conta) return setErro('Escolha a conta.');
        if (!desc.trim()) return setErro('Escreva uma descrição.');
        const { error, id } = await criarComId(() => supabase.rpc('lancar_por', { p_pessoa: tipo === 'entrada' ? quem : uid, p_conta: conta, p_tipo: tipo, p_valor: paraDecimal(total), p_dia: dia, p_descricao: desc, p_categoria: cat || null }));
        if (error) return setErro(mensagemErro(error));
        onPronto(`Pronto! ${tipo === 'entrada' ? 'Entrada' : 'Saída'} de ${brl(total)} (${desc}) ${tipo === 'entrada' ? 'em' : 'de'} ${contas.find((c) => c.conta_id === conta)?.nome}${catTxt}${nomeQuem}.`, id ? { tipo: 'lancamento', id } : undefined);
      }
    } finally { setSalvando(false); }
  }

  const realce = (campo: Proposta['duvidas'][number], vazio: boolean) => inicial.duvidas.includes(campo) && vazio ? 'ring-2 ring-amber-300/60' : '';

  if (resumido && !semDias && total) {
    const onde = tipo === 'cartao' ? `crédito ${k?.nome ?? ''}` : contas.find((c) => c.conta_id === conta)?.nome ?? '';
    const vai = tipo === 'transferencia' ? contas.find((c) => c.conta_id === destino)?.nome ?? pessoas.find((x) => x.conta_id === destino)?.nome : null;
    const [, , Icone] = TIPOS.find(([t]) => t === tipo)!;
    const hoje = isoLocal(), quando = dia === hoje ? 'hoje' : dia === somarDias(hoje, -1) ? 'ontem' : `${dia.slice(8)}/${dia.slice(5, 7)}`;
    return (
      <div className="card p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-full bg-destaque-suave text-destaque-forte shrink-0"><Icone size={19} /></span>
          <div className="flex-1 min-w-0">
            <p className="flex justify-between gap-3"><b className="truncate">{desc}</b><b className={`tabular-nums shrink-0 ${tipo === 'entrada' ? 'text-emerald-400' : ''}`}>{brl(total)}</b></p>
            <p className="text-sm text-suave">{[tipo === 'cartao' && n > 1 ? `${n}x de ${brl(Math.round(total / n))}` : '', vai ? `${onde} → ${vai}` : onde, cat ? nomeCompleto(cats, cat) : '', quando].filter(Boolean).join(' · ')}{nomeQuem}</p>
          </div>
        </div>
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
            <button type="button" className="btn-claro" onClick={() => { setTipo('saida'); setForma(false); }}><ArrowUpRight size={15} /> Débito</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/40 p-1">
        {TIPOS.map(([t, r, Icone]) => (
          <button key={t} type="button" onClick={() => { setForma(false); if ((t === 'entrada') !== (tipo === 'entrada')) setCat(''); setTipo(t); }}
            className={`flex flex-col items-center py-1.5 rounded-lg text-[11px] ${tipo === t ? 'bg-destaque text-sobre' : 'text-suave'}`}><Icone size={14} />{r}</button>
        ))}
      </div>
      <div className={`grid gap-2 ${tipo === 'cartao' ? 'grid-cols-[1fr_5rem]' : ''}`}>
        <label className="block"><span className="rotulo">{tipo === 'cartao' && porParcela && n > 1 ? 'Valor de cada parcela' : 'Valor'}</span>
          <input className={`campo text-lg font-bold tabular-nums ${realce('valor', !valor)}`} inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
        {tipo === 'cartao' && <label className="block"><span className="rotulo">Parcelas</span>
          <input className="campo" type="number" min={1} max={48} value={parcelas} onChange={(e) => setParcelas(e.target.value)} /></label>}
      </div>
      {tipo === 'cartao' && n > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-suave">
          <span>{total ? `${n}x de ${brl(Math.round(total / n))} = ${brl(total)}` : ''}</span>
          <button type="button" className="underline" onClick={() => {
            if (digitado) setValor(((porParcela ? digitado * n : digitado / n) / 100).toFixed(2).replace('.', ','));
            setPorParcela(!porParcela);
          }}>{porParcela ? 'digitar o total' : 'digitar por parcela'}</button>
        </div>
      )}
      {tipo === 'cartao' && (
        <select className={`campo ${realce('cartao', !cartao)}`} value={cartao} onChange={(e) => setCartao(e.target.value)} aria-label="Cartão">
          <option value="">Qual cartão?</option>
          {cartoes.map((c) => <option key={c.cartao_id} value={c.cartao_id}>{c.nome}</option>)}
        </select>
      )}
      {semDias && (
        <div className="grid grid-cols-2 gap-2">
          <input className="campo" type="number" min={1} max={31} placeholder="Fatura fecha dia" value={fech} onChange={(e) => setFech(e.target.value)} />
          <input className="campo" type="number" min={1} max={31} placeholder="Vence dia" value={venc} onChange={(e) => setVenc(e.target.value)} />
        </div>
      )}
      {tipo !== 'cartao' && (
        <div className={`grid gap-2 ${tipo === 'transferencia' ? 'grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]' : ''}`}>
          <label className="block"><span className="rotulo">{tipo === 'entrada' ? 'Entra em' : 'Sai de'}</span>
          <select className={`campo ${realce('conta', !conta)}`} value={conta} onChange={(e) => setConta(e.target.value)}>
            <option value="">Qual conta?</option>
            {contas.map((s) => <option key={s.conta_id} value={s.conta_id}>{rotuloConta(s)}</option>)}
          </select></label>
          {tipo === 'transferencia' && (
            <label className="block"><span className="rotulo">Vai para</span>
            <select className={`campo ${realce('destino', !destino)}`} value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Para onde?</option>
              <optgroup label="Nossas contas">{contas.filter((s) => s.conta_id !== conta).map((s) => <option key={s.conta_id} value={s.conta_id}>{rotuloConta(s)}</option>)}</optgroup>
              <optgroup label="Pessoas (só recebem)">
                {pessoas.map((x) => <option key={x.conta_id} value={x.conta_id}>{x.nome}</option>)}
                <option value="nova">+ Outra pessoa…</option>
              </optgroup>
            </select>
            {destino === 'nova' && <input className="campo mt-2" placeholder="Nome (ex.: Mãe)" value={novaPessoa} onChange={(e) => setNovaPessoa(e.target.value)} maxLength={40} aria-label="Nome da pessoa" />}
            </label>
          )}
        </div>
      )}
      <input className="campo" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} placeholder="Descrição" aria-label="Descrição" />
      <div className="grid gap-2">
        {tipo !== 'transferencia' ? (
          <div><SeletorCategoria cats={cats} tipo={tipo === 'entrada' ? 'receita' : 'despesa'} valor={cat} mudar={(v) => { setValor(trocarValor(cats, cat, v, valor, desc)); setCat(v); }} className={`campo ${realce('categoria', !cat)}`} />
            <EscolheFornecedor cats={cats} cat={cat} desc={desc} usar={(d, v) => { setDesc(d); if (v) setValor(v); }} /></div>
        ) : null}
        <CampoData valor={dia} mudar={(v) => setDia(v)} rotulo="Data" />
      </div>
      {(tipo === 'cartao' || tipo === 'entrada') && <Responsavel membros={membros} valor={quem} mudar={setQuem}
        pergunta={tipo === 'entrada' ? 'Quem recebeu?' : 'Quem usou o cartão?'} />}
      {destino === 'nova' && <p className="text-xs text-suave">"{novaPessoa || 'Essa pessoa'}" será cadastrada em Pessoas.</p>}
      {inicial.duvidas.includes('categoria') && !cat && tipo !== 'transferencia' && <p className="text-xs text-amber-300">Não reconheci a categoria: escolha uma na lista acima.</p>}
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-primario flex-1" disabled={salvando || forma} onClick={() => void confirmar()}>{salvando ? 'Salvando…' : 'Confirmar'}</button>
        <button type="button" className="btn-claro" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
