// Contas a pagar em texto (WhatsApp) e em linhas (PDF).
import { brl } from './dinheiro';
import type { ItemPagar } from './apagar';
import { resumoPagar } from './gruposPagar';

const dm = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');
const porData = (a: ItemPagar, b: ItemPagar) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao);

export interface LinhaConta { dia: string; descricao: string; valor: string; situacao: 'atrasada' | 'a pagar' | 'paga' }

export function linhasContas(itens: ItemPagar[], hoje: string): LinhaConta[] {
  return [...itens].sort(porData).map((i) => ({
    dia: dm(i.vencimento),
    descricao: i.parcela ? `${i.descricao} (${i.parcela})` : i.descricao,
    valor: i.variavel ? 'a confirmar' : brl(i.valor),
    situacao: i.status === 'paga' ? 'paga' : i.vencimento < hoje ? 'atrasada' : 'a pagar',
  }));
}

export function textoContas(itens: ItemPagar[], de: string, hoje: string, titulo: string): string {
  const r = resumoPagar(itens, de);
  const linhas = linhasContas(itens, hoje);
  const bloco = (nome: string, s: LinhaConta['situacao']) => {
    const l = linhas.filter((x) => x.situacao === s);
    return l.length ? ['', `*${nome}*`, ...l.map((x) => `• ${x.dia} ${x.descricao}: ${x.valor}`)] : [];
  };
  return [
    `*Contas a pagar – ${titulo}*`,
    `Falta pagar: ${brl(r.falta)} · Já pago: ${brl(r.pago)}`,
    ...(r.atrasado ? [`Atrasado de antes: ${brl(r.atrasado)}`] : []),
    ...bloco('Atrasadas', 'atrasada'), ...bloco('A pagar', 'a pagar'), ...bloco('Já pagas', 'paga'),
  ].join('\n');
}
