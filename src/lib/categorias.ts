// Categorias em dois níveis: grupo (Moradia) › subcategoria (Água).
// Relatórios somam pelo grupo; o detalhe fica na subcategoria.
import { centavos } from './dinheiro';
import { isoLocal } from './datas';

export interface Fornecedor { id: string; nome: string; valor_fixo: number | string | null; dia_vencimento: number | null; valor_ate?: string | null }
export interface Categoria { id: string; tipo: 'receita' | 'despesa'; nome: string; ativa: boolean; pai_id: string | null; valor_fixo?: number | string | null; dia_vencimento?: number | null; valor_ate?: string | null; fornecedores?: Fornecedor[] | null }

export const CAMPOS_CATEGORIA = 'id,tipo,nome,ativa,pai_id,valor_fixo,dia_vencimento,valor_ate,fornecedores(id,nome,valor_fixo,dia_vencimento,valor_ate)';

const emTexto = (v: number | string | null | undefined) => (v ? (centavos(v) / 100).toFixed(2).replace('.', ',') : '');
const achar = (cats: Categoria[], id: string | null | undefined) => cats.find((x) => x.id === id);

/** "Internet – FBNet" */
export const nomeFornecedor = (c: Categoria, f: Fornecedor) => `${c.nome} – ${f.nome}`;

/** Fornecedor citado no texto; se a categoria só tem um, é ele. */
export function fornecedorDoTexto(cats: Categoria[], id: string | null | undefined, texto: string): Fornecedor | null {
  const fs = achar(cats, id)?.fornecedores ?? [];
  const t = ` ${plano(texto)} `;
  return fs.find((f) => t.includes(` ${plano(f.nome)} `)) ?? (fs.length === 1 ? fs[0] : null);
}
const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Valor preso que ainda vale hoje: o do fornecedor manda; passou do prazo, não vale mais. */
export function valorVigente(c: Categoria | undefined, f?: Fornecedor | null, hoje = isoLocal()): number | string | null {
  const dono = f?.valor_fixo ? f : c;
  return dono?.valor_fixo && !(dono.valor_ate && dono.valor_ate < hoje) ? dono.valor_fixo : null;
}

/** "jun/2027" */
export const mesCurto = (dia: string) => `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(dia.slice(5, 7)) - 1]}/${dia.slice(0, 4)}`;

export interface ValorVencido { tabela: 'categories' | 'fornecedores'; id: string; nome: string; valor: number | string; ate: string }
/** Valores cujo prazo já acabou: o app pergunta o novo. */
export function valoresVencidos(cats: Categoria[], hoje: string): ValorVencido[] {
  return cats.filter((c) => c.ativa).flatMap((c) => [
    ...(c.valor_fixo && c.valor_ate && c.valor_ate < hoje ? [{ tabela: 'categories' as const, id: c.id, nome: c.nome, valor: c.valor_fixo, ate: c.valor_ate }] : []),
    ...(c.fornecedores ?? []).filter((f) => f.valor_fixo && f.valor_ate && f.valor_ate < hoje).map((f) => ({ tabela: 'fornecedores' as const, id: f.id, nome: nomeFornecedor(c, f), valor: f.valor_fixo!, ate: f.valor_ate! })),
  ]);
}

/** Valor preso, como se digita na tela ("119,90"): do fornecedor ou, na falta, da categoria. */
export function fixoTexto(cats: Categoria[], id: string | null | undefined, texto = ''): string {
  return emTexto(valorVigente(achar(cats, id), fornecedorDoTexto(cats, id, texto)));
}

/** Trocou a categoria: preenche o valor fixo, sem mexer no que a pessoa digitou. */
export function trocarValor(cats: Categoria[], antes: string, depois: string, valor: string, texto = ''): string {
  const c = achar(cats, antes);
  const autos = [c?.valor_fixo, ...(c?.fornecedores ?? []).map((f) => f.valor_fixo)].map(emTexto);
  return !valor.trim() || autos.includes(valor) ? fixoTexto(cats, depois, texto) : valor;
}

/** Trocou a categoria: se só há um fornecedor, a descrição vira "Internet – FBNet" (sem mexer no que foi digitado). */
export function trocarDescricao(cats: Categoria[], antes: string, depois: string, desc: string): string {
  const a = achar(cats, antes), c = achar(cats, depois);
  if (desc.trim() && !(a?.fornecedores ?? []).some((f) => nomeFornecedor(a!, f) === desc)) return desc;
  return c?.fornecedores?.length === 1 ? nomeFornecedor(c, c.fornecedores[0]) : '';
}

/** "Moradia › Água" (ou só "Moradia" para o grupo). */
export function nomeCompleto(cats: Categoria[], id: string | null | undefined): string {
  const c = cats.find((x) => x.id === id);
  if (!c) return '';
  const pai = c.pai_id ? cats.find((x) => x.id === c.pai_id) : undefined;
  return pai ? `${pai.nome} › ${c.nome}` : c.nome;
}

/** Nome do grupo da categoria (o próprio nome se ela já é um grupo). */
export function nomeGrupo(cats: Categoria[], id: string | null | undefined): string {
  const c = cats.find((x) => x.id === id);
  if (!c) return '';
  return (c.pai_id ? cats.find((x) => x.id === c.pai_id)?.nome : undefined) ?? c.nome;
}

/** Grupos de um tipo, cada um com as subcategorias ativas, em ordem alfabética ("Outros" por último). */
export function arvore(cats: Categoria[], tipo: Categoria['tipo'], incluirInativas = false) {
  const ok = (c: Categoria) => c.tipo === tipo && (incluirInativas || c.ativa);
  const ordem = (a: Categoria, b: Categoria) =>
    (a.nome === 'Outros' ? 1 : 0) - (b.nome === 'Outros' ? 1 : 0) || a.nome.localeCompare(b.nome, 'pt-BR');
  return cats.filter((c) => ok(c) && !c.pai_id).sort(ordem)
    .map((g) => ({ grupo: g, subs: cats.filter((c) => ok(c) && c.pai_id === g.id).sort(ordem) }));
}
