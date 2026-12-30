// Contas a pagar: contas e faturas dos cartões na mesma lista. Criar, editar, apagar, pagar uma ou várias de uma vez.
import { useEffect, useState, type FormEvent } from 'react';
import { Bike, Cake, CalendarDays, ChevronDown, CircleAlert, CreditCard, FileDown, HeartPulse, House, Landmark, ListChecks, PartyPopper, Pencil, Plus, Share2, ShoppingBag, Tag, Trash2, TrendingUp, Tv, Undo2, type LucideIcon } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { categoriaDoTexto } from '../lib/assistente';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { situacao, type ParcelaMes, type Saldo } from '../lib/financas';
import { agrupar, comprasDaFatura, resumoPagar, type GrupoPagar } from '../lib/gruposPagar';
import { diaSugerido, primeiraEUltima, PRIMEIRO_MES } from '../lib/datas';
import { doPeriodo, faturasAntigas, type ItemPagar } from '../lib/apagar';
import { trocarDescricao, trocarValor, type Categoria } from '../lib/categorias';
import type { Enviar } from '../pages/Financeiro';
import { CampoData } from './CampoData';
import { EscolheFornecedor, SeletorCategoria, confirmarValorVariavel } from './Escolhas';
import { Abas, Marcar, dataCurta } from './ui';
import { linhasContas, textoContas } from '../lib/exportarContas';
import { mesAno } from '../lib/eventos';
import { perguntarJuros, textoJuros } from '../lib/juros';

const ICONES: [RegExp, LucideIcon][] = [[/moradia|casa/i, House], [/assinatura/i, Tv], [/ve[ií]culo|moto|carro/i, Bike], [/sa[uú]de|corpo/i, HeartPulse], [/compra/i, ShoppingBag],
  [/confeitaria/i, Cake], [/lazer/i, PartyPopper], [/investimento/i, TrendingUp], [/d[ií]vida|empr[eé]stimo/i, Landmark]];
const iconeDo = (g: GrupoPagar): LucideIcon => (g.tipo === 'atrasadas' ? CircleAlert : g.tipo === 'cartoes' ? CreditCard : g.tipo === 'data' ? CalendarDays : ICONES.find(([re]) => re.test(g.nome))?.[1] ?? Tag);

export function ContasPagar({ itens, parcelas, usaveis, cats, hoje, de, ate, noPeriodo, membros, nomeDe, enviar, verCartoes }: {
  itens: ItemPagar[]; parcelas: ParcelaMes[]; usaveis: Saldo[]; cats: Categoria[]; hoje: string; de: string; ate: string; noPeriodo: string;
  membros: { id: string; nome: string }[]; nomeDe: (id: string) => string; enviar: Enviar; verCartoes: () => void;
}) {
  const [novo, setNovo] = useState(false);
  const [desc, setDesc] = useState('');
  const [valor, setValor] = useState('');
  const [venc, setVenc] = useState(diaSugerido(hoje, de));
  const [cat, setCat] = useState('');
  const [catManual, setCatManual] = useState(false);
  const [vezes, setVezes] = useState(1);
  const [jaPagas, setJaPagas] = useState(''); // já pagou 4: a próxima é a 5
  const [variavel, setVariavel] = useState(false);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  // pagar várias: marca as contas e paga todas juntas; as de valor a confirmar pedem o valor na linha
  const [varias, setVarias] = useState<'pagar' | 'desfazer' | null>(null);
  const [ultimo, setUltimo] = useState<{ texto: string; p_contas: { id: string }[]; p_faturas: { cartao: string; competencia: string }[] } | null>(null);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [valores, setValores] = useState<Record<string, string>>({});
  const [pagando, setPagando] = useState(false);
  // por padrão o pagamento SAI de uma conta (assim o saldo acompanha); "por fora" é a exceção
  const [descontar, setDescontar] = useState(usaveis[0]?.conta_id ?? '');
  const visiveis = doPeriodo(itens, de, ate, hoje);
  const pendentes = visiveis.filter((c) => c.status === 'pendente');
  const aConfirmar = pendentes.filter((c) => c.variavel).length;
  const pagas = visiveis.filter((c) => c.status === 'paga');
  const resumo = resumoPagar(visiveis, de);
  const [modo, setModo] = useState<'categoria' | 'data'>('categoria');
  const [fechados, setFechados] = useState<ReadonlySet<string>>(new Set());
  const [aberta, setAberta] = useState<string | null>(null); // linha tocada: mostra o que dá para fazer com ela
  const [verPagas, setVerPagas] = useState(false);
  const candidatas = varias === 'desfazer' ? pagas : pendentes;
  const escolhidas = candidatas.filter((c) => marcadas.has(c.chave));
  const lido = (c: ItemPagar) => (c.variavel ? lerValorDigitado(valores[c.chave] ?? '') ?? 0 : c.valor);
  const total = escolhidas.reduce((t, c) => t + lido(c), 0);
  const semValor = escolhidas.filter((c) => lido(c) <= 0).length;
  const nomeConta = usaveis.find((x) => x.conta_id === descontar)?.nome;

  const [aviso, setAviso] = useState('');
  const titulo = de.slice(0, 7) === ate.slice(0, 7) && de.endsWith('-01') ? mesAno(de) : `${dataCurta(de)} a ${dataCurta(ate)}`;
  // compartilhar pelo celular (WhatsApp e outros); sem isso, copia o texto. Nunca por link.
  async function compartilhar() {
    const t = textoContas(visiveis, de, hoje, titulo);
    try {
      if (navigator.share) { await navigator.share({ text: t }); return; }
      await navigator.clipboard.writeText(t); setAviso('Copiado! Cole na conversa do WhatsApp.');
    } catch (e) { if ((e as Error).name !== 'AbortError') setAviso('Não deu para compartilhar.'); }
    setTimeout(() => setAviso(''), 4000);
  }
  function imprimir() {
    document.body.classList.add('imprimir-lista');
    const fim = () => { document.body.classList.remove('imprimir-lista'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    window.print();
  }

  const mudarCat = (v: string, texto = desc) => { setValor(trocarValor(cats, cat, v, valor, texto)); setCat(v); };

  const pagasAntes = variavel ? 0 : Number(jaPagas) || 0;
  async function criar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const c = variavel && !valor.trim() ? 100 : lerValorDigitado(valor);
    if (!c || c <= 0) return setErro('Valor inválido.');
    if (venc < `${PRIMEIRO_MES}-01`) return setErro('Essa data é de 2026. As contas começam em janeiro de 2027.');
    if (!Number.isInteger(vezes) || vezes < 1 || vezes > 60) return setErro('Quantidade de meses entre 1 e 60.');
    if (pagasAntes > 59) return setErro('Confira quantas parcelas já foram pagas.');
    const ok = await enviar(() => supabase.rpc('criar_contas_mensais', { p_descricao: desc, p_valor: paraDecimal(c), p_vencimento: venc, p_vezes: vezes, p_categoria: cat || null, p_variavel: variavel, p_primeira: 1 + pagasAntes }),
      vezes === 1 ? 'Conta criada.' : `${vezes} contas criadas: ${primeiraEUltima(venc, vezes)}.`);
    if (ok) { setNovo(false); setDesc(''); setValor(''); setCat(''); setCatManual(false); setJaPagas(''); setVezes(1); }
  }

  function abrirVarias(m: 'pagar' | 'desfazer') { setEditando(null); setAberta(null); setUltimo(null); setMarcadas(new Set()); setVarias(m); }
  function sairDeVarias() { setVarias(null); setMarcadas(new Set()); setValores({}); }
  function marcar(chave: string) { const n = new Set(marcadas); if (!n.delete(chave)) n.add(chave); setMarcadas(n); }

  const alvos = (l: ItemPagar[]) => ({ p_contas: l.filter((c) => c.conta).map((c) => ({ id: c.chave })), p_faturas: l.filter((c) => c.fatura).map((c) => ({ cartao: c.fatura!.cartao_id, competencia: c.fatura!.competencia })) });
  const quantas = (l: ItemPagar[]) => (l.length === 1 ? '1 conta' : `${l.length} contas`);

  async function desfazerVarias(a: ReturnType<typeof alvos>, texto: string) {
    setPagando(true);
    const ok = await enviar(() => supabase.rpc('desfazer_varias', a), texto);
    setPagando(false);
    if (ok) { setUltimo(null); sairDeVarias(); }
  }

  async function pagarVarias() {
    setPagando(true);
    const ok = await enviar(() => supabase.rpc('pagar_varias', {
      p_contas: escolhidas.filter((c) => c.conta).map((c) => (c.variavel ? { id: c.chave, valor: paraDecimal(lido(c)) } : { id: c.chave })),
      p_faturas: escolhidas.filter((c) => c.fatura).map((c) => ({ cartao: c.fatura!.cartao_id, competencia: c.fatura!.competencia })),
      p_conta: descontar || null, p_dia: hoje,
    }), `${escolhidas.length === 1 ? '1 conta paga' : `${escolhidas.length} contas pagas`}: ${brl(total)}${nomeConta ? ` saiu de ${nomeConta}` : ' (por fora, nenhum saldo mudou)'}.`);
    setPagando(false);
    if (ok) { setUltimo({ texto: `${quantas(escolhidas)}: ${brl(total)}`, ...alvos(escolhidas) }); sairDeVarias(); }
  }

  const antigas = faturasAntigas(itens);
  async function quitarAntigas() {
    const soma = brl(antigas.reduce((t, c) => t + c.valor, 0));
    if (!confirm(`Marcar ${antigas.length === 1 ? '1 fatura' : `${antigas.length} faturas`} de 2026 (${soma}) como já pagas? O saldo das contas não muda.`)) return;
    setPagando(true);
    const ok = await enviar(() => supabase.rpc('pagar_varias', { p_contas: [], p_faturas: antigas.map((c) => ({ cartao: c.fatura!.cartao_id, competencia: c.fatura!.competencia })), p_conta: null, p_dia: hoje }),
      'Faturas de 2026 marcadas como pagas. O saldo não mudou.');
    setPagando(false);
    if (ok) setUltimo({ texto: `Faturas de 2026: ${soma}`, ...alvos(antigas) });
  }

  async function alternar(i: ItemPagar) {
    if (i.fatura) {
      const p = { p_cartao: i.fatura.cartao_id, p_competencia: i.fatura.competencia };
      if (i.status === 'pendente') {
        const j = descontar ? perguntarJuros(i.valor, i.vencimento, hoje) : 0;
        if (j === null) return;
        return enviar(() => j ? supabase.rpc('pagar_fatura_juros', { ...p, p_conta: descontar, p_pago: (i.valor + j) / 100, p_dia: hoje })
          : supabase.rpc('pagar_fatura', { ...p, p_conta: descontar || null, p_dia: hoje }),
        nomeConta ? `Fatura paga: ${brl(i.valor + j)} saiu de ${nomeConta}${j ? ` (${brl(i.valor)} da fatura${textoJuros(j)})` : ''}. O cartão já mostra como paga.` : 'Fatura marcada como paga por fora (nenhum saldo mudou).');
      }
      if (confirm('Desfazer o pagamento desta fatura? O dinheiro volta para a conta.')) void enviar(() => supabase.rpc('desfazer_fatura', p), 'Pagamento desfeito: a fatura voltou a ficar aberta.');
      return;
    }
    const c = i.conta!;
    if (c.status === 'pendente') {
      const r = await confirmarValorVariavel(c); // água/luz: pergunta o valor do mês
      if (!r) return;
      return enviar(async () => r.error ? r : await supabase.rpc('pagar_conta', { p_bill: c.id, p_conta: descontar || null, p_dia: hoje }),
        nomeConta ? `Paga: saiu de ${nomeConta}.` : 'Marcada como paga por fora (nenhum saldo mudou).');
    }
    const aviso = c.pago_sem_conta ? 'Desmarcar como paga?' : 'Desfazer o pagamento? A saída da conta será desfeita.';
    if (confirm(aviso)) void enviar(() => supabase.rpc('desfazer_pagamento', { p_bill: c.id }), 'Voltou para pendente.');
  }

  function linha(c: ItemPagar) {
    const s = situacao(c, hoje), paga = c.status === 'paga', escolhida = marcadas.has(c.chave), ver = aberta === c.chave && !varias;
    const nome = <span className="flex-1 min-w-0">
      <span className={`block break-words leading-snug ${paga ? 'text-suave' : ''}`}>{c.descricao}{c.parcela && <span className="text-suave"> · {c.parcela}</span>}</span>
      <span className={`block text-xs mt-0.5 ${s === 'atrasada' ? 'text-red-400' : s === 'vence-logo' ? 'text-amber-300' : 'text-suave'}`}>
        {paga ? 'paga · venc.' : s === 'atrasada' ? 'venceu' : 'vence'} {dataCurta(c.vencimento)}{membros.length > 1 && ` · ${paga && c.conta ? 'quem pagou: ' : ''}${nomeDe(c.dono)}`}{c.conta?.pago_sem_conta && ' · por fora'}</span></span>;
    const preco = c.variavel ? <span className="text-xs text-amber-300 text-right">a confirmar</span> : <span className="tabular-nums font-semibold whitespace-nowrap">{brl(c.valor)}</span>;
    return (
      <li key={c.chave} className="py-1">
        <div className="flex items-center gap-3">
          {varias
            ? <Marcar escolha feito={escolhida} onClick={() => marcar(c.chave)} rotulo={`Marcar ${c.descricao}`} />
            : <Marcar feito={paga} onClick={() => void alternar(c)} rotulo={`${paga ? 'Desmarcar' : 'Pagar'} ${c.descricao}`} />}
          {varias
            ? <div className="flex-1 min-w-0 flex items-center gap-3 py-2">{nome}{c.variavel && escolhida
              ? <input className="campo w-24 py-1 text-right tabular-nums" inputMode="decimal" placeholder="valor" aria-label={`Valor de ${c.descricao}`} value={valores[c.chave] ?? ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} />
              : preco}</div>
            : <button type="button" className="flex-1 min-w-0 flex items-center gap-3 py-2 text-left" aria-expanded={ver} onClick={() => { setAberta(ver ? null : c.chave); setEditando(null); }}>
              {nome}{preco}<ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-suave transition-transform ${ver ? 'rotate-180' : ''}`} /></button>}
        </div>
        {ver && editando !== c.chave && <div className="pl-10 pb-2">{c.fatura ? <DentroDaFatura c={c} parcelas={parcelas} cats={cats} verCartoes={verCartoes} />
          : paga ? membros.length > 1
            ? membros.filter((m) => m.id !== c.dono).map((m) => (
              <button key={m.id} type="button" className="btn-claro" onClick={() => void enviar(() => supabase.rpc('trocar_pagador', { p_bill: c.chave, p_pessoa: m.id }), `Corrigido: quem pagou foi ${m.nome.split(' ')[0]}.`)}>Foi {m.nome.split(' ')[0]} quem pagou</button>))
            : <p className="text-sm text-suave">Para voltar a pendente, toque no círculo.</p>
          : <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-claro" aria-label={`Editar ${c.descricao}`} onClick={() => setEditando(c.chave)}><Pencil size={15} /> Editar</button>
            <button type="button" className="btn-claro" aria-label={`Apagar ${c.descricao}`}
              onClick={() => confirm(`Apagar "${c.descricao}" de ${dataCurta(c.vencimento)}?`) && void enviar(() => supabase.rpc('apagar_conta', { p_bill: c.chave }), 'Conta apagada.')}><Trash2 size={15} /> Apagar</button>
          </div>}</div>}
        {editando === c.chave && c.conta && <EditarConta c={c} cats={cats} enviar={enviar} fechar={() => setEditando(null)} />}
      </li>
    );
  }

  function grupo(g: GrupoPagar) {
    const Icone = iconeDo(g), ver = !fechados.has(g.chave), tarde = g.tipo === 'atrasadas';
    return (
      <section key={g.chave} className="card py-3">
        <h3><button type="button" className="w-full flex items-center gap-3 text-left" aria-expanded={ver}
          onClick={() => { const n = new Set(fechados); if (!n.delete(g.chave)) n.add(g.chave); setFechados(n); }}>
          <span className={`grid place-items-center size-9 shrink-0 rounded-xl ${tarde ? 'bg-red-400/15 text-red-400' : 'bg-destaque-suave text-destaque-forte'}`}><Icone size={18} aria-hidden="true" /></span>
          <span className="flex-1 min-w-0"><span className="block font-bold leading-snug break-words first-letter:uppercase">{g.nome}</span>
            <span className="block text-xs font-normal text-suave">{g.tipo === 'cartoes' ? (g.itens.length === 1 ? '1 fatura' : `${g.itens.length} faturas`) : quantas(g.itens)}</span></span>
          <span className={`tabular-nums font-bold whitespace-nowrap ${tarde ? 'text-red-400' : ''}`}>{brl(g.total)}</span>
          <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-suave transition-transform ${ver ? 'rotate-180' : ''}`} />
        </button></h3>
        {ver && <ul className="divide-y divide-white/8 mt-2 border-t border-white/8">{g.itens.map(linha)}</ul>}
      </section>
    );
  }

  return (
    <div className="space-y-3">
      {!varias && (
        <section className="card space-y-3" aria-label="Resumo">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <div>
              <p className="text-sm text-suave">Falta pagar {noPeriodo}</p>
              <p className="text-3xl font-bold tabular-nums">{brl(resumo.falta)}</p>
            </div>
            {resumo.total > 0 && <p className="text-sm text-suave">Já pago <b className="text-tinta tabular-nums">{brl(resumo.pago)}</b> de {brl(resumo.total)}</p>}
          </div>
          {resumo.total > 0 && <div className="h-2 rounded-full bg-vazio overflow-hidden" role="progressbar" aria-label="Quanto já foi pago" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor((resumo.pago / resumo.total) * 100)}>
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${(resumo.pago / resumo.total) * 100}%` }} /></div>}
          {(resumo.proxima || resumo.atrasado > 0 || aConfirmar > 0) && <ul className="text-sm space-y-1">
            {resumo.atrasado > 0 && <li className="text-red-400">Atrasado de antes: <b className="tabular-nums">{brl(resumo.atrasado)}</b></li>}
            {resumo.proxima && <li className="text-suave">Próxima: <b className="text-tinta">{resumo.proxima.descricao}</b>, {resumo.proxima.vencimento < hoje ? 'venceu' : 'vence'} {dataCurta(resumo.proxima.vencimento)}</li>}
            {aConfirmar > 0 && <li className="text-suave">{aConfirmar === 1 ? '1 conta ainda sem valor' : `${aConfirmar} contas ainda sem valor`} (água, luz...), fora da soma</li>}
          </ul>}
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {varias ? <button className="btn-claro" onClick={sairDeVarias}>Cancelar</button> : <>
          <button className="btn-primario" onClick={() => { if (!novo) setVenc(diaSugerido(hoje, de)); setNovo(!novo); }}><Plus size={16} /> Nova conta</button>
          {pendentes.length > 1 && <button className="btn-claro" onClick={() => abrirVarias('pagar')}><ListChecks size={16} /> Pagar várias</button>}
          {visiveis.length > 0 && <>
            <button className="btn-claro" onClick={() => void compartilhar()}><Share2 size={16} /> WhatsApp</button>
            <button className="btn-claro" onClick={imprimir}><FileDown size={16} /> PDF</button></>}
          {aviso && <span className="text-sm text-emerald-400" role="status">{aviso}</span>}</>}
      </div>
      <div className="lista-impressao hidden" aria-hidden="true">
        <h2 className="text-xl font-bold">Contas a pagar – {titulo}</h2>
        <p className="text-sm">Falta pagar {brl(resumo.falta)} · Já pago {brl(resumo.pago)}{resumo.atrasado > 0 ? ` · Atrasado de antes ${brl(resumo.atrasado)}` : ''}</p>
        <table className="w-full text-sm mt-3">
          <thead><tr><th className="text-left">Vence</th><th className="text-left">Conta</th><th className="text-right">Valor</th><th className="text-left pl-3">Situação</th></tr></thead>
          <tbody>{linhasContas(visiveis, hoje).map((l, i) => <tr key={i}><td>{l.dia}</td><td>{l.descricao}</td><td className="text-right">{l.valor}</td><td className="pl-3">{l.situacao}</td></tr>)}</tbody>
        </table>
      </div>
      {ultimo && (
        <section className="card py-3 flex flex-wrap items-center justify-between gap-2" role="status">
          <p className="text-sm">Você acabou de pagar <b className="tabular-nums">{ultimo.texto}</b>.</p>
          <button className="btn-claro" disabled={pagando} onClick={() => void desfazerVarias({ p_contas: ultimo.p_contas, p_faturas: ultimo.p_faturas }, 'Tudo desfeito: voltaram a ficar pendentes.')}><Undo2 size={16} /> Desfazer</button>
        </section>
      )}
      {antigas.length > 0 && !varias && (
        <section className="card space-y-3 max-w-xl">
          <p>{antigas.length === 1 ? 'Há 1 fatura' : `Há ${antigas.length} faturas`} de 2026 em aberto: <b className="tabular-nums whitespace-nowrap">{brl(antigas.reduce((t, c) => t + c.valor, 0))}</b>. Vocês já pagaram?</p>
          <button className="btn-claro" disabled={pagando} onClick={() => void quitarAntigas()}>Já paguei tudo de 2026</button>
        </section>
      )}
      {novo && (
        <form onSubmit={criar} className="card space-y-3 max-w-xl">
          <input className="campo" placeholder="O que é (ex.: Internet – FBNet)" value={desc} maxLength={120} required
            onChange={(e) => { setDesc(e.target.value); if (!catManual) mudarCat(categoriaDoTexto(e.target.value, cats, 'despesa') ?? '', e.target.value); }} />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
            <label className="block"><span className="rotulo">{variavel ? 'Valor (opcional)' : 'Valor'}</span><input className="campo" inputMode="decimal" placeholder={variavel ? 'confirma ao pagar' : '0,00'} value={valor} onChange={(e) => setValor(e.target.value)} required={!variavel} /></label>
            <label className="block"><span className="rotulo">Vence em</span><CampoData valor={venc} mudar={(v) => setVenc(v)} required /></label>
          </div>
          <SeletorCategoria cats={cats} tipo="despesa" valor={cat} mudar={(v) => { mudarCat(v); setCatManual(true); setDesc(trocarDescricao(cats, cat, v, desc) || (cats.find((c) => c.id === v)?.nome ?? '')); }} />
          <EscolheFornecedor cats={cats} cat={cat} desc={desc} usar={(d, v) => { setDesc(d); if (v) { setValor(v); setVariavel(false); } }} />
          <div>
            <span className="rotulo">Lançar quantas vezes? (uma por mês, no mesmo dia)</span>
            <div className="flex flex-wrap gap-1.5">
              {[1, 3, 6, 12].map((n) => (
                <button key={n} type="button" onClick={() => setVezes(n)} aria-pressed={vezes === n}
                  className={`rounded-full border px-3.5 py-1.5 text-sm ${vezes === n ? 'bg-destaque border-destaque text-sobre' : 'border-white/10 text-suave'}`}>{n === 1 ? 'Só esta' : `${n}x`}</button>
              ))}
              <input className="campo w-20 py-1.5" inputMode="numeric" aria-label="Outra quantidade" placeholder="outro"
                value={[1, 3, 6, 12].includes(vezes) ? '' : vezes || ''} onChange={(e) => setVezes(Number(e.target.value.replace(/\D/g, '').slice(0, 2)) || 0)} />
            </div>
            {!variavel && <label className="mt-2 flex items-center gap-2 text-sm text-suave">É parcelado e já paguei algumas? Quantas?
              <input className="campo w-16 shrink-0 py-1.5" inputMode="numeric" aria-label="Parcelas já pagas" placeholder="0" value={jaPagas} onChange={(e) => setJaPagas(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>}
            {pagasAntes > 0 && <p className="text-sm mt-2" role="status">{vezes > 1 ? <>Parcelas <b>{pagasAntes + 1}/{pagasAntes + vezes}</b> até <b>{pagasAntes + vezes}/{pagasAntes + vezes}</b>.</> : <>Parcela <b>{pagasAntes + 1}/{pagasAntes + 1}</b>, a última.</>}</p>}
            {vezes > 1 && venc && <p className="text-sm mt-2" role="status">Vai criar <b>{vezes} contas</b>: {primeiraEUltima(venc, vezes)}.</p>}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={variavel} onChange={(e) => setVariavel(e.target.checked)} className="accent-destaque size-4" />
            O valor muda todo mês (água, luz): pergunto o valor na hora de pagar</label>
          {erro && <p className="text-sm text-red-400">{erro}</p>}
          <div className="flex gap-2"><button className="btn-primario">Salvar</button><button type="button" className="btn-claro" onClick={() => setNovo(false)}>Cancelar</button></div>
        </form>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {varias
          ? <button type="button" className="py-1 text-sm font-semibold text-destaque-forte" onClick={() => setMarcadas(escolhidas.length === candidatas.length ? new Set() : new Set(candidatas.map((c) => c.chave)))}>{escolhidas.length === candidatas.length ? 'Desmarcar todas' : 'Marcar todas'}</button>
          : pendentes.length > 0 && <Abas itens={[['categoria', 'Por categoria'], ['data', 'Por data']] as const} atual={modo} mudar={setModo} />}
        {varias !== 'desfazer' && pendentes.length > 0 && <label className="flex items-center gap-2 text-sm text-suave max-sm:w-full"><span className="shrink-0">Pagar com</span>
          <select className="campo flex-1 min-w-0 sm:w-auto py-1.5 text-sm" value={descontar} onChange={(e) => setDescontar(e.target.value)}>
            {usaveis.map((s) => <option key={s.conta_id} value={s.conta_id}>{s.nome} (sai do saldo)</option>)}
            <option value="">já paguei por fora (não mexe no saldo)</option>
          </select></label>}
      </div>
      {!varias && pendentes.length > 0 && <p className="text-sm text-suave">Toque no círculo para pagar. Toque no nome para editar ou ver detalhes.</p>}
      {varias !== 'desfazer' && (pendentes.length === 0
        ? <section className="card text-suave">{pagas.length > 0 ? `Tudo pago ${noPeriodo}.` : 'Nenhuma conta neste período.'}</section>
        : <div className="grid gap-3 lg:grid-cols-2 items-start">{agrupar(pendentes, cats, modo, de).map((g) => grupo(g))}</div>)}
      {pagas.length > 0 && varias !== 'pagar' && (
        <section className="card py-3">
          <button type="button" className="w-full flex items-center gap-3 text-left" aria-expanded={verPagas || varias === 'desfazer'} onClick={() => setVerPagas(!verPagas)} disabled={varias === 'desfazer'}>
            <span className="flex-1 min-w-0 font-bold">Já pagas <span className="font-normal text-sm text-suave">· {quantas(pagas)}</span></span>
            <span className="tabular-nums font-semibold whitespace-nowrap">{brl(pagas.reduce((t, c) => t + c.valor, 0))}</span>
            {!varias && <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-suave transition-transform ${verPagas ? 'rotate-180' : ''}`} />}
          </button>
          {(verPagas || varias === 'desfazer') && <>
            <ul className="divide-y divide-white/8 mt-2">{pagas.map(linha)}</ul>
            {!varias && pagas.length > 1 && <button className="btn-claro mt-2" onClick={() => abrirVarias('desfazer')}><Undo2 size={16} /> Desfazer várias</button>}</>}
        </section>
      )}
      {varias && (
        <div className="sticky bottom-24 lg:bottom-4 z-10 card py-3 flex flex-wrap items-center justify-between gap-2 shadow-xl">
          <p className="text-sm" role="status">{escolhidas.length === 0 ? (varias === 'desfazer' ? 'Marque os pagamentos que quer desfazer.' : 'Marque as contas que você pagou.') : varias === 'desfazer' ? 'O dinheiro volta para as contas.' : semValor > 0 ? `Escreva o valor de ${semValor} ${semValor === 1 ? 'conta' : 'contas'}.` : `${escolhidas.length} ${escolhidas.length === 1 ? 'marcada' : 'marcadas'} · ${nomeConta ?? 'por fora'}`}</p>
          {varias === 'desfazer'
            ? <button className="btn-primario" disabled={!escolhidas.length || pagando} onClick={() => void desfazerVarias(alvos(escolhidas), `${quantas(escolhidas)} de volta para pendente: ${brl(total)}.`)}>{pagando ? 'Desfazendo…' : `Desfazer ${brl(total)}`}</button>
            : <button className="btn-primario" disabled={!escolhidas.length || semValor > 0 || pagando} onClick={() => void pagarVarias()}>{pagando ? 'Pagando…' : `Pagar ${brl(total)}`}</button>}
        </div>
      )}
    </div>
  );
}

/** O que foi comprado e entrou nesta fatura, separado por categoria. */
function DentroDaFatura({ c, parcelas, cats, verCartoes }: { c: ItemPagar; parcelas: ParcelaMes[]; cats: Categoria[]; verCartoes: () => void }) {
  const l = comprasDaFatura(c.fatura!, parcelas, cats);
  return (
    <div className="space-y-3">
      {l.map((g) => (
        <div key={g.nome}>
          <p className="flex items-baseline justify-between gap-3 text-sm font-semibold"><span className="min-w-0 break-words">{g.nome}</span><span className="tabular-nums whitespace-nowrap">{brl(g.total)}</span></p>
          <ul className="mt-0.5">{g.itens.map((x, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-0.5 text-sm text-suave"><span className="min-w-0 break-words">{x.descricao}{x.parcela && ` · ${x.parcela}`}</span><span className="tabular-nums whitespace-nowrap">{brl(x.valor)}</span></li>))}</ul>
        </div>))}
      <button type="button" className="btn-claro" onClick={verCartoes}>{l.length ? 'Abrir o cartão' : 'Ver compras do cartão'}</button>
    </div>
  );
}

function EditarConta({ c, cats, enviar, fechar }: { c: ItemPagar; cats: Categoria[]; enviar: Enviar; fechar: () => void }) {
  const b = c.conta!;
  const [desc, setDesc] = useState(b.descricao);
  const [valor, setValor] = useState(b.variavel ? '' : (centavos(b.valor) / 100).toFixed(2).replace('.', ','));
  const [venc, setVenc] = useState(b.vencimento);
  const [cat, setCat] = useState(b.categoria_id ?? '');
  const [variavel, setVariavel] = useState(!!b.variavel);
  const [parc, setParc] = useState(b.parcela ? String(b.parcela) : ''), [deParc, setDeParc] = useState(b.parcelas ? String(b.parcelas) : '');
  const [erro, setErro] = useState('');
  // procura as próximas no banco, não na tela: a tela só tem o mês aberto. null = ainda procurando
  const [proximas, setProximas] = useState<string[] | null>(b.cobranca_de ? [] : null);
  useEffect(() => {
    if (b.cobranca_de) return;
    let vivo = true;
    void supabase.from('bills').select('id,descricao,categoria_id,recorrencia_id,vencimento').eq('status', 'pendente').is('cobranca_de', null).gte('vencimento', b.vencimento).order('vencimento').then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setErro('Não consegui procurar os próximos meses desta conta. Feche e abra de novo.'); return; }
      const eu = data.find((x) => x.id === b.id);
      setProximas(data.filter((x) => x.id !== b.id && x.vencimento > b.vencimento && x.descricao === b.descricao && x.categoria_id === b.categoria_id && x.recorrencia_id === eu?.recorrencia_id).map((x) => x.vencimento));
    });
    return () => { vivo = false; };
  }, [b.id, b.cobranca_de, b.vencimento, b.descricao, b.categoria_id]);
  const n = proximas?.length ?? 0;

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const todas = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'todas';
    const v = variavel && !valor.trim() ? 100 : lerValorDigitado(valor);
    if (!v || v <= 0) return setErro('Valor inválido. Ex.: 119,90');
    const x1 = variavel || !parc ? null : Number(parc), x2 = variavel || !deParc ? null : Number(deParc);
    if ((x1 === null) !== (x2 === null) || (x1 !== null && x2 !== null && (x1 < 1 || x1 > x2))) return setErro('Confira a parcela, por exemplo 5 de 6.');
    if (await enviar(() => supabase.rpc('editar_conta_parcela', { p_bill: b.id, p_descricao: desc, p_valor: paraDecimal(v), p_vencimento: venc, p_categoria: cat || null, p_variavel: variavel, p_proximas: todas, p_parcela: x1, p_parcelas: x2 }),
      todas ? `Alteradas: esta conta e ${n === 1 ? 'a próxima' : `as próximas ${n}`}.` : n ? 'Só esta conta foi alterada.' : 'Conta alterada.')) fechar();
  }
  async function apagarTodas() {
    if (!confirm(`Apagar "${b.descricao}" de ${dataCurta(b.vencimento)} e todas as próximas?`)) return;
    if (await enviar(() => supabase.rpc('apagar_conta', { p_bill: b.id, p_proximas: true }), 'Esta conta e as próximas foram apagadas.')) fechar();
  }

  return (
    <form onSubmit={salvar} onKeyDown={(e) => { if (n > 0 && e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault(); }} className="mt-3 space-y-3 rounded-2xl bg-black/25 border border-white/8 p-3">
      <label className="block"><span className="rotulo">Nome da conta</span><input className="campo" value={desc} maxLength={120} required onChange={(e) => setDesc(e.target.value)} /></label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
        <label className="block"><span className="rotulo">{variavel ? 'Valor (opcional)' : 'Valor'}</span><input className="campo tabular-nums" inputMode="decimal" placeholder={variavel ? 'confirma ao pagar' : '0,00'} value={valor} required={!variavel} onChange={(e) => { setValor(e.target.value); if (e.target.value.trim()) setVariavel(false); }} /></label>
        <label className="block"><span className="rotulo">Vence em</span><CampoData valor={venc} mudar={setVenc} required /></label>
      </div>
      <SeletorCategoria cats={cats} tipo="despesa" valor={cat} mudar={setCat} />
      {!variavel && !b.cobranca_de && <div className="flex flex-wrap items-center gap-2 text-sm text-suave">Parcela
        <input className="campo w-16 py-1.5" inputMode="numeric" aria-label="Número da parcela" placeholder="5" value={parc} onChange={(e) => setParc(e.target.value.replace(/\D/g, '').slice(0, 3))} /> de
        <input className="campo w-16 py-1.5" inputMode="numeric" aria-label="Total de parcelas" placeholder="6" value={deParc} onChange={(e) => setDeParc(e.target.value.replace(/\D/g, '').slice(0, 3))} /></div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={variavel} onChange={(e) => { setVariavel(e.target.checked); if (e.target.checked) setValor(''); }} className="accent-destaque size-5 shrink-0" /> Perguntar o valor na hora de pagar</label>
      {n > 0 && <p className="text-sm">Esta conta se repete em mais {n} {n === 1 ? 'mês' : 'meses'}, até {dataCurta(proximas![n - 1])}. A mudança vale para quais?</p>}
      {b.cobranca_de && <p className="text-xs text-suave">Esta conta vem de uma cobrança mensal. Aqui você muda só este mês; para mudar ou desligar todos, vá em Mais › Cadastros › Categorias.</p>}
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex flex-wrap items-center gap-2">{n > 0 ? <><button value="todas" className="btn-primario">Esta e {n === 1 ? 'a próxima' : `as próximas ${n}`}</button><button value="esta" className="btn-claro">Só esta</button></> : <button className="btn-primario" disabled={!proximas}>{proximas ? 'Salvar' : 'Um instante…'}</button>}
        <button type="button" className="btn-claro" onClick={fechar}>Cancelar</button>
        {n > 0 && <button type="button" className="py-2 px-1 text-sm text-red-400" onClick={() => void apagarTodas()}>Apagar esta e as próximas</button>}</div>
    </form>
  );
}
