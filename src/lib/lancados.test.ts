import { describe, expect, it } from 'vitest';
import { entender, type CtxChat, type Pergunta } from './chat';
import { comprasComoGasto, periodoCurto, responderLancados, type CompraLancada, type ContaLancada, type DadosLancados, type TransacaoLancada } from './lancados';
import { responder } from './perguntas';
import type { Categoria } from './categorias';

const cat = (id: string, nome: string, pai_id: string | null = null): Categoria => ({ id, nome, tipo: 'despesa', ativa: true, pai_id });
const cats = [cat('ali', 'Alimentação'), cat('merc', 'Mercado', 'ali'), cat('tra', 'Transporte'), cat('comb', 'Combustível', 'tra')];
const HOJE = '2027-03-18'; // quinta-feira
const ctx: CtxChat = { hoje: HOJE, uid: 'joao', categorias: cats, membros: [{ id: 'joao', nome: 'Joao Lima' }, { id: 'ana', nome: 'Ana Lima' }], treinos: ['Peito'], cardios: ['Corrida'], materias: [] };

const em = (dia: string, h = 14, m = 32) => new Date(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8)), h, m).toISOString();
const compra = (x: Partial<CompraLancada> = {}): CompraLancada => ({ id: 'c1', user_id: 'joao', cartao_id: 'roxo', valor_total: '41.50', parcelas: 1, dia_compra: HOJE, categoria_id: 'comb', descricao: 'Gasolina', criado_em: em(HOJE), ...x });
const saida = (x: Partial<TransacaoLancada> = {}): TransacaoLancada => ({ id: 't1', user_id: 'joao', conta_id: 'banco', tipo: 'saida', valor: '-23.90', dia: HOJE, categoria_id: 'merc', descricao: 'Mercado', transferencia_id: null, criado_em: em(HOJE, 9, 5), ...x });
const conta = (x: Partial<ContaLancada> = {}): ContaLancada => ({ id: 'b1', user_id: 'joao', descricao: 'Luz', valor: '99.00', vencimento: '2027-04-10', status: 'pendente', categoria_id: null, criado_em: em('2027-03-02'), ...x });
const dados = (x: Partial<DadosLancados> = {}): DadosLancados => ({
  transacoes: [], compras: [], contas: [], pagas: new Set(), cats, nomesConta: new Map([['banco', 'Banco'], ['tia', 'Tia Rosa']]), nomesCartao: new Map([['roxo', 'Roxo']]),
  pessoasPix: new Map([['tia', 'Tia Rosa']]), membros: ctx.membros, uid: 'joao', hoje: HOJE, ...x,
});
const ler = (f: string, anterior: Pergunta | null = null): Pergunta => { const r = entender(f, { ...ctx, anterior }); if (r.tipo !== 'pergunta') throw new Error(`${f} virou ${r.tipo}`); return r.p; };
const perguntar = (f: string, d: Partial<DadosLancados> = {}) => responderLancados(ler(f), dados(d)).replace(/\u00a0/g, ' ');

describe('entende quem quer saber o que já lançou', () => {
  it.each([
    'Fiz 2 compras hoje, porém não lembro se lancei ou não', 'fiz duas compras hoje mas não lembro se lancei', 'lancei alguma compra hoje?', 'o que lancei hoje?', 'o que lancei hoje',
    'quais compras fiz hoje?', 'compras de hoje', 'o que comprei hoje?', 'tem alguma compra de hoje lançada?', 'me mostra os lançamentos de hoje', 'o que gastei hoje?', 'será que lancei as compras de hoje',
  ])('%s', (f) => expect(ler(f)).toMatchObject({ assunto: 'lancados', pessoa: 'casal', de: HOJE, ate: HOJE, busca: '', semPeriodo: false }));

  it('conta quantas a pessoa disse e acha o nome procurado', () => {
    expect(ler('Fiz 2 compras hoje, porém não lembro se lancei ou não').quantas).toBe(2);
    expect(ler('fiz três compras hoje, lancei?').quantas).toBe(3);
    expect(ler('já lancei o mercado hoje?')).toMatchObject({ busca: 'mercado', de: HOJE });
    expect(ler('não sei se lancei 50 da gasolina').busca).toBe('gasolina');
    expect(ler('lancei a conta de luz?')).toMatchObject({ busca: 'luz', semPeriodo: true });
  });
  it('dias que já passaram', () => {
    expect(ler('o que lancei ontem?')).toMatchObject({ de: '2027-03-17', ate: '2027-03-17' });
    expect(ler('quais compras fiz anteontem?').de).toBe('2027-03-16');
    expect(ler('o que lancei dia 20?').de).toBe('2027-02-20');
    expect(ler('o que lancei em 05/03?').de).toBe('2027-03-05');
    expect(ler('quais compras fiz no sábado?')).toMatchObject({ de: '2027-03-13', rotulo: 'no sábado (13/03)' });
    expect(ler('quais os lançamentos de fevereiro?')).toMatchObject({ de: '2027-02-01', ate: '2027-02-28' });
    expect(ler('últimas compras').semPeriodo).toBe(true);
  });
  it('em dezembro, janeiro é o que vem', () => {
    const r = entender('o que lancei para janeiro?', { ...ctx, hoje: '2026-12-24' });
    expect(r.tipo === 'pergunta' && r.p).toMatchObject({ assunto: 'lancados', de: '2027-01-01', ate: '2027-01-31' });
  });
  it('continua a conversa', () => {
    const q = ler('fiz 2 compras hoje, lancei?');
    expect(ler('e ontem?', q)).toMatchObject({ assunto: 'lancados', de: '2027-03-17', quantas: null });
    expect(ler('e a Ana?', q).pessoa).toBe('ana');
    expect(ler('e o mercado?', q)).toMatchObject({ assunto: 'lancados', busca: 'mercado' });
  });
  it('não atrapalha lançamento, ajuda nem rotina', () => {
    for (const f of ['lancei 50 no mercado', 'comprei pão 10 reais', 'comprei 2 camisas 80 no roxo', 'lança 2 compras hoje 50 e 30', 'compras do mercado 80']) expect(entender(f, ctx).tipo).toBe('lancamento');
    expect(entender('como lanço uma compra?', ctx)).toMatchObject({ tipo: 'conversa' });
    expect(entender('me lembra de comprar pão amanhã', ctx).tipo).toBe('lembrete');
    expect(ler('quanto gastei hoje?').assunto).toBe('gastos');
    expect(ler('quanto gastamos em compras esse mês?').assunto).toBe('gastos');
    expect(ler('quantos treinos fiz essa semana?').assunto).toBe('treinos');
  });
});

describe('responde item por item', () => {
  it('disse 2 e só tem 1: avisa que falta', () => {
    const r = perguntar('Fiz 2 compras hoje, porém não lembro se lancei ou não', { compras: [compra()] });
    expect(r).toContain('Achei 1 compra hoje:\n• Gasolina: R$ 41,50 no Roxo, crédito (lançada às 14:32)');
    expect(r).toContain('Você falou em 2, então falta 1.');
  });
  it('disse 2 e tem 2; disse 2 e tem 3; não tem nenhuma', () => {
    const f = 'fiz 2 compras hoje, lancei?';
    expect(perguntar(f, { compras: [compra()], transacoes: [saida()] })).toContain('São 2, o número que você falou: estão lançadas.');
    expect(perguntar(f, { compras: [compra(), compra({ id: 'c2' })], transacoes: [saida()] })).toContain('Você falou em 2 e aqui tem 3.');
    expect(perguntar(f)).toContain('Não achei nenhuma compra hoje. As 2 ainda faltam.');
  });
  it('compra do par aparece com o nome, mas não conta como minha', () => {
    const r = perguntar('fiz 2 compras hoje, lancei?', { compras: [compra(), compra({ id: 'c2', user_id: 'ana', descricao: 'Farmácia', valor_total: '12' })] });
    expect(r).toContain('Farmácia: R$ 12,00 no Roxo, crédito (lançada às 14:32, de Ana)');
    expect(r).toContain('falta 1');
  });
  it('compra dividida é uma só, com o valor somado', () => {
    const r = perguntar('fiz 1 compra hoje, lancei?', { transacoes: [saida({ id: 'a', divisao_id: 'd', valor: '-10' }), saida({ id: 'b', divisao_id: 'd', valor: '-15.50', descricao: 'Limpeza' })] });
    expect(r).toContain('Achei 1 compra hoje:'); expect(r).toContain('R$ 25,50'); expect(r).toContain('Então está lançada.');
  });
  it('conta paga, entrada e transferência não são compra', () => {
    const d = { transacoes: [saida({ descricao: 'Luz' }), saida({ id: 't2', tipo: 'entrada', valor: '70', descricao: 'Venda' }), saida({ id: 't3', tipo: 'transferencia', valor: '-30', transferencia_id: 'x' }), saida({ id: 't4', tipo: 'transferencia', valor: '30', transferencia_id: 'x', conta_id: 'tia', descricao: 'Presente' })], pagas: new Set(['t1']) };
    const c = perguntar('lancei alguma compra hoje?', d);
    expect(c).toContain('Achei 1 compra hoje:\n• Pix para Tia Rosa: R$ 30,00 Presente'); expect(c).not.toContain('Luz');
    const t = perguntar('o que lancei hoje?', d);
    expect(t).toContain('Achei 3 lançamentos hoje'); expect(t).toContain('Venda: +R$ 70,00'); expect(t).toContain('Luz: R$ 23,90 conta paga');
  });
  it('digitada hoje com outra data também aparece, e diz a data', () => {
    const d = { compras: [compra({ dia_compra: '2027-03-15' })] };
    expect(perguntar('o que lancei hoje?', d)).toContain('com a data 15/03');
    expect(perguntar('o que comprei hoje?', d)).toContain('Não achei nenhuma compra hoje.');
  });
  it('avisa quando parece repetida', () => expect(perguntar('compras de hoje', { compras: [compra(), compra({ id: 'c2' })] })).toContain('aparece mais de uma vez no mesmo dia'));
  it('procura pelo nome, em outra data e nas contas a pagar', () => {
    expect(perguntar('já lancei a gasolina hoje?', { compras: [compra()] })).toContain('Sim, está lançado hoje:');
    const r = perguntar('já lancei a gasolina hoje?', { compras: [compra({ dia_compra: '2027-03-10', criado_em: em('2027-03-10') })], transacoes: [saida()] });
    expect(r).toContain('Não achei "gasolina" hoje.'); expect(r).toContain('Mas tem em outra data:'); expect(r).toContain('(10/03)'); expect(r).toContain('O que está lançado hoje:\n• Mercado');
    const l = perguntar('lancei a conta de luz?', { contas: [conta(), conta({ id: 'b2', vencimento: '2027-05-10' })] });
    expect(l).toContain('Luz: R$ 99,00, 2 vezes, a primeira vence 10/04');
  });
  it('conta criada hoje entra; a que o app cria sozinho, não', () => {
    const r = perguntar('o que lancei hoje?', { contas: [conta({ criado_em: em(HOJE) }), conta({ id: 'b2', descricao: 'Internet', criado_em: em(HOJE), cobranca_de: 'x' })] });
    expect(r).toContain('Luz'); expect(r).not.toContain('Internet');
  });
});

describe('quanto gastei num dia', () => {
  it('conta a compra no cartão pelo dia dela', () => {
    expect(periodoCurto(HOJE, HOJE)).toBe(true);
    expect(periodoCurto('2027-03-01', '2027-03-31')).toBe(false);
    expect(periodoCurto('2027-01-01', '2027-12-31')).toBe(false);
    const r = responder(ler('quanto gastei hoje?'), { lancs: [], parcelas: comprasComoGasto([compra({ parcelas: 3 })]), curto: true, cats, pessoasPix: new Map(), membros: ctx.membros, uid: 'joao' }).replace(/\u00a0/g, ' ');
    expect(r).toContain('Você gastou R$ 41,50 hoje'); expect(r).toContain('Compra no crédito entra inteira');
  });
});
