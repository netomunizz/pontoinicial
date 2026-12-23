import { describe, expect, it } from 'vitest';
import { entender } from './chat';
import type { Categoria } from './categorias';

const c = (id: string, nome: string, f: string[] = []): Categoria => ({ id, nome, tipo: 'despesa', ativa: true, pai_id: null, fornecedores: f.map((n) => ({ id: n, nome: n, valor_fixo: null, dia_vencimento: null })) });
const ctx = { hoje: '2026-12-22', uid: 'u', categorias: [c('agua', 'Água', ['Embasa']), c('luz', 'Luz', ['Coelba']), c('net', 'Internet', ['FBNet']), c('ass', 'Assinaturas')], membros: [{ id: 'u', nome: 'Joao Lima' }], treinos: [], cardios: [], materias: [], anterior: null };
const contas = (t: string) => { const r = entender(t, ctx as never); if (r.tipo !== 'contas') throw new Error(`${t}: ${r.tipo}`); return { mensal: r.p.mensal, itens: r.p.itens.map((i) => [i.descricao, i.categoriaId, i.valor, i.vencimento.slice(8)]) }; };

describe('fornecedor no chat', () => {
  it('nome, fornecedor e valor soltos são uma conta só', () => {
    expect(contas('água, embasa, 120, vencimento dia 10')).toEqual({ mensal: false, itens: [['Água – Embasa', 'agua', 12000, '10']] });
    expect(contas('cobrar todo mês internet fbnet 119,90 vencimento dia 15')).toEqual({ mensal: true, itens: [['Internet – FBNet', 'net', 11990, '15']] });
    expect(contas('fbnet 119,90 todo mês dia 5')).toEqual({ mensal: true, itens: [['Internet – FBNet', 'net', 11990, '05']] });
  });
  it('todo mês com o dia já passado começa no mês seguinte', () => {
    const r = entender('fbnet 119,90 todo mês dia 5', ctx as never);
    expect(r.tipo === 'contas' && r.p.itens[0].vencimento).toBe('2027-01-05');
  });
  it('entende até quando o valor vale', () => {
    const ate = (t: string) => { const r = entender(t, ctx as never); return r.tipo === 'contas' ? [r.p.valorAte, r.p.itens.length, r.p.itens[0].descricao, r.p.itens[0].valor, r.p.itens[0].vencimento] : r.tipo; };
    const certo = ['2027-06-30', 1, 'Internet – FBNet', 18000, '2027-01-10'];
    expect(ate('cobrar fbnet 180 todo mês dia 10 até junho')).toEqual(certo);
    expect(ate('cobrar fbnet 180 dia 10 até o mês 6')).toEqual(certo);
    expect(ate('fbnet 180 todo mês dia 10 até junho de 2027')).toEqual(certo);
    expect(ate('fbnet 180 todo mês dia 10 até 06/2027')).toEqual(certo);
    expect(ate('fbnet 180 todo mês dia 10')).toEqual([undefined, ...certo.slice(1)]);
  });
  it('água e luz continuam sendo duas', () => {
    expect(contas('água, embasa, 120, luz, coelba, 200, vencimento dia 10').itens).toEqual([['Água – Embasa', 'agua', 12000, '10'], ['Luz – Coelba', 'luz', 20000, '10']]);
    expect(contas('água e luz vencimento dia 10').itens.length).toBe(2);
  });
  it('sem vencimento é lançamento comum', () => { expect(entender('água, embasa, 120', ctx as never).tipo).toBe('lancamento'); });
});
