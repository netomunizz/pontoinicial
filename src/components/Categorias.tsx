import { useState, type FormEvent, type ReactNode } from 'react';
import { CalendarClock, ChevronDown, ChevronRight, Plus, Search, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { normalizar } from '../lib/assistente';
import { ValeAte } from './ValeAte';
import { arvore, mesCurto, type Categoria, type Fornecedor } from '../lib/categorias';

type Rodar = (fn: () => PromiseLike<{ error: unknown }>, ok: string) => Promise<boolean>;
type Tipo = Categoria['tipo'];
const texto = (v: number | string | null | undefined) => (v ? (centavos(v) / 100).toFixed(2).replace('.', ',') : '');

/** "R$ 119,90 · todo dia 10" */
function resumo(valor: number | string | null | undefined, dia: number | null | undefined, ate?: string | null) {
  return [valor ? `${brl(centavos(valor))}${ate ? ` até ${mesCurto(ate)}` : ''}` : dia ? 'valor a confirmar' : '', dia ? `todo dia ${dia}` : ''].filter(Boolean).join(' · ');
}

/** Lê valor e dia digitados; devolve o texto do erro quando algo não vale. */
function ler(valor: string, mensal: boolean, dia: string, ate: string): { valor_fixo: string | null; dia_vencimento: number | null; valor_ate: string | null } | string {
  const v = valor.trim() ? lerValorDigitado(valor) : null;
  if (valor.trim() && (!v || v <= 0)) return 'Valor inválido. Ex.: 119,90';
  const d = Number(dia);
  if (mensal && !(Number.isInteger(d) && d >= 1 && d <= 31)) return 'Em que dia vence? (1 a 31)';
  return { valor_fixo: v ? paraDecimal(v) : null, dia_vencimento: mensal ? d : null, valor_ate: v && ate ? ate : null };
}

export function Categorias({ cats, rodar }: { cats: Categoria[]; rodar: Rodar }) {
  const [tipo, setTipo] = useState<Tipo>('despesa');
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [nova, setNova] = useState<string | null>(null); // id do grupo, ou "grupo"
  const [escondidas, setEscondidas] = useState(false);

  const n = normalizar(busca.trim());
  const bate = (c: Categoria) => !n || normalizar(c.nome).includes(n) || (c.fornecedores ?? []).some((f) => normalizar(f.nome).includes(n));
  const todos = arvore(cats, tipo, true);
  const grupos = todos.map(({ grupo, subs }) => ({ grupo, subs: subs.filter((c) => (escondidas || c.ativa) && (bate(c) || (n && bate(grupo)))) }))
    .filter(({ grupo, subs }) => (escondidas || grupo.ativa) && (bate(grupo) || subs.length));
  const qtdEscondidas = cats.filter((c) => c.tipo === tipo && !c.ativa).length;
  const gruposAtivos = todos.map((g) => g.grupo).filter((g) => g.ativa);

  return (
    <div className="max-w-2xl space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-full bg-black/40 border border-white/10 p-1">
        {([['despesa', 'Gastos'], ['receita', 'Entradas']] as const).map(([k, r]) => (
          <button key={k} type="button" aria-pressed={tipo === k} onClick={() => { setTipo(k); setAberto(null); setEditando(null); setNova(null); }}
            className={`py-2 rounded-full text-sm font-medium ${tipo === k ? 'bg-destaque text-sobre' : 'text-suave'}`}>{r}</button>
        ))}
      </div>
      <label className="relative block">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-suave" aria-hidden="true" />
        <input className="campo pl-10" placeholder="Buscar categoria ou fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar categoria ou fornecedor" />
      </label>

      <ul className="space-y-2">
        {grupos.map(({ grupo, subs }) => {
          const ver = aberto === grupo.id || !!n;
          return (
            <li key={grupo.id} className="card p-0 overflow-hidden">
              <button type="button" aria-expanded={ver} onClick={() => { setAberto(ver ? null : grupo.id); setEditando(null); setNova(null); }}
                className="w-full flex items-center gap-3 px-4 py-3.5 text-left">
                <span className={`flex-1 min-w-0 break-words font-semibold ${grupo.ativa ? '' : 'opacity-50'}`}>{grupo.nome}</span>
                {subs.length > 0 && <span className="text-sm text-suave tabular-nums">{subs.length}</span>}
                <ChevronDown size={18} className={`text-suave shrink-0 transition-transform ${ver ? 'rotate-180' : ''}`} />
              </button>
              {ver && (
                <div className="px-4 pb-4">
                  <ul className="divide-y divide-white/8 border-t border-white/8">
                    {subs.map((c) => (
                      <li key={c.id}>
                        {editando === c.id
                          ? <Editor c={c} grupos={gruposAtivos} rodar={rodar} fechar={() => setEditando(null)} />
                          : <Linha c={c} abrir={() => { setEditando(c.id); setNova(null); }} />}
                      </li>
                    ))}
                  </ul>
                  {editando === grupo.id ? <Editor c={grupo} grupos={[]} rodar={rodar} fechar={() => setEditando(null)} />
                    : nova === grupo.id ? <Nova tipo={tipo} pai={grupo} rodar={rodar} fechar={() => setNova(null)} />
                    : (
                      <div className="flex flex-wrap gap-2 pt-3">
                        {grupo.ativa && <button type="button" className="btn-claro" onClick={() => { setNova(grupo.id); setEditando(null); }}><Plus size={15} /> Adicionar aqui</button>}
                        <button type="button" className="px-3 py-2 text-sm text-suave hover:text-tinta" onClick={() => { setEditando(grupo.id); setNova(null); }}>Editar grupo</button>
                      </div>
                    )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!grupos.length && <p className="text-suave px-1">Nada encontrado para "{busca}".</p>}

      {nova === 'grupo' ? <div className="card"><Nova tipo={tipo} rodar={rodar} fechar={() => setNova(null)} /></div>
        : <button type="button" className="btn-claro" onClick={() => { setNova('grupo'); setEditando(null); }}><Plus size={15} /> Novo grupo</button>}
      {qtdEscondidas > 0 && <button type="button" className="block px-1 py-2 text-sm text-suave hover:text-tinta" onClick={() => setEscondidas(!escondidas)}>{escondidas ? 'Ocultar as escondidas' : `Mostrar escondidas (${qtdEscondidas})`}</button>}
    </div>
  );
}

function Linha({ c, abrir }: { c: Categoria; abrir: () => void }) {
  const fs = c.fornecedores ?? [], dela = resumo(c.valor_fixo, c.dia_vencimento, c.valor_ate);
  return (
    <button type="button" onClick={abrir} aria-label={`Editar ${c.nome}`} className={`w-full flex items-center gap-3 py-3 text-left ${c.ativa ? '' : 'opacity-50'}`}>
      <span className="flex-1 min-w-0">
        <span className="block break-words leading-snug">{c.nome}</span>
        {dela && <span className="block text-[13px] text-suave tabular-nums">{dela}</span>}
        {fs.map((f) => <span key={f.id} className="block text-[13px] text-suave tabular-nums break-words">{[f.nome, resumo(f.valor_fixo, f.dia_vencimento, f.valor_ate)].filter(Boolean).join(' · ')}</span>)}
      </span>
      <ChevronRight size={17} className="text-suave shrink-0" />
    </button>
  );
}

function ValorEDia({ valor, setValor, ate, setAte, mensal, setMensal, dia, setDia, gasto }: {
  valor: string; setValor: (v: string) => void; ate: string; setAte: (v: string) => void; mensal: boolean; setMensal: (v: boolean) => void; dia: string; setDia: (v: string) => void; gasto: boolean;
}) {
  return (
    <>
      <label className="block"><span className="rotulo">Valor fixo (opcional)</span>
        <input className="campo tabular-nums" inputMode="decimal" placeholder="Ex.: 119,90" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
      {valor.trim() !== '' && <ValeAte valor={ate} mudar={setAte} />}
      {gasto && (
        <div className="space-y-2">
          <label className="flex items-center gap-2.5 py-1"><input type="checkbox" className="accent-destaque size-5" checked={mensal} onChange={(e) => setMensal(e.target.checked)} /> Cobrar todo mês</label>
          {mensal && (
            <label className="flex flex-wrap items-center gap-2 text-sm">Vence todo dia
              <input className="campo w-20 text-center tabular-nums" inputMode="numeric" placeholder="10" value={dia} onChange={(e) => setDia(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label="Dia do vencimento" /></label>
          )}
          {mensal && <p className="text-xs text-suave">Aparece sozinha em Contas a pagar. {valor.trim() ? '' : 'Sem valor fixo, o app pergunta o valor na hora de pagar.'}</p>}
        </div>
      )}
    </>
  );
}

function Editor({ c, grupos, rodar, fechar }: { c: Categoria; grupos: Categoria[]; rodar: Rodar; fechar: () => void }) {
  const ehGrupo = !grupos.length, gasto = c.tipo === 'despesa', fs = c.fornecedores ?? [];
  const [nome, setNome] = useState(c.nome); const [pai, setPai] = useState(c.pai_id ?? '');
  const [valor, setValor] = useState(texto(c.valor_fixo)); const [mensal, setMensal] = useState(!!c.dia_vencimento); const [dia, setDia] = useState(String(c.dia_vencimento ?? '')); const [ate, setAte] = useState(c.valor_ate ?? '');
  const [forn, setForn] = useState<string | null>(null); const [erro, setErro] = useState('');
  // com fornecedor, valor e dia ficam nele; os da categoria só aparecem se já existirem
  const mostraValor = !ehGrupo && (!fs.length || !!c.valor_fixo || !!c.dia_vencimento);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const l = mostraValor ? ler(valor, mensal, dia, ate) : {};
    if (typeof l === 'string') return setErro(l);
    const dados = { nome: nome.trim(), ...l, ...(!ehGrupo && pai !== (c.pai_id ?? '') ? { pai_id: pai || null } : {}) };
    if (await rodar(async () => await supabase.from('categories').update(dados).eq('id', c.id), 'Categoria salva.')) fechar();
  }
  async function esconder() {
    if (await rodar(async () => await supabase.from('categories').update({ ativa: !c.ativa }).eq('id', c.id), c.ativa ? 'Categoria escondida.' : 'Categoria reativada.')) fechar();
  }
  return (
    <Painel titulo={ehGrupo ? 'Editar grupo' : c.nome} fechar={fechar}>
      <form onSubmit={salvar} className="space-y-3">
        <label className="block"><span className="rotulo">Nome</span><input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required /></label>
        {mostraValor && <ValorEDia {...{ valor, setValor, ate, setAte, mensal, setMensal, dia, setDia, gasto }} />}
        {!ehGrupo && (
          <label className="block"><span className="rotulo">Fica no grupo</span>
            <select className="campo" value={pai} onChange={(e) => setPai(e.target.value)}>
              {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
              <option value="">Nenhum (virar grupo)</option>
            </select></label>
        )}
        {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primario">Salvar</button>
          <button type="button" className="ml-auto px-2 py-2 text-sm text-suave hover:text-tinta" onClick={() => void esconder()}>{c.ativa ? 'Esconder' : 'Reativar'}</button>
        </div>
      </form>
      {!ehGrupo && gasto && (
        <div className="border-t border-white/8 pt-3 space-y-2">
          <p className="text-sm font-semibold">Quem fornece <span className="text-suave font-normal">(se tiver)</span></p>
          {fs.map((f) => forn === f.id ? <FormFornecedor key={f.id} f={f} cat={c} rodar={rodar} fechar={() => setForn(null)} /> : (
            <button key={f.id} type="button" onClick={() => setForn(f.id)} aria-label={`Editar ${f.nome}`} className="w-full flex items-center gap-3 rounded-xl bg-black/25 px-3 py-2.5 text-left">
              <span className="flex-1 min-w-0"><span className="block break-words">{f.nome}</span>
                {resumo(f.valor_fixo, f.dia_vencimento, f.valor_ate) && <span className="flex items-center gap-1 text-[13px] text-suave tabular-nums">{f.dia_vencimento && <CalendarClock size={13} />}{resumo(f.valor_fixo, f.dia_vencimento, f.valor_ate)}</span>}</span>
              <ChevronRight size={16} className="text-suave shrink-0" />
            </button>
          ))}
          {forn === 'novo' ? <FormFornecedor cat={c} rodar={rodar} fechar={() => setForn(null)} />
            : <button type="button" className="btn-claro" onClick={() => setForn('novo')}><Plus size={15} /> Adicionar fornecedor</button>}
        </div>
      )}
    </Painel>
  );
}

function FormFornecedor({ f, cat, rodar, fechar }: { f?: Fornecedor; cat: Categoria; rodar: Rodar; fechar: () => void }) {
  const [nome, setNome] = useState(f?.nome ?? ''); const [valor, setValor] = useState(texto(f?.valor_fixo));
  const [mensal, setMensal] = useState(!!f?.dia_vencimento); const [dia, setDia] = useState(String(f?.dia_vencimento ?? '')); const [ate, setAte] = useState(f?.valor_ate ?? ''); const [erro, setErro] = useState('');
  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const l = ler(valor, mensal, dia, ate);
    if (typeof l === 'string') return setErro(l);
    const dados = { nome: nome.trim(), ...l };
    if (await rodar(async () => f ? await supabase.from('fornecedores').update(dados).eq('id', f.id) : await supabase.from('fornecedores').insert({ ...dados, categoria_id: cat.id }), 'Fornecedor salvo.')) fechar();
  }
  async function apagar() {
    if (!f || !confirm(`Apagar o fornecedor "${f.nome}"? O que já foi pago continua no histórico.${f.dia_vencimento ? ' As próximas cobranças saem de Contas a pagar.' : ''}`)) return;
    if (await rodar(async () => await supabase.from('fornecedores').delete().eq('id', f.id), 'Fornecedor apagado.')) fechar();
  }
  return (
    <form onSubmit={salvar} className="rounded-xl bg-black/25 p-3 space-y-3">
      <label className="block"><span className="rotulo">Nome do fornecedor</span><input className="campo" placeholder="Ex.: FBNet" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required /></label>
      <ValorEDia {...{ valor, setValor, ate, setAte, mensal, setMensal, dia, setDia, gasto: true }} />
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primario">Salvar fornecedor</button>
        <button type="button" className="btn-claro" onClick={fechar}>Cancelar</button>
        {f && <button type="button" className="ml-auto p-2 text-suave hover:text-red-400" aria-label={`Apagar ${f.nome}`} onClick={() => void apagar()}><Trash2 size={17} /></button>}
      </div>
    </form>
  );
}

function Nova({ tipo, pai, rodar, fechar }: { tipo: Tipo; pai?: Categoria; rodar: Rodar; fechar: () => void }) {
  const [nome, setNome] = useState('');
  return (
    <Painel titulo={pai ? `Nova em ${pai.nome}` : 'Novo grupo'} fechar={fechar}>
      <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await rodar(async () => await supabase.from('categories').insert({ nome: nome.trim(), tipo, pai_id: pai?.id ?? null }), pai ? 'Categoria criada.' : 'Grupo criado.')) fechar(); }}>
        <input className="campo" autoFocus placeholder={pai ? 'Ex.: Gás' : 'Ex.: Pets'} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} required aria-label="Nome" />
        <button className="btn-primario">Criar</button>
      </form>
    </Painel>
  );
}

function Painel({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: ReactNode }) {
  return (
    <div className="py-3 space-y-3">
      <div className="flex items-start gap-2"><p className="flex-1 min-w-0 break-words font-semibold">{titulo}</p>
        <button type="button" className="p-1 text-suave hover:text-tinta" aria-label="Fechar" onClick={fechar}><X size={18} /></button></div>
      {children}
    </div>
  );
}
