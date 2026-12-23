import { centavos, type Centavos } from './dinheiro';

export interface Lancamento {
  id: string; user_id: string; conta_id: string; tipo: 'entrada' | 'saida' | 'transferencia' | 'ajuste' | 'fatura';
  valor: number | string; dia: string; categoria_id: string | null; descricao: string;
  transferencia_id: string | null; estornado_em: string | null; responsavel_id?: string; divisao_id?: string | null;
  parcela?: string; // "5/6"
  conta?: 'paga' | 'pendente'; // só nas linhas que representam uma conta (lib/custo.ts)
}
export interface Pessoa { conta_id: string; nome: string; ativa: boolean; recebido: number | string }
export interface Saldo { conta_id: string; user_id: string; nome: string; tipo: string; ativa: boolean; saldo: number | string; compartilhada?: boolean }
export interface ContaPagar { id: string; user_id: string; descricao: string; valor: number | string; vencimento: string; status: 'pendente' | 'paga' | 'cancelada'; categoria_id: string | null; compartilhada?: boolean; pago_sem_conta?: boolean; responsavel_id?: string; variavel?: boolean; cobranca_de?: string | null; pago_por?: string | null; parcela?: number | null; parcelas?: number | null }

/** "5/6"; à vista ou fixa de todo mês, vazio. */
export const nDeN = (n?: number | null, total?: number | null) => (n && total && total > 1 ? `${n}/${total}` : '');

export interface ParcelaMes { valor: number | string; numero?: number; card_purchases: { parcelas?: number; categoria_id: string | null; estornado_em: string | null; user_id: string; descricao: string; responsavel_id?: string } | null }

/** Entradas e saídas do período. Transferências, ajustes e PAGAMENTO DE FATURA não são receita/despesa;
 *  a despesa do cartão é a parcela do mês (assim compra + fatura não contam duas vezes). Estornados não contam.
 *  Pix para uma PESSOA (conta que só recebe) é dinheiro saindo do casal: conta como saída e também em `pix`. */
export function resumo(ls: Lancamento[], parcelas: ParcelaMes[] = [], pessoas: ReadonlySet<string> = new Set()): { entradas: Centavos; saidas: Centavos; economia: Centavos; pix: Centavos } {
  let entradas = 0, saidas = 0, pix = 0;
  for (const p of parcelas) if (p.card_purchases && !p.card_purchases.estornado_em) saidas += centavos(p.valor);
  for (const l of ls) {
    if (l.estornado_em) continue;
    if (l.tipo === 'entrada') entradas += centavos(l.valor);
    else if (l.tipo === 'saida') saidas += -centavos(l.valor);
    else if (ehPixPessoa(l, pessoas)) pix += centavos(l.valor);
  }
  saidas += pix;
  return { entradas, saidas, economia: entradas - saidas, pix };
}

/** perna que chegou na conta de uma pessoa (mãe, presente...) */
export function ehPixPessoa(l: Lancamento, pessoas: ReadonlySet<string>) {
  return l.tipo === 'transferencia' && !l.estornado_em && centavos(l.valor) > 0 && pessoas.has(l.conta_id);
}

export function porCategoria(ls: Lancamento[], parcelas: ParcelaMes[] = []): Map<string | null, Centavos> {
  const m = new Map<string | null, Centavos>();
  for (const p of parcelas) if (p.card_purchases && !p.card_purchases.estornado_em) m.set(p.card_purchases.categoria_id, (m.get(p.card_purchases.categoria_id) ?? 0) + centavos(p.valor));
  for (const l of ls) if (!l.estornado_em && l.tipo === 'saida') m.set(l.categoria_id, (m.get(l.categoria_id) ?? 0) - centavos(l.valor));
  return m;
}

/** Quanto entrou e saiu por responsável (quem recebeu / quem pagou). Mesmas regras do resumo. */
export function porResponsavel(ls: Lancamento[], parcelas: ParcelaMes[] = []): Map<string, { entradas: Centavos; saidas: Centavos }> {
  const m = new Map<string, { entradas: Centavos; saidas: Centavos }>();
  const pegar = (id: string) => { let x = m.get(id); if (!x) { x = { entradas: 0, saidas: 0 }; m.set(id, x); } return x; };
  for (const p of parcelas) {
    const c = p.card_purchases;
    if (c && !c.estornado_em) pegar(c.responsavel_id ?? c.user_id).saidas += centavos(p.valor);
  }
  for (const l of ls) {
    if (l.estornado_em) continue;
    if (l.tipo === 'entrada') pegar(l.responsavel_id ?? l.user_id).entradas += centavos(l.valor);
    else if (l.tipo === 'saida') pegar(l.responsavel_id ?? l.user_id).saidas += -centavos(l.valor);
  }
  return m;
}

export function somaSaldos(ss: Saldo[], userId?: string): Centavos {
  return ss.filter((s) => !userId || s.user_id === userId).reduce((t, s) => t + centavos(s.saldo), 0);
}

export type SituacaoConta = 'paga' | 'cancelada' | 'atrasada' | 'vence-logo' | 'pendente';
export function situacao(c: Pick<ContaPagar, 'status' | 'vencimento'>, hoje: string, diasAviso = 5): SituacaoConta {
  if (c.status !== 'pendente') return c.status;
  if (c.vencimento < hoje) return 'atrasada';
  const [a, m, d] = hoje.split('-').map(Number);
  const lim = new Date(a, m - 1, d + diasAviso);
  const limIso = `${lim.getFullYear()}-${String(lim.getMonth() + 1).padStart(2, '0')}-${String(lim.getDate()).padStart(2, '0')}`;
  return c.vencimento <= limIso ? 'vence-logo' : 'pendente';
}
