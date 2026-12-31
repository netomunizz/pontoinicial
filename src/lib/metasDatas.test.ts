import { describe, expect, it } from 'vitest';
import { datasDasMetas, fatosDaMudanca, type Registro } from './metasDatas';

const base = { titulo: 'Correr', tipo: 'mensal', alvo: 12, atual: 0, meses: 0, ano: 2027, concluida_em: null, encerrada_em: null, prazo: null, unidade: null };
const anoDe = (em: string) => Number(em.slice(0, 4));

describe('datas das metas', () => {
  it('mês marcado e desmarcado', () => {
    const r: Registro = { registro_id: 'a', acao: 'UPDATE', antes: { ...base, meses: 1 }, depois: { ...base, meses: 2, atual: 1 }, em: '2027-02-10T12:00:00Z' };
    expect(fatosDaMudanca(r).map((f) => f.texto)).toEqual(['Desmarcou janeiro', 'Marcou fevereiro']);
  });

  it('contagem avulsa avança e volta, sem repetir na mensal', () => {
    const av = { ...base, tipo: 'avulsa', alvo: 4, unidade: 'livros' };
    expect(fatosDaMudanca({ registro_id: 'b', acao: 'UPDATE', antes: { ...av, atual: 1 }, depois: { ...av, atual: 2 }, em: 'x' })[0].texto).toBe('Avançou de 1 para 2 livros');
    expect(fatosDaMudanca({ registro_id: 'b', acao: 'UPDATE', antes: { ...av, atual: 2 }, depois: { ...av, atual: 1 }, em: 'x' })[0].tipo).toBe('voltou');
    expect(fatosDaMudanca({ registro_id: 'c', acao: 'UPDATE', antes: { ...base, atual: 0, meses: 0 }, depois: { ...base, atual: 1, meses: 1 }, em: 'x' })).toHaveLength(1);
  });

  it('batida, encerrada, prazo e alvo', () => {
    const t = fatosDaMudanca({ registro_id: 'd', acao: 'UPDATE', antes: base, depois: { ...base, concluida_em: 'z', encerrada_em: 'z', prazo: '2027-12-31', alvo: 10 }, em: 'x' }).map((f) => f.texto);
    expect(t).toEqual(['Meta batida', 'Ano encerrado', 'Alvo mudou de 12 para 10', 'Prazo para 31/12/2027']);
  });

  it('junta por meta, em ordem, e mostra apagadas por último', () => {
    const regs: Registro[] = [
      { registro_id: 'a', acao: 'UPDATE', antes: base, depois: { ...base, meses: 1 }, em: '2027-01-15T10:00:00Z' },
      { registro_id: 'a', acao: 'INSERT', antes: null, depois: base, em: '2027-01-01T10:00:00Z' },
      { registro_id: 'z', acao: 'INSERT', antes: null, depois: { ...base, titulo: 'Antiga', ano: null, criado_em: '2026-05-01' }, em: '2026-05-01T10:00:00Z' },
      { registro_id: 'z', acao: 'DELETE', antes: { ...base, titulo: 'Antiga', ano: null, criado_em: '2026-05-01' }, depois: null, em: '2026-06-01T10:00:00Z' },
    ];
    const m = datasDasMetas(regs, anoDe);
    expect(m.map((x) => x.titulo)).toEqual(['Correr', 'Antiga']);
    expect(m[0].fatos.map((f) => f.texto)).toEqual(['Meta criada', 'Marcou janeiro']);
    expect(m[0].feito).toBe(1);
    expect(m[1]).toMatchObject({ apagada: true, ano: 2026 });
  });
});
