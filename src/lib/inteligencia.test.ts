import { describe, expect, it } from 'vitest';
import { caminho } from './constancia';
import { categoriaAprendida, contaDeSempre } from './aprender';
import { separarLancamentos } from './separar';
import { percepcoes, type DadosPercepcao } from './percepcoes';
import { diasEntre, somarDias } from './datas';
import type { Lancamento } from './financas';

const HOJE = '2026-12-22'; // terça
const seguidos = (n: number, fim = HOJE) => new Set(diasEntre(somarDias(fim, -(n - 1)), fim));

describe('caminho (dias seguidos sem castigo)', () => {
  it('conta os dias e hoje em aberto não quebra', () => {
    expect(caminho(seguidos(5), HOJE).dias).toBe(5);
    expect(caminho(seguidos(5, '2026-12-21'), HOJE).dias).toBe(5);
    expect(caminho(new Set(), HOJE)).toEqual({ dias: 0, folgas: [] });
  });
  it('uma falta isolada vira folga', () => {
    const d = seguidos(12); d.delete('2026-12-18');
    expect(caminho(d, HOJE)).toEqual({ dias: 11, folgas: ['2026-12-18'] });
  });
  it('duas faltas seguidas ou perto demais encerram', () => {
    const a = seguidos(12); a.delete('2026-12-18'); a.delete('2026-12-17');
    expect(caminho(a, HOJE).dias).toBe(4);
    const b = seguidos(12); b.delete('2026-12-20'); b.delete('2026-12-17');
    expect(caminho(b, HOJE).dias).toBe(4);
  });
});

describe('aprender com o passado', () => {
  const validas = new Set(['lanche', 'casa', 'velha2']);
  it('mesma descrição repete a categoria', () => {
    expect(categoriaAprendida('Zé do Pastel', [{ descricao: 'zé do pastel', categoria_id: 'lanche' }], validas)).toBe('lanche');
  });
  it('parecida precisa de dois votos; empate e categoria apagada não contam', () => {
    const um = [{ descricao: 'pastel da praça', categoria_id: 'lanche' }];
    expect(categoriaAprendida('pastel grande', um, validas)).toBeNull();
    expect(categoriaAprendida('pastel grande', [...um, { descricao: 'pastel', categoria_id: 'lanche' }], validas)).toBe('lanche');
    expect(categoriaAprendida('gás', [{ descricao: 'gás', categoria_id: 'lanche' }, { descricao: 'gás', categoria_id: 'casa' }], validas)).toBeNull();
    expect(categoriaAprendida('gás', [{ descricao: 'gás', categoria_id: 'apagada' }], validas)).toBeNull();
  });
  it('conta de sempre exige costume', () => {
    const h = (id: string, n: number) => Array.from({ length: n }, () => ({ descricao: 'x', categoria_id: null, conta_id: id }));
    expect(contaDeSempre([...h('nu', 4), ...h('bb', 1)], new Set(['nu', 'bb']))).toBe('nu');
    expect(contaDeSempre(h('nu', 2), new Set(['nu']))).toBeNull();
  });
});

describe('vários lançamentos numa frase', () => {
  it('separa e repete a forma de pagar e o dia', () => {
    expect(separarLancamentos('almocei 35, uber 20 e mercado 150,90 no nubank', ['Nubank']))
      .toEqual(['almocei 35 no nubank', 'uber 20 no nubank', 'mercado 150,90 no nubank']);
    expect(separarLancamentos('ontem padaria 12 no débito e farmácia 40 no crédito')).toEqual(['ontem padaria 12 no débito', 'farmácia 40 no crédito ontem']);
  });
  it('não separa quando é um gasto só', () => {
    for (const t of ['comprei arroz e feijão 40 reais', 'gastei 35,50 no ifood', 'dia 12/10, mercado 50', 'tênis 300 em 3x no digio', 'fiz um pix de 50 pra minha mãe', 'mercado 80 e 20'])
      expect(separarLancamentos(t, ['Digio'])).toEqual([t]);
  });
});

describe('percepções', () => {
  let n = 0;
  const sai = (dia: string, valor: number, categoria_id: string | null = 'laz'): Lancamento => ({ id: String(n++), user_id: 'eu', conta_id: 'c', tipo: 'saida', valor: -valor, dia, categoria_id, descricao: 'x', transferencia_id: null, estornado_em: null });
  const base: DadosPercepcao = {
    hoje: HOJE, lancs: [], parcelas: [], cats: [{ id: 'laz', nome: 'Lazer', tipo: 'despesa', ativa: true, pai_id: null }], idsPessoas: new Set(), checkins: [], uid: 'eu',
    treinosSemana: 0, metaTreinos: 0, nasContas: 0, aPagar: 0, pesos: [], pesoMeta: null,
  };
  const chaves = (d: Partial<DadosPercepcao>) => percepcoes({ ...base, ...d }, 9).map((x) => x.chave);
  it('sem dados, fica quieto', () => expect(chaves({})).toEqual([]));
  it('avisa grupo que subiu comparando até o mesmo dia', () => {
    const r = percepcoes({ ...base, lancs: [sai('2026-11-05', 100), sai('2026-11-28', 900), sai('2026-12-10', 220)] });
    expect(r[0].texto).toMatch(/Lazer está R\$\s120,00 acima do mês passado até o dia 22/);
  });
  it('elogia quando gastaram menos', () => expect(chaves({ lancs: [sai('2026-11-05', 500), sai('2026-12-10', 200)] })).toContain('economia'));
  it('contas maiores que o saldo', () => {
    expect(chaves({ aPagar: 50000, nasContas: 20000 })).toContain('falta');
    expect(chaves({ aPagar: 10000, nasContas: 20000 })).not.toContain('falta');
  });
  it('treinos: um por dia, batida ou silêncio', () => {
    expect(chaves({ metaTreinos: 6, treinosSemana: 0 })).toContain('treinos'); // terça: 6 dias restantes
    expect(chaves({ metaTreinos: 4, treinosSemana: 4 })).toContain('treinos');
    expect(chaves({ metaTreinos: 4, treinosSemana: 1 })).not.toContain('treinos');
  });
  it('peso só aparece quando ajuda', () => {
    const p = (dia: string, kg: number) => ({ user_id: 'eu', dia, peso_kg: kg });
    expect(chaves({ pesoMeta: 80, pesos: [p('2026-11-20', 90), p('2026-12-20', 88)] })).toContain('peso');
    expect(chaves({ pesoMeta: 80, pesos: [p('2026-11-20', 88), p('2026-12-20', 90)] })).not.toContain('peso');
  });
});
