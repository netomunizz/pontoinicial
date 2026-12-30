import { describe, expect, it } from 'vitest';
import { entender, type CtxChat } from './chat';
import { prepararFrase } from './linguagem';
import type { Categoria } from './categorias';

const cats: Categoria[] = [
  { id: 'ali', nome: 'Alimentação', tipo: 'despesa', ativa: true, pai_id: null },
  { id: 'mer', nome: 'Mercado', tipo: 'despesa', ativa: true, pai_id: 'ali' },
  { id: 'lazer', nome: 'Lazer', tipo: 'despesa', ativa: true, pai_id: null },
  { id: 'din', nome: 'Dinheiro', tipo: 'receita', ativa: true, pai_id: null },
  { id: 'sal', nome: 'Salário', tipo: 'receita', ativa: true, pai_id: 'din' },
];
const ctx: CtxChat = {
  hoje: '2026-12-22', uid: 'joao', categorias: cats,
  membros: [{ id: 'joao', nome: 'Joao Lima' }, { id: 'ana', nome: 'Ana Lima' }],
  treinos: ['Peito'], cardios: ['Esteira'], materias: [{ id: 'ing', nome: 'Inglês' }],
  conhecidas: ['bolo da festa', 'nubank'],
};
const tipo = (t: string) => entender(prepararFrase(t, ['Mercado', 'Alimentação', 'Nubank']), ctx);

describe('nunca presumir lançamento', () => {
  it('conversa solta não vira gasto', () => {
    for (const f of ['e a Ana', 'me conta uma novidade', 'hmm sei la']) expect(tipo(f).tipo).toBe('naoEntendi');
  });
  it('pergunta nunca vira gasto', () => {
    expect(tipo('me conta uma piada').tipo).toBe('naoEntendi');
    expect(tipo('quanto tempo leva pra assar um bolo').tipo).not.toBe('lancamento');
    for (const f of ['estou gastando muito?', 'onde posso economizar?']) expect(tipo(f).tipo).not.toBe('lancamento');
    expect(tipo('qual o sentido da vida?')).toEqual({ tipo: 'naoEntendi', pergunta: true });
  });
  it('o que tem cara de dinheiro continua sendo lançamento', () => {
    for (const f of ['mercado 80 no nubank', 'gastei 50 na padaria', 'mercado', 'recebi o salário', 'pix pra Ana', 'bolo da festa', 'paguei a internet'])
      expect(tipo(f).tipo).toBe('lancamento');
  });
  it('gíria e abreviação chegam como lançamento certo', () => {
    expect(tipo('torrei 50 conto no mercadoo').tipo).toBe('lancamento');
    expect(prepararFrase('torrei 50 conto no mercadoo', ['Mercado'])).toBe('gastei 50 reais no mercado');
  });
  it('perguntas que ele já sabe continuam iguais', () => {
    expect(tipo('qto gastamos esse mes?').tipo).toBe('pergunta');
    expect(tipo('oq lancei hj?').tipo).toBe('pergunta');
    expect(tipo('quantos dias faltam pro natal?').tipo).toBe('conversa');
  });
});

describe('cumprimentos', () => {
  const papo = (f: string) => { const r = tipo(f); return r.tipo === 'conversa' && r.c.tipo === 'papo' ? r.c.jeito : r.tipo; };
  it('responde como gente, sem resumo do mês', () => {
    expect(papo('E ai tudo bem?')).toBe('tudo');
    expect(papo('tudo certo por aí?')).toBe('tudo');
    expect(papo('bom dia')).toBe('bomdia');
    expect(papo('boa noite amor')).toBe('boanoite');
    expect(papo('oi')).toBe('oi');
    expect(papo('valeu!')).toBe('obrigado');
    expect(papo('kkkkk')).toBe('riso');
    expect(papo('tchau')).toBe('tchau');
  });
  it('cumprimento com pedido junto segue o pedido', () => {
    expect(tipo('bom dia, mercado 80 no nubank').tipo).toBe('lancamento');
    expect(tipo('oi, quanto gastei esse mês?').tipo).toBe('pergunta');
  });
});

describe('diálogo completo', () => {
  it('pergunta, continuação e frase solta', () => {
    const q1 = entender(prepararFrase('qto gastei em dezembro?'), ctx);
    expect(q1.tipo).toBe('pergunta');
    const anterior = q1.tipo === 'pergunta' ? q1.p : null;
    const q2 = entender(prepararFrase('e novembro?'), { ...ctx, anterior });
    expect(q2.tipo).toBe('pergunta');
    if (q2.tipo === 'pergunta') expect(q2.p).toMatchObject({ assunto: 'gastos', de: '2026-11-01', ate: '2026-11-30' });
    expect(entender(prepararFrase('valeu!'), { ...ctx, anterior }).tipo).toBe('conversa');
  });
});
