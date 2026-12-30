import { describe, expect, it } from 'vitest';
import { mensagem, naHora, nascimento, quanto, soNumeros, telefoneBr, vezes, type DataCliente } from './empreender';

const x = (o: Partial<DataCliente>): DataCliente => ({ id: '1', nome: 'Davi', tipo: 'aniversario', ocasiao: null, dia: '2020-03-10', com_ano: true, repete: true, telefone: null, comprou: 'pessoa', comprador_nome: null, comprador_relacao: null, comprador_telefone: null, pedido: null, avisar_dias: 15, falado_ate: null, ...o });
const ver = (o: Partial<DataCliente>, hoje: string) => { const d = x(o), v = vezes(d, hoje); return [v.proxima?.dia, quanto(d, v.proxima), v.ultima?.dia, quanto(d, v.ultima)]; };

describe('bebê: todo mês até 1 ano, depois todo ano', () => {
  const b = { tipo: 'bebe' as const, dia: '2026-10-31' };
  it.each([
    ['2026-11-01', ['2026-11-30', '1 mês', undefined, '']], ['2027-01-31', ['2027-01-31', '3 meses', '2026-12-31', '2 meses']], ['2027-02-01', ['2027-02-28', '4 meses', '2027-01-31', '3 meses']],
    ['2027-10-01', ['2027-10-31', '1 ano', '2027-09-30', '11 meses']], ['2027-10-31', ['2027-10-31', '1 ano', '2027-09-30', '11 meses']],
    ['2027-11-01', ['2028-10-31', '2 anos', '2027-10-31', '1 ano']], ['2032-05-01', ['2032-10-31', '6 anos', '2031-10-31', '5 anos']],
  ])('em %s', (hoje, r) => { expect(ver(b, hoje)).toEqual(r); });
});
describe('aniversário e outras datas', () => {
  it('diz quanto vai fazer e quanto fez', () => {
    expect(ver({}, '2026-12-22')).toEqual(['2027-03-10', '7 anos', '2026-03-10', '6 anos']);
    expect(ver({}, '2027-03-10')[0]).toBe('2027-03-10');
    expect(ver({}, '2027-03-11')).toEqual(['2028-03-10', '8 anos', '2027-03-10', '7 anos']);
    expect(ver({ dia: '1950-01-05' }, '2026-12-22')).toEqual(['2027-01-05', '77 anos', '2026-01-05', '76 anos']);
    expect(ver({ dia: '2024-02-29' }, '2026-12-22')[0]).toBe('2027-02-28');
    expect(ver({ dia: '2000-03-10', com_ano: false }, '2026-12-22')).toEqual(['2027-03-10', '', '2026-03-10', '']);
    expect(ver({ tipo: 'outra', repete: false, dia: '2027-01-05' }, '2026-12-22')).toEqual(['2027-01-05', '', undefined, '']);
    expect(ver({ tipo: 'outra', repete: false, dia: '2026-01-05' }, '2026-12-22')[0]).toBeUndefined();
  });
  it('idade da última vez vira nascimento, e volta igual', () => {
    for (const [m, d] of [[3, 10], [12, 22], [12, 30], [2, 29], [1, 1]]) for (const i of [0, 1, 6, 40]) {
      const n = nascimento(m, d, i, '2026-12-22'), v = vezes(x({ dia: n }), '2026-12-23');
      if (i) expect([m, d, quanto(x({}), v.ultima)]).toEqual([m, d, i === 1 ? '1 ano' : `${i} anos`]);
    }
    expect(nascimento(3, 10, null, '2026-12-22')).toBe('2000-03-10');
  });
  it('avisa na hora certa e para quando já falei; no mês seguinte volta', () => {
    const b = x({ tipo: 'bebe', dia: '2026-10-20', avisar_dias: 7 });
    expect(naHora(b, '2027-01-12')).toBe(false); expect(naHora(b, '2027-01-13')).toBe(true);
    const f = { ...b, falado_ate: '2027-01-20' };
    expect(naHora(f, '2027-01-14')).toBe(false); expect(naHora(f, '2027-02-14')).toBe(true);
  });
  it('mensagem e telefone', () => {
    const d = x({ comprou: 'parente', comprador_nome: 'Rosa Lima' });
    expect(mensagem(d, vezes(d, '2026-12-22').proxima!)).toBe('Oi, Rosa! Davi faz 7 anos dia 10/03. Já quer deixar encomendado?');
    expect(mensagem(x({}), vezes(x({}), '2026-12-22').proxima!)).toBe('Oi, Davi! Seu aniversário é dia 10/03. Já quer deixar encomendado?');
    expect(telefoneBr(soNumeros('(11) 90000-0000'))).toBe('(11) 90000-0000'); expect(telefoneBr('5511900000000')).toBe('(11) 90000-0000');
  });
});

describe('datas que repetem todo mês ou toda semana', () => {
  const base = { tipo: 'outra' as const, repete: true };
  it('todo mês', () => {
    const r = vezes({ ...base, dia: '2026-10-31', a_cada: 'mes' }, '2027-02-10');
    expect(r.proxima?.dia).toBe('2027-02-28');
    expect(r.ultima?.dia).toBe('2027-01-31');
  });
  it('toda semana', () => {
    const r = vezes({ ...base, dia: '2027-01-04', a_cada: 'semana' }, '2027-01-20');
    expect(r.proxima?.dia).toBe('2027-01-25');
    expect(r.ultima?.dia).toBe('2027-01-18');
    expect(vezes({ ...base, dia: '2027-01-04', a_cada: 'semana' }, '2027-01-18').proxima?.dia).toBe('2027-01-18');
  });
  it('todo ano continua igual', () => {
    expect(vezes({ ...base, dia: '2020-03-10', a_cada: 'ano' }, '2027-01-01').proxima?.dia).toBe('2027-03-10');
  });
});
