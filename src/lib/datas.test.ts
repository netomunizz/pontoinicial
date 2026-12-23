import { describe, expect, it } from 'vitest';
import { comAnos, diaSugerido, primeiraEUltima, juntosDesde, tempoEntre, diaNoMes, diasAte, proximaData } from './datas';

describe('datas', () => {
  it('limita o dia ao fim do mês', () => {
    expect(diaNoMes('2027-02', 31)).toBe('2027-02-28');
    expect(diaNoMes('2028-02', 29)).toBe('2028-02-29');
    expect(diaNoMes('2027-03', 10)).toBe('2027-03-10');
  });
  it('próxima data anual', () => {
    expect(proximaData('2015-03-10', true, '2027-03-01')).toBe('2027-03-10');
    expect(proximaData('2015-03-10', true, '2027-03-11')).toBe('2028-03-10');
    expect(proximaData('2027-05-02', false, '2027-06-01')).toBe('2027-05-02');
    expect(proximaData('2016-02-29', true, '2027-01-01')).toBe('2027-02-28');
  });
  it('dias até', () => {
    expect(diasAte('2027-01-30', '2027-02-02')).toBe(3);
    expect(diasAte('2027-01-30', '2027-01-29')).toBe(-1);
  });
});

describe('tempo juntos', () => {
  it.each([
    ['2020-03-10', '2021-03-10', '1 ano'], ['2020-03-10', '2022-05-13', '2 anos, 2 meses e 3 dias'], ['2020-03-10', '2020-03-11', '1 dia'], ['2020-03-10', '2021-03-09', '11 meses e 27 dias'],
    ['2020-01-31', '2021-02-28', '1 ano e 1 mês'], ['2020-01-31', '2020-03-01', '1 mês e 1 dia'], ['2020-12-20', '2021-01-05', '16 dias'], ['2020-02-29', '2021-02-28', '1 ano'],
  ])('%s até %s', (a, b, r) => { expect(tempoEntre(a, b)).toBe(r); });
  it('usa a data mais antiga do casal, nunca uma futura ou só de um', () => {
    const x = (titulo: string, dia: string, y = {}) => ({ titulo, dia, tipo: 'data', repete_anual: true, compartilhado: true, ...y });
    expect(juntosDesde([x('Aniversário de casamento', '2020-03-10'), x('Feriado: Natal', '2019-12-25'), x('Casamento da prima', '2018-05-01', { repete_anual: false })], '2027-01-01')).toBe('2020-03-10');
    expect(juntosDesde([x('Aniversário de casamento', '2030-03-10')], '2027-01-01')).toBeNull();
    expect(comAnos('Aniversário de casamento', '2020-03-10', '2027-03-10')).toBe('Aniversário de casamento: 7 anos');
  });
});

describe('contas repetidas', () => {
  it('diz a primeira e a última, inclusive virando o ano e no dia 31', () => {
    expect(primeiraEUltima('2027-01-10', 5)).toBe('a primeira em 10/01/2027 e a última em 10/05/2027');
    expect(primeiraEUltima('2026-12-22', 5)).toBe('a primeira em 22/12/2026 e a última em 22/04/2027');
    expect(primeiraEUltima('2027-01-31', 2)).toBe('a primeira em 31/01/2027 e a última em 28/02/2027');
    expect(primeiraEUltima('2027-01-10', 12)).toContain('10/12/2027');
  });
  it('com janeiro aberto em dezembro, a data já vem em janeiro', () => {
    expect(diaSugerido('2026-12-22', '2027-01-01')).toBe('2027-01-22');
    expect(diaSugerido('2026-12-22', '2026-12-01')).toBe('2027-01-22');
    expect(diaSugerido('2027-01-31', '2027-02-01')).toBe('2027-02-28');
    expect(diaSugerido('2027-03-05', '2027-03-01')).toBe('2027-03-05');
  });
});
