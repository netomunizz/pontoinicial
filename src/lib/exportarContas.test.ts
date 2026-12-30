import { describe, expect, it } from 'vitest';
import { linhasContas, textoContas } from './exportarContas';
import type { ItemPagar } from './apagar';

const item = (chave: string, descricao: string, valor: number, vencimento: string, status: 'pendente' | 'paga', extra: Partial<ItemPagar> = {}): ItemPagar =>
  ({ chave, descricao, valor, vencimento, status, variavel: false, dono: 'u1', ...extra });

const itens = [
  item('a', 'Aluguel', 120000, '2027-01-05', 'paga'),
  item('b', 'Luz', 15000, '2027-01-10', 'pendente', { variavel: true }),
  item('c', 'Internet', 11990, '2027-01-20', 'pendente'),
  item('d', 'Curso', 30000, '2027-01-08', 'pendente', { parcela: '5/6' }),
];

describe('exportar contas a pagar', () => {
  it('linhas em ordem de data, com situação', () => {
    const l = linhasContas(itens, '2027-01-09');
    expect(l.map((x) => x.descricao)).toEqual(['Aluguel', 'Curso (5/6)', 'Luz', 'Internet']);
    expect(l.map((x) => x.situacao)).toEqual(['paga', 'atrasada', 'a pagar', 'a pagar']);
    expect(l[2].valor).toBe('a confirmar');
  });
  it('texto para o WhatsApp com totais e blocos', () => {
    const t = textoContas(itens, '2027-01-01', '2027-01-09', 'janeiro/2027');
    expect(t.split('\n')[0]).toBe('*Contas a pagar – janeiro/2027*');
    expect(t).toContain('*Atrasadas*\n• 08/01 Curso (5/6):');
    expect(t).toContain('*A pagar*\n• 10/01 Luz: a confirmar\n• 20/01 Internet:');
    expect(t).toContain('*Já pagas*\n• 05/01 Aluguel:');
    expect(t).not.toContain('http');
  });
  it('sem contas, só o título e os totais', () => {
    expect(textoContas([], '2027-01-01', '2027-01-09', 'janeiro/2027').split('\n')).toHaveLength(2);
  });
});
