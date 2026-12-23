import { describe, expect, it } from 'vitest';
import { itensAPagar, doPeriodo, somaPendente, type FaturaCartao } from './apagar';
import { comContas, custoDoPeriodo } from './custo';
import { resumo, type ContaPagar, type Lancamento, type ParcelaMes } from './financas';

const conta = (id: string, valor: number, vencimento: string, x: Partial<ContaPagar> = {}): ContaPagar => ({ id, user_id: 'eu', responsavel_id: 'eu', descricao: id, valor, vencimento, status: 'pendente', categoria_id: null, ...x });
const lanc = (id: string, tipo: Lancamento['tipo'], valor: number, dia: string, x: Partial<Lancamento> = {}): Lancamento => ({ id, user_id: 'eu', conta_id: 'k', tipo, valor, dia, categoria_id: null, descricao: id, transferencia_id: null, estornado_em: null, ...x });
const fat = (cartao_id: string, competencia: string, total: number, pago = 0): FaturaCartao => ({ cartao_id, competencia, total, pago, restante: total - pago });
const cartoes = ['a', 'b', 'c'].map((x) => ({ cartao_id: x, nome: x, user_id: 'eu', dia_vencimento: 10 }));
const parc = (valor: number): ParcelaMes => ({ valor, card_purchases: { categoria_id: null, estornado_em: null, user_id: 'eu', descricao: 'x' } });
const jan = ['2027-01-01', '2027-01-31'] as const, hoje = '2026-12-22', vazio = new Map<string, string>(), ninguem = new Set<string>();

// 650,60 no cartão + 1.138,15 em contas; 90,00 só em fevereiro
const faturas = [fat('a', '2027-01-01', 200.10), fat('b', '2027-01-01', 150.20), fat('c', '2027-01-01', 300.30), fat('c', '2027-02-01', 90)];
const contas = [100, 55.45, 60, 800, 20.9, 30.9, 70.9].map((v, i) => conta(`c${i}`, v, '2027-01-10'));
const parcelas = [parc(200.10), parc(150.20), parc(300.30)];

describe('quanto o mês custa', () => {
  it('cartão + contas dá o mesmo número de Contas a pagar; fevereiro fica de fora', () => {
    const itens = itensAPagar(contas, faturas, cartoes), c = custoDoPeriodo(itens, [], vazio, ninguem, ...jan, hoje);
    expect([c.cartoes, c.contas, c.total, c.falta, c.pago]).toEqual([65060, 113815, 178875, 178875, 0]);
    expect(c.falta + c.atrasadas).toBe(somaPendente(doPeriodo(itens, ...jan, hoje)));
  });
  it('pagar não muda o custo: só passa de "falta" para "já pago" (com conta, adiantado ou por fora)', () => {
    const pagas = [conta('c0', 100, '2027-01-10', { status: 'paga' }), conta('c1', 55.45, '2027-01-10', { status: 'paga', pago_sem_conta: true }), ...contas.slice(2)];
    const fs = [fat('a', '2027-01-01', 200.10, 200.10), ...faturas.slice(1)];
    // c0 foi paga em dezembro; a fatura também gera saída, que não é gasto de novo
    const ls = [lanc('t0', 'saida', -100, '2026-12-22'), lanc('t1', 'fatura', -200.10, '2027-01-02')], lig = new Map([['t0', 'c0']]);
    const c = custoDoPeriodo(itensAPagar(pagas, fs, cartoes), ls, lig, ninguem, ...jan, hoje);
    expect(c.total).toBe(178875);
    expect(c.pago).toBe(10000 + 5545 + 20010);
    expect(c.pago + c.falta).toBe(c.total);
  });
  it('à vista e Pix para pessoa entram; estorno, ajuste, conta de outro mês e Pix entre contas não', () => {
    const ls = [lanc('m', 'saida', -50, '2027-01-05'), lanc('x', 'saida', -9, '2027-01-05', { estornado_em: 'x' }), lanc('aj', 'ajuste', -7, '2027-01-05'), lanc('dez', 'saida', -80, '2027-01-03'),
      lanc('p1', 'transferencia', -30, '2027-01-06', { transferencia_id: 't' }), lanc('p2', 'transferencia', 30, '2027-01-06', { transferencia_id: 't', conta_id: 'mae' }), lanc('q', 'transferencia', 40, '2027-01-06', { conta_id: 'k2' })];
    const c = custoDoPeriodo(itensAPagar(contas, faturas, cartoes), ls, new Map([['dez', 'conta-de-dezembro']]), new Set(['mae']), ...jan, hoje);
    expect(c.outros).toBe(8000);
  });
  it('relatórios somam o mesmo que Início e Finanças', () => {
    const ls = [lanc('m', 'saida', -50, '2027-01-05'), lanc('t0', 'saida', -100, '2027-01-09')], lig = new Map([['t0', 'c0']]);
    const cs = [conta('c0', 100, '2027-01-10', { status: 'paga' }), ...contas.slice(1)];
    expect(resumo(comContas(ls, cs, lig), parcelas).saidas).toBe(custoDoPeriodo(itensAPagar(cs, faturas, cartoes), ls, lig, ninguem, ...jan, hoje).total);
  });
  it('valor a confirmar não entra na soma, mas é avisado; atrasada de antes fica separada', () => {
    const c = custoDoPeriodo(itensAPagar([conta('agua', 1, '2027-01-05', { variavel: true }), conta('velha', 10, '2026-11-05')], [], cartoes), [], vazio, ninguem, ...jan, hoje);
    expect([c.total, c.aConfirmar, c.atrasadas]).toEqual([0, 1, 1000]);
  });
  it('o gasto é de quem pagou; enquanto não paga, é do responsável', () => {
    const [a, b] = comContas([], [conta('a', 1, '2027-01-05', { status: 'paga', pago_por: 'par' }), conta('b', 1, '2027-01-05')], vazio);
    expect([a.responsavel_id, b.responsavel_id]).toEqual(['par', 'eu']);
  });
});
