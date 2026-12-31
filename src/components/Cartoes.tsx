import { useAoMudar } from '../lib/eventos';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Nfc, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { diaNoMes, mesDoDinheiro } from '../lib/datas';
import { perguntarJuros, textoJuros } from '../lib/juros';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { brl, centavos } from '../lib/dinheiro';
import { competenciaCompra } from '../lib/assistente';
import type { Saldo } from '../lib/financas';
import type { Categoria } from '../lib/categorias';
import { dataCurta } from './ui';
import { EditarCompra, type CompraEditavel } from './Editar';

export interface Limite {
  cartao_id: string; user_id: string; nome: string; limite: number | string; ativo: boolean; compartilhada: boolean; bandeira: string | null;
  dia_fechamento: number | null; dia_vencimento: number | null; utilizado: number | string; disponivel: number | string;
}
interface Fatura { cartao_id: string; competencia: string; total: number | string; pago: number | string; restante: number | string }
interface Parcela {
  id: string; numero: number; valor: number | string; competencia: string; cartao_id: string;
  card_purchases: (CompraEditavel & { estornado_em: string | null }) | null;
}
type Enviar = (fn: () => PromiseLike<{ error: unknown }>, ok: string) => Promise<boolean>;

const mesAno = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const somarMes = (comp: string, n: number) => { const d = new Date(Number(comp.slice(0, 4)), Number(comp.slice(5, 7)) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
const BANDEIRAS: [string, string][] = [['mastercard', 'Mastercard'], ['visa', 'Visa'], ['elo', 'Elo'], ['amex', 'Amex'], ['hipercard', 'Hipercard'], ['outra', 'Outra']];

// Visual de cada cartão pelo apelido (só cores; nenhum dado real do cartão é guardado ou mostrado)
interface Estilo { fundo: string; brilho: string; tinta: string; detalhe: string; logo?: string; marca?: string; alturaLogo?: string }
const LOGO = (arq: string) => `${import.meta.env.BASE_URL}logos/${arq}`;
const ESTILOS: [RegExp, Estilo][] = [
  [/nu ?bank|nubank|roxinho/, { fundo: 'linear-gradient(135deg, #4a0a8c 0%, #820ad1 48%, #9b3df0 100%)', brilho: 'rgba(214,170,255,.55)', tinta: '#ffffff', detalhe: 'rgba(255,255,255,.14)', logo: LOGO('nubank.svg'), marca: 'Nubank', alturaLogo: 'h-8' }],
  [/digio/, { fundo: 'linear-gradient(140deg, #071a45 0%, #0b2f86 52%, #1a7bff 100%)', brilho: 'rgba(0,200,255,.5)', tinta: '#ffffff', detalhe: 'rgba(120,200,255,.16)', logo: LOGO('digio.svg'), marca: 'Digio', alturaLogo: 'h-9' }],
  [/infinite|infinitepay|cloudwalk/, { fundo: 'linear-gradient(140deg, #050505 0%, #101412 55%, #0c2a1a 100%)', brilho: 'rgba(0,230,118,.55)', tinta: '#eafff2', detalhe: 'rgba(0,230,118,.18)', logo: LOGO('infinitepay.svg'), marca: 'InfinitePay', alturaLogo: 'h-6' }],
  [/inter\b/, { fundo: 'linear-gradient(140deg, #ff6b00 0%, #ff8a00 60%, #ffb347 100%)', brilho: 'rgba(255,255,255,.4)', tinta: '#ffffff', detalhe: 'rgba(255,255,255,.18)' }],
  [/c6|black/, { fundo: 'linear-gradient(140deg, #0b0b0b 0%, #1c1c1c 60%, #2a2a2a 100%)', brilho: 'rgba(255,255,255,.25)', tinta: '#f5f5f5', detalhe: 'rgba(255,255,255,.1)' }],
];
const PADRAO: Estilo = { fundo: 'linear-gradient(140deg, #0b1a46 0%, #2b63f0 60%, #3d7bff 100%)', brilho: 'rgba(126,232,250,.5)', tinta: '#ffffff', detalhe: 'rgba(255,255,255,.14)' };
const estiloDe = (nome: string) => ESTILOS.find(([re]) => re.test(nome.toLowerCase()))?.[1] ?? PADRAO;

function Bandeira({ b }: { b: string | null }) {
  if (b === 'mastercard') return (
    <span className="flex items-center" aria-label="Mastercard" title="Mastercard">
      <span className="size-6 rounded-full bg-[#eb001b]" /><span className="size-6 rounded-full bg-[#f79e1b] -ml-2.5 mix-blend-screen opacity-90" />
    </span>);
  return b ? <span className="text-sm font-bold italic tracking-wide">{BANDEIRAS.find(([k]) => k === b)?.[1]}</span> : null;
}

function Chip() {
  return (
    <svg viewBox="0 0 48 36" className="w-11 h-8 drop-shadow" aria-hidden="true">
      <defs><linearGradient id="chip-ouro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6e27a" /><stop offset=".5" stopColor="#d4a93c" /><stop offset="1" stopColor="#f3d36b" /></linearGradient></defs>
      <rect x=".5" y=".5" width="47" height="35" rx="7" fill="url(#chip-ouro)" stroke="rgba(0,0,0,.25)" />
      <path d="M16 1v34M32 1v34M1 12h15M32 12h15M1 24h15M32 24h15M16 18h16" stroke="rgba(90,60,10,.45)" strokeWidth="1.2" fill="none" />
    </svg>
  );
}

/** O cartão desenhado, estilo maquete de app (apelido, chip, aproximação, fatura do mês). */
function CartaoVisual({ c, rotulo, valor }: { c: Limite; rotulo: string; valor: number }) {
  const e = estiloDe(c.nome);
  const fundo: CSSProperties = { background: e.fundo, color: e.tinta };
  return (
    <div className="relative w-full aspect-[1.586/1] rounded-[22px] overflow-hidden p-5 flex flex-col justify-between shadow-[0_24px_48px_-24px_rgba(0,0,0,.9)] ring-1 ring-white/10" style={fundo}>
      {/* luzes e círculos de fundo */}
      <span className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full blur-2xl opacity-80" style={{ background: e.brilho }} />
      <span className="pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full border-[28px]" style={{ borderColor: e.detalhe }} />
      <span className="pointer-events-none absolute top-1/2 -right-20 size-60 rounded-full border-[18px]" style={{ borderColor: e.detalhe }} />
      <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_35%,rgba(255,255,255,.12)_50%,transparent_65%)]" />

      <div className="relative flex items-start justify-between">
        <div>
          {e.logo
            ? <img src={e.logo} alt={e.marca} className={`${e.alturaLogo} w-auto max-w-[160px] drop-shadow-sm`} draggable={false} />
            : <p className="text-[22px] font-extrabold tracking-tight leading-none">{c.nome}</p>}
          <p className="text-[11px] uppercase tracking-[.2em] opacity-75 mt-1.5">{e.logo && c.nome.toLowerCase() !== (e.marca ?? '').toLowerCase() ? `${c.nome} · crédito` : 'crédito'}</p>
        </div>
        <Nfc size={22} className="opacity-80" />
      </div>
      <div className="relative"><Chip /></div>
      <div className="relative flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[.18em] opacity-75 first-letter:uppercase">{rotulo}</p>
          <p className="text-2xl font-bold tabular-nums leading-tight">{brl(valor)}</p>
          <p className="text-[11px] opacity-80">{c.dia_fechamento && c.dia_vencimento ? `fecha dia ${c.dia_fechamento} · vence dia ${c.dia_vencimento}` : 'informe os dias em Cadastros'}</p>
        </div>
        <Bandeira b={c.bandeira} />
      </div>
    </div>
  );
}

export function Cartoes({ usaveis, cats, membros, hoje, nomeDe, enviar }: {
  uid: string; usaveis: Saldo[]; cats: Categoria[]; membros: { id: string; nome: string }[]; hoje: string;
  nomeDe: (id: string) => string; enviar: Enviar;
}) {
  const [cartoes, setCartoes] = useState<Limite[]>([]);
  const [faturas, setFaturas] = useState<Fatura[]>([]);
  const [parcelas, setParcelas] = useState<Parcela[]>([]);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState(false);
  // pagar a fatura tira o dinheiro de uma conta (o saldo acompanha); "por fora" é a exceção
  const [descontar, setDescontar] = useState(usaveis[0]?.conta_id ?? '');
  const [mes, setMes] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState<string | null>(null);
  const [verApagadas, setVerApagadas] = useState(false);

  const carregar = useCallback(async () => {
    const desde = somarMes(`${hoje.slice(0, 7)}-01`, -6);
    const [l, f, p] = await Promise.all([
      supabase.from('limites').select('*').eq('ativo', true).order('nome'),
      supabase.from('faturas').select('*').or(`competencia.gte.${desde},restante.gt.0`).order('competencia').limit(300),
      supabase.from('installments').select('id,numero,valor,competencia,cartao_id,card_purchases(id,descricao,valor_total,parcelas,dia_compra,categoria_id,user_id,responsavel_id,estornado_em)')
        .gte('competencia', desde).order('competencia').limit(2000),
    ]);
    const e = l.error ?? f.error ?? p.error;
    if (e) return setErro(mensagemErro(e));
    setCartoes(l.data ?? []); setFaturas(f.data ?? []); setParcelas((p.data ?? []) as unknown as Parcela[]); setErro('');
  }, [hoje]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  const env: Enviar = async (fn, ok) => { const r = await enviar(fn, ok); if (r) { await carregar(); setNovo(false); setEditando(null); } return r; };

  // fatura aberta agora = a que recebe uma compra feita hoje
  const mesDe = (c: Limite) => mes[c.cartao_id] ?? (c.dia_fechamento && c.dia_vencimento ? competenciaCompra(hoje, c.dia_fechamento, c.dia_vencimento) : `${hoje.slice(0, 7)}-01`);
  const porMes = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of faturas) if (centavos(f.restante) > 0) m.set(f.competencia, (m.get(f.competencia) ?? 0) + centavos(f.restante));
    const l = [...m].sort(([a], [b]) => a.localeCompare(b)), ref = `${mesDoDinheiro(hoje)}-01`;
    // meses até o atual, um por linha; os que ainda vêm ficam juntos
    const agora = l.filter(([c]) => c <= ref).map(([c, v]) => [mesAno(c), v] as const), depois = l.filter(([c]) => c > ref).reduce((t, [, v]) => t + v, 0);
    return depois ? [...agora, ['Próximos meses', depois] as const] : agora;
  }, [faturas, hoje]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-claro" onClick={() => setNovo(!novo)}><Plus size={16} /> Novo cartão de crédito</button>
        <p className="text-sm text-suave">Compra nova: <b className="text-tinta">Lançar → Crédito</b> ou o botão de mensagem. Débito e Pix saem direto da conta.</p>
      </div>
      {novo && <NovoCartao enviar={env} />}
      {erro && <p className="text-sm text-red-400">{erro}</p>}

      {cartoes.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="rotulo mb-0">Faturas em aberto, mês a mês</p>
            {porMes.length === 0 ? <p className="text-lg font-semibold">Nada em aberto</p> : <dl className="mt-1 space-y-0.5">{porMes.map(([r, v], i) => (
              <div key={r} className="flex items-baseline justify-between gap-6"><dt className="text-sm text-suave first-letter:uppercase">{r}</dt><dd className={`tabular-nums font-bold ${i === 0 ? 'text-2xl' : ''}`}>{brl(v)}</dd></div>))}</dl>}
          </div>
          {usaveis.length > 0 && (
            <label className="min-w-0 max-w-full flex flex-wrap items-center gap-2 text-sm text-suave">Pagar faturas com
              <select className="campo w-auto max-w-full py-1.5 text-sm" value={descontar} onChange={(e) => setDescontar(e.target.value)}>
                {usaveis.map((s) => <option key={s.conta_id} value={s.conta_id}>{s.nome} (sai do saldo)</option>)}
                <option value="">já paguei por fora (não mexe no saldo)</option>
              </select></label>
          )}
        </div>
      )}

      {cartoes.length === 0 ? <div className="card text-suave">Nenhum cartão cadastrado.</div> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
          {cartoes.map((c) => {
            const comp = mesDe(c);
            const fat = faturas.find((f) => f.cartao_id === c.cartao_id && f.competencia === comp);
            const total = fat ? centavos(fat.total) : 0, restante = fat ? centavos(fat.restante) : 0, pago = fat ? centavos(fat.pago) : 0;
            const paga = total > 0 && restante <= 0;
            const doMes = parcelas.filter((p) => p.cartao_id === c.cartao_id && p.competencia === comp && p.card_purchases && (verApagadas || !p.card_purchases.estornado_em))
              .sort((a, b) => (b.card_purchases!.dia_compra).localeCompare(a.card_purchases!.dia_compra));
            const devendo = faturas.filter((f) => f.cartao_id === c.cartao_id).reduce((s, f) => s + Math.max(0, centavos(f.restante)), 0);
            return (
              <section key={c.cartao_id} className="space-y-3">
                <CartaoVisual c={c} rotulo={`fatura de ${mesAno(comp)}`} valor={total} />
                <div className="card space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <button className="btn-claro px-2.5 py-1.5" aria-label="Fatura anterior" onClick={() => setMes((m) => ({ ...m, [c.cartao_id]: somarMes(comp, -1) }))}><ChevronLeft size={16} /></button>
                    <div className="text-center">
                      <p className="font-semibold first-letter:uppercase">{mesAno(comp)}</p>
                      <p className={`text-xs ${paga ? 'text-emerald-400' : total ? 'text-amber-300' : 'text-suave'}`}>
                        {total === 0 ? 'sem compras nesta fatura' : paga ? 'fatura paga' : pago > 0 ? `falta ${brl(restante)}` : `em aberto · vence dia ${c.dia_vencimento ?? '?'}`}
                      </p>
                    </div>
                    <button className="btn-claro px-2.5 py-1.5" aria-label="Próxima fatura" onClick={() => setMes((m) => ({ ...m, [c.cartao_id]: somarMes(comp, 1) }))}><ChevronRight size={16} /></button>
                  </div>

                  {doMes.length === 0 ? <p className="text-sm text-suave text-center py-2">Nenhuma compra nesta fatura.</p> : (
                    <ul className="divide-y divide-white/8 text-sm">
                      {doMes.map((p) => {
                        const k = p.card_purchases!; const apagada = !!k.estornado_em;
                        return (
                          <li key={p.id} className="py-2.5">
                            <div className={`flex items-center gap-2 ${apagada ? 'opacity-40 line-through' : ''}`}>
                              <div className="flex-1 min-w-0">
                                <p className="truncate">{k.descricao}{k.parcelas > 1 && <span className="text-suave"> · {p.numero}/{k.parcelas}</span>}</p>
                                <p className="text-xs text-suave truncate">comprado em {dataCurta(k.dia_compra)}{membros.length > 1 && ` · ${nomeDe(k.responsavel_id ?? k.user_id)}`}</p>
                              </div>
                              <span className="tabular-nums font-semibold">{brl(centavos(p.valor))}</span>
                              {!apagada && <>
                                <button title="Editar compra" aria-label="Editar compra" className="p-1 text-suave hover:text-destaque" onClick={() => setEditando(editando === p.id ? null : p.id)}><Pencil size={15} /></button>
                                <button title="Apagar compra" aria-label="Apagar compra" className="p-1 text-suave hover:text-red-400"
                                  onClick={() => confirm(k.parcelas > 1 ? `Apagar "${k.descricao}"? As ${k.parcelas} parcelas saem de todas as faturas.` : `Apagar "${k.descricao}"?`)
                                    && env(() => supabase.rpc('estornar_compra', { p_compra: k.id }), 'Compra apagada.')}><Trash2 size={15} /></button>
                              </>}
                            </div>
                            {editando === p.id && <EditarCompra c={{ ...k, cartao_id: p.cartao_id }} cats={cats} membros={membros} cartoes={cartoes} enviar={env} fechar={() => setEditando(null)} />}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8">
                    <span className="text-xs text-suave">Neste cartão, todos os meses: <b className="text-tinta tabular-nums">{brl(devendo)}</b></span>
                    {total > 0 && (paga || pago > 0
                      ? <button className="btn-claro px-3 py-1.5 text-sm" onClick={() => confirm('Desfazer o pagamento desta fatura? O dinheiro volta para a conta.')
                          && env(() => supabase.rpc('desfazer_fatura', { p_cartao: c.cartao_id, p_competencia: comp }), 'Pagamento desfeito: a fatura voltou a ficar aberta.')}><Undo2 size={14} /> Desfazer pagamento</button>
                      : <button className="btn-primario px-4 py-1.5 text-sm" onClick={() => {
                          const j = descontar ? perguntarJuros(restante, diaNoMes(comp.slice(0, 7), c.dia_vencimento ?? 31), hoje) : 0;
                          if (j === null) return;
                          env(() => j ? supabase.rpc('pagar_fatura_juros', { p_cartao: c.cartao_id, p_competencia: comp, p_conta: descontar, p_pago: (restante + j) / 100, p_dia: hoje })
                            : supabase.rpc('pagar_fatura', { p_cartao: c.cartao_id, p_competencia: comp, p_conta: descontar || null, p_dia: hoje }),
                          descontar ? `Fatura paga: ${brl(restante + j)} saiu de ${usaveis.find((x) => x.conta_id === descontar)?.nome ?? 'conta'}${j ? ` (${brl(restante)} da fatura${textoJuros(j)})` : ''}.` : 'Fatura marcada como paga por fora (nenhum saldo mudou).');
                        }}>Pagar {brl(restante)}</button>)}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
      {cartoes.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-suave"><input type="checkbox" checked={verApagadas} onChange={(e) => setVerApagadas(e.target.checked)} /> mostrar compras apagadas</label>
      )}
    </div>
  );
}

function NovoCartao({ enviar }: { enviar: Enviar }) {
  const [nome, setNome] = useState(''); const [inst, setInst] = useState('');
  const [fech, setFech] = useState(''); const [venc, setVenc] = useState(''); const [band, setBand] = useState('mastercard');
  async function salvar(e: FormEvent) {
    e.preventDefault();
    await enviar(async () => await supabase.from('credit_cards').insert({
      nome, instituicao: inst || null, bandeira: band,
      dia_fechamento: fech ? Number(fech) : null, dia_vencimento: venc ? Number(venc) : null,
    }), 'Cartão cadastrado.');
  }
  return (
    <form onSubmit={salvar} className="card space-y-3 max-w-xl">
      <p className="text-xs text-amber-300">Só um apelido: o app nunca pede número, validade ou código do cartão. Sem limite: o app mostra quanto vocês devem.</p>
      <div className="grid grid-cols-2 gap-3">
        <input className="campo" placeholder="Apelido (ex.: Nubank)" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required />
        <select className="campo" value={band} onChange={(e) => setBand(e.target.value)} aria-label="Bandeira">
          {BANDEIRAS.map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </div>
      <input className="campo" placeholder="Banco (opcional)" value={inst} onChange={(e) => setInst(e.target.value)} maxLength={40} />
      <div className="grid grid-cols-2 gap-3">
        <input className="campo" type="number" min={1} max={31} placeholder="Fecha dia" value={fech} onChange={(e) => setFech(e.target.value)} required />
        <input className="campo" type="number" min={1} max={31} placeholder="Vence dia" value={venc} onChange={(e) => setVenc(e.target.value)} required />
      </div>
      <button className="btn-primario">Salvar cartão</button>
    </form>
  );
}
