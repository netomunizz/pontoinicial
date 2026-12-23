import { describe, expect, it } from 'vitest';
import { fixoTexto, trocarDescricao, trocarValor, valoresVencidos, valorVigente, type Categoria } from './categorias';

const c = (id: string, valor_fixo: number | string | null): Categoria => ({ id, nome: id, tipo: 'despesa', ativa: true, pai_id: null, valor_fixo });
const cats = [c('net', '119.90'), c('tv', 1234.5), c('luz', null)];
describe('valor fixo da categoria', () => {
  it('mostra no formato da tela', () => {
    expect([fixoTexto(cats, 'net'), fixoTexto(cats, 'tv'), fixoTexto(cats, 'luz'), fixoTexto(cats, '')]).toEqual(['119,90', '1234,50', '', '']);
  });
  it('preenche o vazio e troca só o que ele mesmo preencheu', () => {
    expect(trocarValor(cats, '', 'net', '')).toBe('119,90');
    expect(trocarValor(cats, 'net', 'tv', '119,90')).toBe('1234,50');
    expect(trocarValor(cats, 'net', 'luz', '119,90')).toBe('');
    expect(trocarValor(cats, '', 'net', '50')).toBe('50');
    expect(trocarValor(cats, 'net', 'tv', '99,90')).toBe('99,90');
    expect(trocarValor(cats, '', 'luz', '')).toBe('');
  });
});

describe('fornecedores', () => {
  const f = (nome: string, valor_fixo: number | null) => ({ id: nome, nome, valor_fixo, dia_vencimento: null });
  const cs: Categoria[] = [{ ...c('Internet', 100), fornecedores: [f('FBNet', 119.9)] }, { ...c('Água', null), fornecedores: [f('Embasa', null), f('Poço São João', 30)] }];
  const [net, agua] = cs.map((x) => x.id);
  it('um fornecedor só já preenche; com vários, vale o citado', () => {
    expect(fixoTexto(cs, net)).toBe('119,90');
    expect(fixoTexto(cs, agua)).toBe(''); expect(fixoTexto(cs, agua, 'agua poco sao joao')).toBe('30,00');
    expect(trocarDescricao(cs, '', net, '')).toBe('Internet – FBNet');
    expect(trocarDescricao(cs, net, agua, 'Internet – FBNet')).toBe('');
    expect(trocarDescricao(cs, '', net, 'Meu texto')).toBe('Meu texto');
    expect(trocarValor(cs, net, agua, '119,90')).toBe('');
  });
});

describe('valor com prazo', () => {
  const f = { id: 'p', nome: 'Protege', valor_fixo: 180, dia_vencimento: 10, valor_ate: '2027-06-30' };
  const seg: Categoria = { ...c('Seguro', 90), fornecedores: [f] };
  it('vale até o último dia e depois é perguntado', () => {
    expect(valorVigente(seg, f, '2027-06-30')).toBe(180); expect(valorVigente(seg, f, '2027-07-01')).toBeNull();
    expect(valoresVencidos([seg], '2027-06-30')).toEqual([]);
    expect(valoresVencidos([seg], '2027-07-01').map((x) => [x.tabela, x.nome, x.valor])).toEqual([['fornecedores', 'Seguro – Protege', 180]]);
    expect(valoresVencidos([{ ...seg, ativa: false }], '2027-07-01')).toEqual([]);
  });
});
