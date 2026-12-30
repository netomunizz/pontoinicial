import { describe, expect, it } from 'vitest';
import { alternarMes, anoInicial, balanco, contarMeses, feito, marcado, mesesPerdidos, type MetaAno } from './metas';

const m = (x: Partial<MetaAno>): MetaAno => ({ tipo: 'avulsa', alvo: 4, atual: 0, meses: 0, ano: 2027, encerrada_em: null, concluida_em: null, ...x });

describe('metas por ano', () => {
  it('marca e desmarca meses', () => {
    let b = alternarMes(0, 0); b = alternarMes(b, 11);
    expect(marcado(b, 0) && marcado(b, 11) && !marcado(b, 5)).toBe(true);
    expect(contarMeses(b)).toBe(2);
    expect(contarMeses(alternarMes(b, 0))).toBe(1);
  });
  it('progresso: mensal conta os meses, avulsa usa o número', () => {
    expect(feito(m({ tipo: 'mensal', alvo: 12, meses: 0b111 }))).toBe(3);
    expect(feito(m({ atual: '2.5' }))).toBe(2.5);
  });
  it('meses perdidos não contam o mês corrente', () => {
    expect(mesesPerdidos(m({ tipo: 'mensal', alvo: 12, meses: 1 }), '2027-04-10')).toEqual([1, 2]);
    expect(mesesPerdidos(m({ tipo: 'mensal', alvo: 12 }), '2026-12-30')).toEqual([]);
  });
  it('abre no próximo ano com metas abertas', () => {
    expect(anoInicial([m({ ano: 2027 })], '2026-12-30')).toBe(2027);
    expect(anoInicial([m({ ano: 2027, encerrada_em: 'x' })], '2028-01-02')).toBe(2028);
    expect(anoInicial([], '2026-12-30')).toBe(2026);
  });
  it('balanço separa batidas e as que faltaram', () => {
    const r = balanco([m({ atual: 4 }), m({ atual: 1 }), m({ tipo: 'mensal', alvo: 2, meses: 3 })]);
    expect([r.batidas.length, r.falharam.length]).toEqual([2, 1]);
  });
});
