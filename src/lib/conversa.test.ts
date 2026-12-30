import { describe, expect, it } from 'vitest';
import { entender, type CtxChat } from './chat';
import { dataDoAlvo, entenderConversa, responderConversa, type ItemAgenda } from './conversa';

const hoje = '2026-12-23';
const ctx: CtxChat = { hoje, uid: 'j', categorias: [], membros: [{ id: 'j', nome: 'Joao Lima' }, { id: 'a', nome: 'Ana Lima' }], treinos: ['Peito e Tríceps'], cardios: ['Esteira'], materias: [] };
const tipo = (t: string) => entender(t, ctx).tipo;
const agenda: ItemAgenda[] = [
  { titulo: 'Casamento', dia: '2020-05-10', tipo: 'data', repete_anual: true, compartilhado: true },
  { titulo: 'Aniversário da Ana', dia: '1995-03-15', tipo: 'data', repete_anual: true, compartilhado: true },
  { titulo: 'Feriado: Carnaval', dia: '2027-02-09', tipo: 'data', repete_anual: false, compartilhado: true },
  { titulo: 'Pagar IPVA', dia: '2027-01-15', tipo: 'lembrete', repete_anual: false, compartilhado: true },
];
const r = (t: string) => { const c = entenderConversa(t); return c ? responderConversa(c, hoje, agenda) : null; };

describe('conversa: datas', () => {
  it('dias que faltam', () => {
    expect(r('quantos dias faltam para o natal?')).toBe('O Natal: sexta-feira, 25 de dezembro de 2026. Faltam 2 dias.');
    expect(r('quanto tempo falta pro ano novo')).toContain('Faltam 9 dias');
    expect(r('quantos dias faltam pra 2027')).toContain('Faltam 9 dias');
    expect(r('quantos dias faltam para 10/03')).toContain('10 de março de 2027');
    expect(r('quantos dias faltam para o aniversario da ana')).toContain('Faltam 82 dias');
    expect(r('quantos dias faltam para o carnaval')).toContain('Faltam 48 dias');
    expect(r('quantos dias faltam pro ipva')).toContain('Faltam 23 dias');
    expect(r('quantos dias faltam para o xyz')).toContain('Não achei');
  });
  it('tempo juntos', () => {
    expect(r('há quanto tempo estamos juntos?')).toBe('Juntos desde 10/05/2020: 6 anos, 7 meses e 13 dias (79 meses, 2.418 dias).');
    expect(r('quantos meses temos juntos')).toMatch(/^São 79 meses juntos\./);
    expect(responderConversa({ tipo: 'juntos', unidade: null }, hoje, [])).toContain('Perfil');
  });
  it('hoje, quando e próximos', () => {
    expect(r('que dia é hoje?')).toBe('Hoje é quarta-feira, 23 de dezembro de 2026. Faltam 8 dias para o mês acabar.');
    expect(r('quando é o aniversário da Ana?')).toContain('Aniversário da Ana é segunda-feira, 15 de março de 2027');
    expect(r('quais os próximos feriados')).toContain('Carnaval');
    expect(r('próximos aniversários')).toContain('Aniversário da Ana');
  });
  it('datas fixas', () => {
    expect(dataDoAlvo('dia das maes', hoje, [])?.dia).toBe('2027-05-09');
    expect(dataDoAlvo('fim do mes', hoje, [])?.dia).toBe('2026-12-31');
    expect(dataDoAlvo('10 de março', hoje, [])?.dia).toBe('2027-03-10');
    expect(dataDoAlvo('março', hoje, [])?.dia).toBe('2027-03-01');
  });
});

describe('conversa: ajuda', () => {
  it('explica como usar o app', () => {
    expect(r('o que você sabe fazer?')).toContain('Eu ajudo com tudo do app');
    expect(r('como pago a fatura?')).toContain('Finanças › Lançar e cartões');
    expect(r('onde troco a senha?')).toContain('Perfil › Alterar senha');
    expect(r('como cadastro um cartão')).toContain('Cadastros › Contas e cartões');
  });
  it('não toma o lugar das perguntas de dados', () => {
    expect(tipo('quanto gastamos esse mês?')).toBe('pergunta');
    expect(tipo('o que vence essa semana?')).toBe('pergunta');
    expect(tipo('como estou de peso?')).toBe('pergunta');
    expect(tipo('quantos treinos fiz essa semana?')).toBe('pergunta');
    expect(tipo('quanto gastamos juntos esse mês')).toBe('pergunta');
    expect(tipo('mercado 50 no nubank')).toBe('lancamento');
    expect(tipo('quantos dias faltam para o natal')).toBe('conversa');
  });
  it('vendas do mês', () => {
    const q = entender('quanto foi vendido em março?', ctx);
    expect(q.tipo === 'pergunta' && q.p.assunto).toBe('entradas');
  });
});

describe('datas do casal do Perfil', () => {
  it('usa juntos e casados do Perfil', () => {
    const t = responderConversa({ tipo: 'juntos', unidade: null }, '2026-12-22', [], { juntos: '2020-03-10', casados: '2023-08-05' });
    expect(t).toContain('Juntos desde 10/03/2020');
    expect(t).toContain('Casados desde 05/08/2023');
  });
});
