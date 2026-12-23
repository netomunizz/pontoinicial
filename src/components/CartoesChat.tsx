// Cartões de confirmação do chat para contas a pagar futuras, check-in e estudo. Nada é salvo sem "Confirmar".
import { CampoData } from './CampoData';
import { ValeAte } from './ValeAte';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { aPartirDoComeco, primeiraEUltima, PRIMEIRO_MES, rotuloDia } from '../lib/datas';
import { nomeFornecedor, trocarValor, type Categoria } from '../lib/categorias';
import type { PropostaCheckin, PropostaContas, PropostaEstudo, PropostaLembrete } from '../lib/chat';
import { normalizar } from '../lib/assistente';
import type { Dieta } from '../lib/tipos';
import { EscolheFornecedor, SeletorCategoria } from './Escolhas';
import { ParaQuem } from './ui';

type Pronto = (texto: string) => void;
const valorTexto = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
const dataCurta = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function Botoes({ salvando, confirmar, cancelar }: { salvando: boolean; confirmar: () => void; cancelar: () => void }) {
  return (
    <div className="flex gap-2">
      <button type="button" className="btn-primario flex-1" disabled={salvando} onClick={confirmar}>{salvando ? 'Salvando…' : 'Confirmar'}</button>
      <button type="button" className="btn-claro" onClick={cancelar}>Cancelar</button>
    </div>
  );
}

/** "Todo mês" fica preso no fornecedor, na própria categoria, ou cria um fornecedor com o nome escrito. */
async function cobrarTodoMes(i: { descricao: string; cat: string; vencimento: string }, valor: string | null, ate: string, cats: Categoria[]) {
  const c = cats.find((x) => x.id === i.cat)!, d = i.descricao.trim();
  const dados = { dia_vencimento: Number(i.vencimento.slice(8)), cobrar_desde: i.vencimento, ...(valor ? { valor_fixo: valor, valor_ate: ate || null } : {}) };
  const f = c.fornecedores?.find((x) => nomeFornecedor(c, x) === d || x.nome.toLowerCase() === d.toLowerCase());
  if (f) return supabase.from('fornecedores').update(dados).eq('id', f.id);
  if (d.toLowerCase() === c.nome.toLowerCase()) return supabase.from('categories').update(dados).eq('id', c.id);
  // "Seguro protege" em Seguro veicular: o fornecedor é só "Protege"
  const daCat = normalizar(c.nome).split(/[^a-z0-9]+/);
  const nome = d.split(/\s+/).filter((w) => !daCat.includes(normalizar(w).replace(/[^a-z0-9]/g, '')) && w !== '–').join(' ') || d;
  return supabase.from('fornecedores').insert({ ...dados, categoria_id: c.id, nome: (nome[0].toUpperCase() + nome.slice(1)).slice(0, 40) });
}

// contas a pagar futuras
export function CartaoContas({ inicial, cats, onPronto, onCancelar }: { inicial: PropostaContas; cats: Categoria[]; onPronto: Pronto; onCancelar: () => void }) {
  const [itens, setItens] = useState(inicial.itens.map((i) => ({ ...i, vencimento: aPartirDoComeco(i.vencimento), valorTxt: trocarValor(cats, '', i.categoriaId ?? '', valorTexto(i.valor), i.descricao), cat: i.categoriaId ?? '' })));
  const [vezes, setVezes] = useState(inicial.mensal ? 0 : inicial.vezes);
  const [ate, setAte] = useState(inicial.valorAte ?? '');
  const [jaPagas, setJaPagas] = useState(inicial.primeira ? String(inicial.primeira - 1) : ''); const antes = Number(jaPagas) || 0;
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  const mudar = (k: number, campo: string, v: string) => setItens((xs) => xs.map((x, i) => (i === k ? { ...x, [campo]: v } : x)));

  async function confirmar() {
    setErro('');
    if (!itens.length) return setErro('Nenhuma conta na lista.');
    for (const i of itens) {
      if (!i.descricao.trim()) return setErro('Toda conta precisa de um nome.');
      if (!i.vencimento) return setErro(`Confira o vencimento de "${i.descricao}" (ex.: 10/01/2027).`);
      if (i.vencimento < `${PRIMEIRO_MES}-01`) return setErro(`"${i.descricao}" está com data de 2026. As contas começam em janeiro de 2027.`);
      if (i.valorTxt.trim() && !lerValorDigitado(i.valorTxt)) return setErro(`Valor inválido em "${i.descricao}".`);
      if (!vezes && !i.cat) return setErro(`Escolha a categoria de "${i.descricao}" para cobrar todo mês.`);
    }
    if (antes > 59) return setErro('Confira quantas parcelas já foram pagas.');
    setSalvando(true);
    try {
      for (const i of itens) {
        const v = lerValorDigitado(i.valorTxt);
        if (!vezes) { const { error } = await cobrarTodoMes(i, v ? paraDecimal(v) : null, ate, cats); if (error) return setErro(`${i.descricao}: ${mensagemErro(error)}`); continue; }
        // sem valor = conta de valor variável (água, luz): o valor é confirmado na hora de pagar
        const { error } = await supabase.rpc('criar_contas_mensais', { p_descricao: i.descricao.trim(), p_valor: paraDecimal(v ?? 100), p_vencimento: i.vencimento, p_vezes: vezes, p_categoria: i.cat || null, p_variavel: !v, p_primeira: 1 + antes });
        if (error) return setErro(`${i.descricao}: ${mensagemErro(error)}`);
      }
      const nomes = itens.map((i) => i.descricao.trim()).join(', ');
      if (!vezes) return onPronto(`Pronto! ${nomes}: vai aparecer todo mês em Contas a pagar, até você desligar em Cadastros › Categorias.`);
      onPronto(`Pronto! ${itens.length === 1 ? 'Conta criada' : `${itens.length} contas criadas`} em Contas a pagar: ${nomes}${vezes > 1 ? `, ${vezes} meses seguidos` : ''}. Quem pagar marca depois em Finanças › Contas a pagar.`);
    } finally { setSalvando(false); }
  }

  return (
    <div className="card p-3.5 space-y-3 border-destaque/30">
      <p className="text-xs text-suave">Contas a pagar (ninguém pagou ainda). Sem valor = valor a confirmar na hora de pagar.</p>
      {itens.map((i, k) => (
        <div key={k} className="rounded-2xl border border-white/10 p-2.5 space-y-2">
          <div className="flex gap-2">
            <input className="campo flex-1" value={i.descricao} onChange={(e) => mudar(k, 'descricao', e.target.value)} maxLength={120} aria-label="Nome da conta" />
            <button type="button" className="text-suave hover:text-red-400 px-1" aria-label={`Tirar ${i.descricao}`} onClick={() => setItens((xs) => xs.filter((_, j) => j !== k))}><Trash2 size={15} /></button>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
            <input className="campo tabular-nums" inputMode="decimal" placeholder="a confirmar" value={i.valorTxt} onChange={(e) => mudar(k, 'valorTxt', e.target.value)} aria-label="Valor" />
            <CampoData valor={i.vencimento} mudar={(v) => mudar(k, 'vencimento', v)} rotulo="Vencimento" />
          </div>
          <SeletorCategoria cats={cats} tipo="despesa" valor={i.cat} mudar={(v) => setItens((xs) => xs.map((x, j) => (j === k ? { ...x, cat: v, valorTxt: trocarValor(cats, x.cat, v, x.valorTxt, x.descricao) } : x)))} />
          <EscolheFornecedor cats={cats} cat={i.cat} desc={i.descricao} usar={(d, v) => setItens((xs) => xs.map((x, j) => (j === k ? { ...x, descricao: d, valorTxt: v || x.valorTxt } : x)))} />
        </div>
      ))}
      <button type="button" className="text-sm text-suave hover:text-tinta inline-flex items-center gap-1"
        onClick={() => setItens((xs) => [...xs, { descricao: '', categoriaId: null, valor: null, vencimento: xs[0]?.vencimento ?? aPartirDoComeco(inicial.itens[0].vencimento), diaInformado: true, valorTxt: '', cat: '' }])}><Plus size={14} /> Outra conta</button>
      <label className="block"><span className="rotulo">Quantos meses?</span>
        <select className="campo" value={vezes} onChange={(e) => setVezes(Number(e.target.value))}>
          <option value={0}>Todo mês, até eu desligar</option>
          {[...new Set([1, 2, 3, 4, 5, 6, 12, 24, ...(vezes ? [vezes] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? 'Só este mês' : `${n} meses (todo mês)`}</option>)}
        </select></label>
      {vezes > 1 && itens[0]?.vencimento && <p className="text-sm" role="status">São <b>{vezes} meses</b>: {primeiraEUltima(itens[0].vencimento, vezes)}.</p>}
      {vezes > 0 && itens.some((i) => i.valorTxt.trim()) && <label className="flex items-center gap-2 text-sm text-suave">É parcelado e já paguei algumas? Quantas?
        <input className="campo w-16 shrink-0 py-1.5" inputMode="numeric" aria-label="Parcelas já pagas" placeholder="0" value={jaPagas} onChange={(e) => setJaPagas(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>}
      {vezes > 0 && antes > 0 && <p className="text-sm" role="status">{vezes > 1 ? <>Parcelas <b>{antes + 1}/{antes + vezes}</b> até <b>{antes + vezes}/{antes + vezes}</b>.</> : <>Parcela <b>{antes + 1}/{antes + 1}</b>, a última.</>}</p>}
      {!vezes && itens.some((i) => i.valorTxt.trim()) && <ValeAte valor={ate} mudar={setAte} />}
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <Botoes salvando={salvando} confirmar={() => void confirmar()} cancelar={onCancelar} />
    </div>
  );
}

// check-in
const DIETAS: [Dieta, string][] = [['seguiu', 'Segui'], ['parcial', 'Parcial'], ['livre', 'Ref. livre'], ['nao', 'Não segui']];

export function CartaoCheckin({ inicial, uid, treinos, ficha, metaAgua, onPronto, onCancelar }: {
  inicial: PropostaCheckin; uid: string; treinos: string[]; ficha: string | null; metaAgua: number; onPronto: Pronto; onCancelar: () => void;
}) {
  const [p, setP] = useState(inicial);
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  const num = (v: string) => (v.trim() ? Math.round(Number(v.replace(',', '.'))) : null);
  const set = <K extends keyof PropostaCheckin>(k: K, v: PropostaCheckin[K]) => setP((x) => ({ ...x, [k]: v }));

  async function confirmar() {
    setErro('');
    if (!p.dia) return setErro('Confira a data (ex.: 22/12/2026).');
    if (p.treino && !p.treinoTipo?.trim()) return setErro('Qual treino?');
    setSalvando(true);
    try {
      const atual = await supabase.from('daily_checkins').select('*').eq('user_id', uid).eq('dia', p.dia).maybeSingle();
      if (atual.error) return setErro(mensagemErro(atual.error));
      const a = (atual.data ?? {}) as Record<string, unknown>;
      // só troca o que a mensagem disse; o resto do check-in do dia fica como estava
      const linha: Record<string, unknown> = { user_id: uid, dia: p.dia };
      if (p.treino !== null) {
        linha.treino = p.treino; linha.feriado = !p.treino && !!p.feriado; linha.treino_min = p.treino ? (p.treinoMin ?? a.treino_min ?? null) : null;
        linha.treino_tipo = p.treino ? p.treinoTipo!.trim() : null;
        linha.treino_kcal = p.treino ? (p.treinoKcal ?? a.treino_kcal ?? null) : null; linha.ficha = p.treino ? (a.ficha ?? ficha) : null;
      } else if (p.treinoKcal && a.treino) linha.treino_kcal = p.treinoKcal;
      if (p.cardios.length) {
        const antes = Array.isArray(a.cardios) ? (a.cardios as { tipo: string }[]).filter((c) => !p.cardios.some((n) => n.tipo === c.tipo)) : [];
        const cs = [...antes, ...p.cardios.map((c) => (c.kcal ? c : { tipo: c.tipo, minutos: c.minutos }))];
        linha.cardio = true; linha.cardios = cs; linha.cardio_tipo = cs[0].tipo;
      }
      if (p.dieta) linha.dieta = p.dieta;
      if (p.dietaKcal) linha.dieta_kcal = p.dietaKcal;
      if (Object.keys(linha).length > 2) {
        const { error } = await supabase.from('daily_checkins').upsert(linha, { onConflict: 'household_id,user_id,dia' });
        if (error) return setErro(mensagemErro(error));
      }
      let aguaTxt = '';
      if (p.agua !== null) {
        let ml = typeof p.agua === 'number' ? p.agua : 0;
        if (p.agua === 'tudo') {
          const { data, error } = await supabase.from('water_logs').select('ml').eq('user_id', uid).eq('dia', p.dia);
          if (error) return setErro(mensagemErro(error));
          ml = metaAgua - (data ?? []).reduce((t, x) => t + x.ml, 0);
        }
        if (ml > 0) {
          const { error } = await supabase.from('water_logs').insert({ dia: p.dia, ml: Math.min(ml, 5000) });
          if (error) return setErro(mensagemErro(error));
        }
        aguaTxt = p.agua === 'tudo' ? 'água da meta' : `${(ml / 1000).toLocaleString('pt-BR')} L de água`;
      }
      const partes = [
        p.treino === true ? `treino ${p.treinoTipo}${p.treinoMin ? ` ${p.treinoMin} min` : ''}${p.treinoKcal ? ` (${p.treinoKcal} kcal)` : ''}` : p.treino === false ? (p.feriado ? 'academia fechada' : 'sem treino') : '',
        ...p.cardios.map((c) => `${c.tipo} ${c.minutos} min${c.kcal ? ` (${c.kcal} kcal)` : ''}`),
        p.dieta ? `dieta: ${DIETAS.find((d) => d[0] === p.dieta)![1].toLowerCase()}` : '', p.dietaKcal ? `comeu ${p.dietaKcal} kcal` : '', aguaTxt,
      ].filter(Boolean);
      onPronto(`Pronto! Check-in de ${rotuloDia(p.dia).toLowerCase()}: ${partes.join(', ')}.`);
    } finally { setSalvando(false); }
  }

  return (
    <div className="card p-3.5 space-y-3 border-destaque/30">
      <label className="block"><span className="rotulo">Dia</span>
        <CampoData valor={p.dia} mudar={(v) => set('dia', v)} rotulo="Dia do check-in" /></label>
      <div>
        <span className="rotulo">Treino</span>
        <div className="grid grid-cols-2 gap-2">
          {([[true, false, 'Treinei'], [false, false, 'Não treinei'], [false, true, 'Academia fechada'], [null, false, 'Não mexer']] as const).map(([v, f, r]) => (
            <button key={r} type="button" onClick={() => setP((x) => ({ ...x, treino: v, feriado: f }))} className={`chip justify-center py-2 text-[13px] ${p.treino === v && !!p.feriado === f ? 'bg-destaque text-sobre' : 'bg-white/5 text-suave'}`}>{r}</button>
          ))}
        </div>
        {p.treino && (
          <div className="grid grid-cols-2 gap-2 mt-2">
            <input className="campo col-span-2" list="treinos-chat" value={p.treinoTipo ?? ''} onChange={(e) => set('treinoTipo', e.target.value)} placeholder="Qual treino?" aria-label="Qual treino" />
            <input className="campo" inputMode="numeric" value={p.treinoMin ?? ''} onChange={(e) => set('treinoMin', num(e.target.value) || undefined)} placeholder="min" aria-label="Minutos do treino" />
            <input className="campo" inputMode="numeric" value={p.treinoKcal ?? ''} onChange={(e) => set('treinoKcal', num(e.target.value))} placeholder="kcal" aria-label="Calorias do treino" />
            <datalist id="treinos-chat">{treinos.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        )}
      </div>
      {p.cardios.length > 0 && (
        <div className="space-y-2">
          <span className="rotulo">Cardio</span>
          {p.cardios.map((c, k) => (
            <div key={k} className="grid grid-cols-[1fr_4.5rem_4.5rem] gap-2 items-center">
              <span className="text-sm">{c.tipo}</span>
              <input className="campo" inputMode="numeric" value={c.minutos} aria-label={`Minutos de ${c.tipo}`}
                onChange={(e) => set('cardios', p.cardios.map((x, j) => (j === k ? { ...x, minutos: num(e.target.value) ?? 0 } : x)))} />
              <input className="campo" inputMode="numeric" placeholder="kcal" value={c.kcal ?? ''} aria-label={`Calorias de ${c.tipo}`}
                onChange={(e) => set('cardios', p.cardios.map((x, j) => (j === k ? { ...x, kcal: num(e.target.value) ?? undefined } : x)))} />
            </div>
          ))}
        </div>
      )}
      <div>
        <span className="rotulo">Alimentação</span>
        <div className="grid grid-cols-4 gap-1.5">
          {DIETAS.map(([v, r]) => (
            <button key={v} type="button" onClick={() => set('dieta', p.dieta === v ? null : v)} className={`chip justify-center py-2 px-1 text-[13px] ${p.dieta === v ? 'bg-destaque text-sobre' : 'bg-white/5 text-suave'}`}>{r}</button>
          ))}
        </div>
        <input className="campo mt-2" inputMode="numeric" placeholder="Calorias que comi (opcional)" value={p.dietaKcal ?? ''} onChange={(e) => set('dietaKcal', num(e.target.value))} aria-label="Calorias que comi" />
      </div>
      <div>
        <span className="rotulo">Água</span>
        <select className="campo" value={p.agua === null ? '' : p.agua === 'tudo' ? 'tudo' : String(p.agua)} aria-label="Água"
          onChange={(e) => set('agua', e.target.value === '' ? null : e.target.value === 'tudo' ? 'tudo' : Number(e.target.value))}>
          <option value="">Não mexer na água</option>
          <option value="tudo">Bebi toda a meta ({(metaAgua / 1000).toLocaleString('pt-BR')} L)</option>
          {typeof p.agua === 'number' && <option value={p.agua}>Somar {p.agua} ml</option>}
          {[250, 500, 1000].filter((v) => v !== p.agua).map((v) => <option key={v} value={v}>Somar {v} ml</option>)}
        </select>
      </div>
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <Botoes salvando={salvando} confirmar={() => void confirmar()} cancelar={onCancelar} />
    </div>
  );
}

// estudo
export function CartaoEstudo({ inicial, materias, onPronto, onCancelar }: {
  inicial: PropostaEstudo; materias: { id: string; nome: string }[]; onPronto: Pronto; onCancelar: () => void;
}) {
  const [materia, setMateria] = useState(inicial.materiaId ?? (inicial.materia ? 'nova' : ''));
  const [nova, setNova] = useState(inicial.materiaId ? '' : inicial.materia);
  const [min, setMin] = useState(inicial.minutos ? String(inicial.minutos) : '');
  const [dia, setDia] = useState(inicial.dia);
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    setErro('');
    if (!dia) return setErro('Confira a data (ex.: 22/12/2026).');
    const m = Number(min);
    if (!Number.isInteger(m) || m < 1 || m > 1440) return setErro('Quantos minutos? (1 a 1440)');
    if (!materia || (materia === 'nova' && !nova.trim())) return setErro('Qual matéria?');
    setSalvando(true);
    try {
      let id = materia, nome = materias.find((x) => x.id === materia)?.nome ?? '';
      if (materia === 'nova') {
        const r = await supabase.from('study_subjects').insert({ nome: nova.trim() }).select('id').single();
        if (r.error) return setErro(mensagemErro(r.error));
        id = r.data.id; nome = nova.trim();
      }
      const { error } = await supabase.from('study_sessions').insert({ materia_id: id, dia, minutos: m });
      if (error) return setErro(mensagemErro(error));
      onPronto(`Pronto! ${m} min de ${nome} em ${dataCurta(dia)}${materia === 'nova' ? ' (matéria nova criada em Estudos)' : ''}.`);
    } finally { setSalvando(false); }
  }

  return (
    <div className="card p-3.5 space-y-3 border-destaque/30">
      <label className="block"><span className="rotulo">Matéria</span>
        <select className="campo" value={materia} onChange={(e) => setMateria(e.target.value)} aria-label="Matéria">
          <option value="">Escolha…</option>
          {materias.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          <option value="nova">+ Matéria nova…</option>
        </select>
        {materia === 'nova' && <input className="campo mt-2" value={nova} onChange={(e) => setNova(e.target.value)} maxLength={60} placeholder="Nome da matéria" aria-label="Nome da matéria nova" />}
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
        <label className="block"><span className="rotulo">Minutos</span><input className="campo" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} aria-label="Minutos" /></label>
        <label className="block"><span className="rotulo">Dia</span><CampoData valor={dia} mudar={(v) => setDia(v)} rotulo="Dia do estudo" /></label>
      </div>
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <Botoes salvando={salvando} confirmar={() => void confirmar()} cancelar={onCancelar} />
    </div>
  );
}


// lembrete
export function CartaoLembrete({ inicial, onPronto, onCancelar }: { inicial: PropostaLembrete; onPronto: Pronto; onCancelar: () => void }) {
  const [titulo, setTitulo] = useState(inicial.titulo); const [dia, setDia] = useState(inicial.dia);
  const [anual, setAnual] = useState(inicial.anual); const [casal, setCasal] = useState(true);
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    setErro('');
    if (!titulo.trim()) return setErro('O que devo lembrar?');
    if (!dia) return setErro('Para que dia? (ex.: 15/01/2027)');
    setSalvando(true);
    const { error } = await supabase.from('agenda').insert({ tipo: anual ? 'data' : 'lembrete', titulo: titulo.trim(), dia, repete_anual: anual, compartilhado: casal });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    onPronto(`Pronto! "${titulo.trim()}" ficou para ${dataCurta(dia)}${anual ? ', todo ano' : ''}. Aparece no Início a partir de 20 dias antes.`);
  }
  return (
    <div className="card p-3.5 space-y-3 border-destaque/30">
      <label className="block"><span className="rotulo">Lembrar de</span><input className="campo" value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} /></label>
      <label className="block"><span className="rotulo">Dia</span><CampoData valor={dia} mudar={setDia} rotulo="Dia do lembrete" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-destaque size-5 shrink-0" checked={anual} onChange={(e) => setAnual(e.target.checked)} /> Repete todo ano</label>
      <ParaQuem casal={casal} mudar={setCasal} dicaMeu="Só eu edito; meu par vê." dicaCasal="Nós dois editamos." />
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <Botoes salvando={salvando} confirmar={() => void confirmar()} cancelar={onCancelar} />
    </div>
  );
}
