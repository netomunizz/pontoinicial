import { describe, expect, it } from 'vitest';
import { entender, type CtxChat, type Pergunta } from './chat';
import { ehRotina, metaNoDia, responderRotina, type DadosRotina } from './rotina';

const ctx: CtxChat = {
  hoje: '2026-12-22', uid: 'joao',
  categorias: [{ id: 'lazer', nome: 'Lazer', tipo: 'despesa' }],
  membros: [{ id: 'joao', nome: 'Joao Lima' }, { id: 'ana', nome: 'Ana Lima' }],
  treinos: [], cardios: ['Corrida'], materias: [],
};
const p = (t: string, anterior: Pergunta | null = null) => { const r = entender(t, { ...ctx, anterior }); return r.tipo === 'pergunta' ? r.p : null; };
const membros = [{ id: 'joao', nome: 'Joao Lima', meta_agua_ml: 2000, meta_treinos_semana: 4, peso_meta: 80 }, { id: 'ana', nome: 'Ana Lima', meta_agua_ml: 1500 }];
const dizer = (t: string, d: Partial<DadosRotina>) => { const q = p(t)!; if (!ehRotina(q)) throw new Error(q.assunto); return responderRotina(q, { hoje: ctx.hoje, uid: 'joao', membros, ...d }).replace(/\u00a0/g, ' '); };

describe('perguntas de rotina', () => {
  it.each([
    ['quantos treinos eu fiz essa semana?', 'treinos', 'joao'], ['quanto a Ana estudou esse mês?', 'estudos', 'ana'],
    ['quanto treinamos esse mês?', 'treinos', 'casal'], ['quanta água eu bebi hoje?', 'agua', 'joao'], ['qual meu peso?', 'peso', 'joao'],
    ['quantas calorias gastei essa semana?', 'calorias', 'joao'], ['quanto temos na conta?', 'saldo', 'casal'], ['quanto eu devo no cartão?', 'cartoes', 'casal'],
    ['o que vence essa semana?', 'vencer', 'casal'], ['gastamos mais que mês passado?', 'comparar', 'casal'],
    // continuam sendo dinheiro
    ['quanto gastei com água?', 'gastos', 'joao'], ['quanto eu paguei de academia?', 'pagamentos', 'joao'], ['quanto gastei em treino?', 'gastos', 'joao'],
  ])('%s', (t, assunto, pessoa) => expect(p(t)).toMatchObject({ assunto, pessoa }));

  it('o que vence olha para a frente', () => {
    expect(p('o que vence essa semana?')).toMatchObject({ de: '2026-12-22', ate: '2026-12-27' });
    expect(p('o que vence mês que vem?')).toMatchObject({ de: '2027-01-01', ate: '2027-01-31' });
    expect(p('quais contas a pagar?')).toMatchObject({ ate: '2027-01-06' });
  });
});

describe('continuar a conversa', () => {
  const q = p('quanto eu gastei esse mês?')!;
  it('troca só o que foi dito', () => {
    expect(p('e mês passado?', q)).toMatchObject({ assunto: 'gastos', pessoa: 'joao', de: '2026-11-01' });
    expect(p('e a Ana?', q)).toMatchObject({ assunto: 'gastos', pessoa: 'ana', de: '2026-12-01' });
    expect(p('e com lazer', q)).toMatchObject({ assunto: 'gastos', categoriaId: 'lazer' });
    expect(p('e nós dois em novembro?', p('quantos treinos eu fiz?')!)).toMatchObject({ assunto: 'treinos', pessoa: 'casal', de: '2026-11-01' });
  });
  it('lançamento não é confundido com continuação', () => {
    expect(entender('e mercado 50', { ...ctx, anterior: q }).tipo).toBe('lancamento');
    expect(entender('e a Ana', ctx).tipo).toBe('naoEntendi');
  });
});

describe('respostas', () => {
  const c = (dia: string, x = {}) => ({ user_id: 'joao', dia, treino: true, treino_tipo: 'Peito', cardio: false, cardios: [], ...x });
  it('treinos com meta', () => {
    expect(dizer('quantos treinos fiz essa semana?', { checkins: [c('2026-12-21'), c('2026-12-22'), c('2026-12-20')] })).toBe('Nesta semana:\n• Você: 2 treinos, Peito (2). Faltam 2 treinos para a meta.');
  });
  it('água, peso, saldo e vencimentos', () => {
    expect(dizer('quanta água bebi hoje?', { agua: [{ user_id: 'joao', dia: '2026-12-22', ml: 1250 }] })).toContain('1,25 L de 2 L');
    expect(dizer('qual meu peso?', { pesos: [{ user_id: 'joao', dia: '2026-11-20', peso_kg: 90 }, { user_id: 'joao', dia: '2026-12-20', peso_kg: '88.5' }] })).toContain('88,5 kg em 20/12, 1,5 kg a menos que em 20/11. Faltam 8,5 kg');
    expect(dizer('qual o saldo?', { saldos: [{ conta_id: 'a', user_id: 'joao', nome: 'Banco', tipo: 'corrente', ativa: true, saldo: '10.50' }] })).toContain('R$ 10,50');
    const conta = (vencimento: string, x = {}) => ({ id: vencimento, user_id: 'joao', descricao: 'Luz', valor: 100, vencimento, status: 'pendente' as const, categoria_id: null, ...x });
    const r = dizer('o que vence essa semana?', { contas: [conta('2026-12-10'), conta('2026-12-24'), conta('2026-12-26', { variavel: true, valor: 1 }), conta('2026-12-30'), conta('2026-12-23', { status: 'paga' })] });
    expect(r).toContain('2 contas vencem até domingo, somando R$ 100,00'); expect(r).toContain('valor a confirmar'); expect(r).toContain('Atrasadas:\n• 10/12');
  });
});

describe('meta de água com histórico', () => {
  const metas = [{ user_id: 'u1', desde: '1900-01-01', ml: 2000 }, { user_id: 'u1', desde: '2027-02-10', ml: 3000 }];
  it('dia antes da troca usa a meta antiga; depois, a nova', () => {
    expect(metaNoDia(metas, 'u1', '2027-02-09', 3000)).toBe(2000);
    expect(metaNoDia(metas, 'u1', '2027-02-10', 3000)).toBe(3000);
    expect(metaNoDia([], 'u1', '2027-02-10', 2500)).toBe(2500);
  });
});
