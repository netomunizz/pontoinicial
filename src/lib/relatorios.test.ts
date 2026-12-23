import { describe, expect, it } from 'vitest';
import { duracao, entradasPorGrupo, ganhosPorCategoria, estudosDoPeriodo, gastosPorGrupo, saudeDoPeriodo } from './relatorios';
import type { Categoria } from './categorias';
import type { Lancamento, ParcelaMes } from './financas';

const cats: Categoria[] = [
  { id: 'mor', tipo: 'despesa', nome: 'Moradia e Higiene', ativa: true, pai_id: null },
  { id: 'alu', tipo: 'despesa', nome: 'Aluguel', ativa: true, pai_id: 'mor' },
  { id: 'agu', tipo: 'despesa', nome: 'Água – Embasa', ativa: true, pai_id: 'mor' },
  { id: 'laz', tipo: 'despesa', nome: 'Lazer', ativa: true, pai_id: null },
  { id: 'lan', tipo: 'despesa', nome: 'Lanche', ativa: true, pai_id: 'laz' },
  { id: 'din', tipo: 'receita', nome: 'Dinheiro', ativa: true, pai_id: null },
  { id: 'bol', tipo: 'receita', nome: 'Vendas Confeitaria', ativa: true, pai_id: 'din' },
];
const l = (p: Partial<Lancamento>): Lancamento => ({ id: 'x', user_id: 'u', conta_id: 'c', tipo: 'saida', valor: -10, dia: '2027-01-05', categoria_id: null, descricao: '', transferencia_id: null, estornado_em: null, ...p });

describe('gastos por grupo', () => {
  it('soma subcategorias no grupo, inclui cartão e ignora estorno/transferência/fatura', () => {
    const ls = [l({ valor: -700, categoria_id: 'alu' }), l({ valor: '-85.50', categoria_id: 'agu' }), l({ valor: -8, categoria_id: 'lan' }),
      l({ valor: -50, categoria_id: 'lan', estornado_em: '2027-01-06' }), l({ tipo: 'transferencia', valor: -100 }), l({ tipo: 'fatura', valor: -300 }),
      l({ tipo: 'entrada', valor: 3000 })];
    const ps: ParcelaMes[] = [{ valor: 20, card_purchases: { categoria_id: 'lan', estornado_em: null, user_id: 'u', descricao: 'coxinha' } }];
    const g = gastosPorGrupo(ls, ps, cats);
    expect(g.map((x) => [x.nome, x.total])).toEqual([['Moradia e Higiene', 78550], ['Lazer', 2800]]);
    expect(g[0].subs.map((s) => s.nome)).toEqual(['Aluguel', 'Água – Embasa']);
  });
  it('sem categoria vira linha própria', () => {
    expect(gastosPorGrupo([l({ valor: -30 })], [], cats)[0]).toMatchObject({ nome: 'Sem categoria', total: 3000 });
  });
});

describe('entradas, Pix para pessoas e estudos', () => {
  it('venda de bolo aparece nas entradas; Pix entre contas não', () => {
    const g = entradasPorGrupo([l({ tipo: 'entrada', valor: 130, categoria_id: 'bol' }), l({ tipo: 'transferencia', valor: 100 }), l({ tipo: 'ajuste', valor: 50 })], cats);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ nome: 'Dinheiro', total: 13000 });
    expect(g[0].subs[0]).toMatchObject({ nome: 'Vendas Confeitaria', total: 13000 });
  });
  it('Pix para a mãe vira o grupo "Pix para pessoas"; Pix entre contas nossas não é gasto', () => {
    const ls = [l({ tipo: 'transferencia', valor: -50, conta_id: 'nu' }), l({ tipo: 'transferencia', valor: 50, conta_id: 'mae' }),
      l({ tipo: 'transferencia', valor: 80, conta_id: 'bb' }), l({ tipo: 'transferencia', valor: 20, conta_id: 'mae', estornado_em: 'x' })];
    const g = gastosPorGrupo(ls, [], cats, new Map([['mae', 'Mãe']]));
    expect(g).toEqual([{ id: 'pix', nome: 'Pix para pessoas', total: 5000, subs: [{ id: 'mae', nome: 'Mãe', total: 5000 }] }]);
  });
  it('estudos por matéria', () => {
    const e = estudosDoPeriodo([{ user_id: 'u', dia: '2027-01-01', minutos: 40, materia_id: 'm' }, { user_id: 'u', dia: '2027-01-01', minutos: 20, materia_id: 'n' },
      { user_id: 'u', dia: '2027-01-02', minutos: 30, materia_id: 'm' }, { user_id: 'u', dia: '2027-01-03', minutos: null, materia_id: 'm' }], [{ id: 'm', nome: 'Inglês' }, { id: 'n', nome: 'Excel' }]);
    expect(e).toEqual({ total: 90, dias: 2, sessoes: 3, porMateria: [{ nome: 'Inglês', minutos: 70 }, { nome: 'Excel', minutos: 20 }] });
  });
});

describe('saúde do período', () => {
  const cs = [
    { user_id: 'u', dia: '2027-01-02', treino: true, treino_tipo: 'Peito', cardio: true, cardios: [{ tipo: 'Corrida', minutos: 30 }, { tipo: 'Bicicleta', minutos: 20 }], dieta: 'seguiu' },
    { user_id: 'u', dia: '2027-01-03', treino: true, treino_tipo: 'Perna', cardio: true, cardio_tipo: 'Corrida', dieta: 'nao' },
    { user_id: 'u', dia: '2027-01-04', treino: false, cardio: false, dieta: 'livre' },
    { user_id: 'u', dia: '2027-02-01', treino: true, treino_tipo: 'Peito', cardio: false, dieta: 'seguiu' },
  ];
  const pesos = [{ user_id: 'u', dia: '2026-12-28', peso_kg: '82.40' }, { user_id: 'u', dia: '2027-01-20', peso_kg: 80.9 }];
  it('conta treinos, cardios (vários no dia) com minutos, dieta e peso', () => {
    const s = saudeDoPeriodo(cs, pesos, '2027-01-01', '2027-01-31');
    expect(s).toMatchObject({ diasCheckin: 3, treinos: 2, cardios: 3, minutosCardio: 50, pesoInicio: 82.4, pesoFim: 80.9, diferenca: -1.5 });
    expect(s.cardioPorTipo[0]).toEqual({ tipo: 'Corrida', vezes: 2, minutos: 30 });
    expect(s.dieta).toEqual({ seguiu: 1, parcial: 0, livre: 1, nao: 1 });
    expect(s.acertoDieta).toBe(67);
  });
  it('sem registros', () => {
    expect(saudeDoPeriodo([], [], '2027-01-01', '2027-01-31')).toMatchObject({ treinos: 0, acertoDieta: null, diferenca: null });
  });
  it('duração', () => { expect(duracao(95)).toBe('1h35'); expect(duracao(40)).toBe('40 min'); });
});

describe('calorias no período', () => {
  it('soma treino e cardio por semana e ignora o que não foi informado', () => {
    const cs = [
      { user_id: 'a', dia: '2027-01-04', treino: true, treino_kcal: 300, cardio: true, cardios: [{ tipo: 'Corrida', minutos: 30, kcal: 200 }, { tipo: 'Bike', minutos: 20 }], dieta: null },
      { user_id: 'a', dia: '2027-01-12', treino: true, treino_kcal: null, cardio: true, cardios: [{ tipo: 'Corrida', minutos: 30, kcal: 250 }], dieta: null },
    ];
    const s = saudeDoPeriodo(cs, [], '2027-01-01', '2027-01-31');
    expect(s.kcal).toEqual({ treino: 300, cardio: 450, total: 750, porPeriodo: [{ rotulo: 'semana de 04/01', kcal: 500 }, { rotulo: 'semana de 11/01', kcal: 250 }] });
    expect(saudeDoPeriodo(cs, [], '2027-01-01', '2027-12-31').kcal.porPeriodo).toEqual([{ rotulo: 'jan/27', kcal: 750 }]);
  });
});

describe('calorias da alimentação', () => {
  it('faz a média só dos dias informados', () => {
    const cs = [
      { user_id: 'a', dia: '2027-01-04', treino: null, cardio: null, dieta: 'seguiu', dieta_kcal: 1800 },
      { user_id: 'a', dia: '2027-01-05', treino: null, cardio: null, dieta: 'parcial', dieta_kcal: 2200 },
      { user_id: 'a', dia: '2027-01-06', treino: null, cardio: null, dieta: 'seguiu' },
    ];
    expect(saudeDoPeriodo(cs, [], '2027-01-01', '2027-01-31').comida).toEqual({ total: 4000, dias: 2, media: 2000 });
  });
});

describe('quanto ganhamos por categoria', () => {
  const cs = [{ id: 'din', nome: 'Dinheiro', tipo: 'receita' as const, ativa: true, pai_id: null }, { id: 'sal', nome: 'Salário', tipo: 'receita' as const, ativa: true, pai_id: 'din' }, { id: 'ven', nome: 'Vendas', tipo: 'receita' as const, ativa: true, pai_id: 'din' }];
  const e = (valor: number, categoria_id: string | null, user_id: string, x = {}) => ({ id: String(Math.random()), user_id, conta_id: 'k', tipo: 'entrada' as const, valor, dia: '2027-01-05', categoria_id, descricao: '', transferencia_id: null, estornado_em: null, ...x });
  it('separa Salário de Vendas (não junta tudo em Dinheiro) e mostra quem recebeu', () => {
    const g = ganhosPorCategoria([e(100, 'sal', 'a'), e(50.5, 'sal', 'b'), e(200, 'ven', 'b'), e(5, null, 'a'), e(999, 'ven', 'a', { estornado_em: 'x' }), e(70, 'ven', 'a', { tipo: 'transferencia' })], cs, new Map([['a', 'Joao'], ['b', 'Ana']]));
    expect(g.map((x) => [x.nome, x.total])).toEqual([['Vendas', 20000], ['Salário', 15050], ['Sem categoria', 500]]);
    expect(g[1].subs.map((x) => [x.nome, x.total])).toEqual([['Joao', 10000], ['Ana', 5050]]);
  });
});
