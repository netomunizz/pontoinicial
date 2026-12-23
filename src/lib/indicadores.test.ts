import { describe, expect, it } from 'vitest';
import { percentualDieta, percentual, sequencia } from './indicadores';
import { somarDias, inicioSemana, diasEntre } from './datas';

describe('dieta', () => {
  it('ignora dias sem registro', () => {
    expect(percentualDieta([{ dieta: 'seguiu' }, { dieta: null }, { dieta: null }])).toBe(100);
  });
  it('parcial vale meio', () => {
    expect(percentualDieta([{ dieta: 'seguiu' }, { dieta: 'parcial' }, { dieta: 'nao' }, { dieta: 'nao' }])).toBe(38);
  });
  it('sem registros = null, não zero', () => {
    expect(percentualDieta([{ dieta: null }])).toBeNull();
  });
});

describe('água e sequência', () => {
  it('percentual limitado a 100', () => {
    expect(percentual(1000, 2000)).toBe(50);
    expect(percentual(3000, 2000)).toBe(100);
  });
  it('conta dias seguidos a partir de ontem se hoje vazio', () => {
    const s = new Set(['2027-01-01', '2027-01-02', '2027-01-03']);
    expect(sequencia(s, '2027-01-04', somarDias)).toBe(3);
    expect(sequencia(s, '2027-01-03', somarDias)).toBe(3);
    expect(sequencia(s, '2027-01-06', somarDias)).toBe(0);
  });
});

describe('datas', () => {
  it('semana começa na segunda e vira mês/ano', () => {
    expect(inicioSemana('2027-01-03')).toBe('2026-12-28');
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(diasEntre('2027-02-27', '2027-03-01')).toEqual(['2027-02-27', '2027-02-28', '2027-03-01']);
  });
});
