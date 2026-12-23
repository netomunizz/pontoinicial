import { useEffect, useRef, useState } from 'react';
import { arvore, nomeCompleto, nomeFornecedor, valorVigente, type Categoria } from '../lib/categorias';
import { normalizar } from '../lib/assistente';
import { supabase } from '../lib/supabase';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';

/** Categoria com pesquisa: toca no campo, digita "lan" e aparece Lazer › Lanche. Agrupada como Moradia (geral), Água, Luz… */
export function SeletorCategoria({ cats, tipo, valor, mudar, className = 'campo', semCategoria = 'Sem categoria', rotulo }: {
  cats: Categoria[]; tipo: Categoria['tipo']; valor: string; mudar: (id: string) => void; className?: string; semCategoria?: string; rotulo?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent | TouchEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAberto(false); } };
    document.addEventListener('mousedown', fora); document.addEventListener('touchstart', fora); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('touchstart', fora); document.removeEventListener('keydown', esc, true); };
  }, [aberto]);
  const grupos = arvore(cats, tipo);
  const n = normalizar(busca.trim());
  const bate = (nome: string) => !n || normalizar(nome).includes(n);
  const filtrados = grupos
    .map(({ grupo, subs }) => ({ grupo, subs: bate(grupo.nome) ? subs : subs.filter((x) => bate(x.nome)), mostraGrupo: bate(grupo.nome) || subs.some((x) => bate(x.nome)) }))
    .filter((g) => g.mostraGrupo);
  const atual = valor ? nomeCompleto(cats, valor) : semCategoria;
  const escolher = (id: string) => { mudar(id); setAberto(false); setBusca(''); };
  const primeiro = filtrados[0] ? (filtrados[0].subs.find((x) => bate(x.nome)) ?? filtrados[0].grupo) : null;
  return (
    <div className="relative" ref={caixa}>
      <button type="button" className={`${className} text-left leading-snug break-words`} aria-label={rotulo ?? 'Categoria'} aria-haspopup="listbox" aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}>{atual}</button>
      {aberto && (
        <div className="fixed inset-x-3 bottom-24 z-[60] sm:absolute sm:inset-x-0 sm:bottom-auto sm:mt-1 sm:min-w-[15rem] rounded-2xl border border-white/15 bg-cartao shadow-2xl p-2">
          <input className="campo py-1.5" autoFocus placeholder="Pesquisar categoria…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Pesquisar categoria"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (primeiro) escolher(primeiro.id); } }} />
          <ul className="max-h-64 overflow-y-auto mt-2 text-sm" role="listbox">
            {!n && <li><button type="button" role="option" aria-selected={!valor} className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/5 text-suave" onClick={() => escolher('')}>{semCategoria}</button></li>}
            {filtrados.map(({ grupo, subs }) => (
              <li key={grupo.id}>
                <button type="button" role="option" aria-selected={valor === grupo.id} onClick={() => escolher(grupo.id)}
                  className={`w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/5 font-semibold ${valor === grupo.id ? 'text-destaque' : ''}`}>{grupo.nome}{subs.length ? <span className="text-suave font-normal"> (geral)</span> : null}</button>
                {subs.map((x) => (
                  <button key={x.id} type="button" role="option" aria-selected={valor === x.id} onClick={() => escolher(x.id)}
                    className={`w-full text-left pl-5 pr-2 py-1.5 rounded-lg hover:bg-white/5 ${valor === x.id ? 'text-destaque' : ''}`}>{x.nome}</button>
                ))}
              </li>
            ))}
            {!filtrados.length && <li className="px-2 py-2 text-suave">Nenhuma categoria com "{busca}". Crie em Cadastros › Categorias.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Fornecedores da categoria escolhida: um toque preenche o nome e o valor. Some quando não há nenhum. */
export function EscolheFornecedor({ cats, cat, desc, usar }: { cats: Categoria[]; cat: string; desc: string; usar: (desc: string, valor: string) => void }) {
  const c = cats.find((x) => x.id === cat);
  if (!c?.fornecedores?.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pt-2" role="group" aria-label="Fornecedor">
      {c.fornecedores.map((f) => {
        const v = valorVigente(c, f), marcado = desc === nomeFornecedor(c, f);
        return (
          <button key={f.id} type="button" aria-pressed={marcado} onClick={() => usar(nomeFornecedor(c, f), v ? (centavos(v) / 100).toFixed(2).replace('.', ',') : '')}
            className={`rounded-full border px-3.5 py-2 text-sm text-left break-words max-w-full ${marcado ? 'border-destaque bg-destaque-suave' : 'border-white/10 text-suave'}`}>{f.nome}{v ? ` · ${brl(centavos(v))}` : ''}</button>
        );
      })}
    </div>
  );
}

/** "Quem pagou?" / "Quem recebeu?": escolhe uma pessoa do casal. Some quando só há uma pessoa. */
export function Responsavel({ membros, valor, mudar, pergunta = 'Quem pagou?' }: {
  membros: { id: string; nome: string }[]; valor: string; mudar: (id: string) => void; pergunta?: string;
}) {
  if (membros.length < 2) return null;
  return (
    <div>
      <span className="rotulo">{pergunta}</span>
      <div className="flex gap-2">
        {membros.map((m) => (
          <button type="button" key={m.id} onClick={() => mudar(m.id)}
            className={`flex-1 rounded-full border px-4 py-2 text-sm font-medium transition ${valor === m.id ? 'border-destaque bg-destaque-suave text-tinta' : 'border-white/10 bg-black/20 text-suave hover:border-white/25'}`}>
            {m.nome}
          </button>
        ))}
      </div>
    </div>
  );
}

type Resposta = { data?: unknown; error: unknown };

/** Cria e devolve o id do que foi criado (serve para o Desfazer). */
export async function criarComId(criar: () => PromiseLike<Resposta>): Promise<{ error: unknown; id?: string }> {
  const r = await criar();
  return { error: r.error, id: typeof r.data === 'string' ? r.data : undefined };
}

/** Conta de valor variável (água, luz): pergunta o valor real antes de pagar. Devolve false se a pessoa desistiu. */
export async function confirmarValorVariavel(c: { id: string; descricao: string; variavel?: boolean }): Promise<{ error: unknown } | null> {
  if (!c.variavel) return { error: null };
  const txt = prompt(`Qual foi o valor de "${c.descricao}" deste mês? (ex.: 187,30)`);
  if (txt === null) return null;
  const v = lerValorDigitado(txt);
  if (!v || v <= 0) return { error: { message: 'Valor inválido.' } };
  return await supabase.rpc('ajustar_valor_conta', { p_bill: c.id, p_valor: paraDecimal(v) });
}
