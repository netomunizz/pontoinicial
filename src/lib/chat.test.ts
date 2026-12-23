import { describe, expect, it } from 'vitest';
import { entender, type CtxChat } from './chat';
import { responder, type DadosPergunta } from './perguntas';
import type { Categoria } from './categorias';
import type { Lancamento, ParcelaMes } from './financas';

const cats: Categoria[] = [
  { id: 'mor', nome: 'Moradia e Higiene', tipo: 'despesa', ativa: true, pai_id: null },
  { id: 'agua', nome: 'Água – Embasa', tipo: 'despesa', ativa: true, pai_id: 'mor' },
  { id: 'luz', nome: 'Luz – Coelba', tipo: 'despesa', ativa: true, pai_id: 'mor' },
  { id: 'net', nome: 'Internet – FBNet', tipo: 'despesa', ativa: true, pai_id: 'mor' },
  { id: 'alug', nome: 'Aluguel', tipo: 'despesa', ativa: true, pai_id: 'mor' },
  { id: 'conf', nome: 'Confeitaria', tipo: 'despesa', ativa: true, pai_id: null },
  { id: 'ins', nome: 'Insumos', tipo: 'despesa', ativa: true, pai_id: 'conf' },
  { id: 'lazer', nome: 'Lazer', tipo: 'despesa', ativa: true, pai_id: null },
  { id: 'din', nome: 'Dinheiro', tipo: 'receita', ativa: true, pai_id: null },
  { id: 'sal', nome: 'Salário', tipo: 'receita', ativa: true, pai_id: 'din' },
  { id: 'vend', nome: 'Vendas Confeitaria', tipo: 'receita', ativa: true, pai_id: 'din' },
];
const ctx: CtxChat = {
  hoje: '2026-12-22', uid: 'joao', categorias: cats,
  membros: [{ id: 'joao', nome: 'Joao Lima' }, { id: 'ana', nome: 'Ana Lima' }],
  treinos: ['Peito e Tríceps', 'Costas e Bíceps', 'Perna completa'],
  cardios: ['Bicicleta', 'Caminhada', 'Corrida', 'Esteira'],
  materias: [{ id: 'ing', nome: 'Inglês' }],
};

describe('contas a pagar pelo chat', () => {
  it('água e luz em janeiro de 2027 viram DUAS contas futuras', () => {
    const r = entender('Lance despesa água, luz vencimento em janeiro 2027 ambos', ctx);
    expect(r.tipo).toBe('contas');
    if (r.tipo !== 'contas') return;
    expect(r.p.itens.map((i) => [i.descricao, i.categoriaId, i.valor, i.vencimento.slice(0, 7)])).toEqual([
      ['Água – Embasa', 'agua', null, '2027-01'], ['Luz – Coelba', 'luz', null, '2027-01'],
    ]);
  });
  it('valores e dia por item, 12 vezes', () => {
    const r = entender('contas a pagar: internet 65 e aluguel 700, vence dia 20 de janeiro, todo mês', ctx);
    if (r.tipo !== 'contas') throw new Error(r.tipo);
    expect(r.p.vezes).toBe(12);
    expect(r.p.itens.map((i) => [i.categoriaId, i.valor, i.vencimento])).toEqual([['net', 6500, '2027-01-20'], ['alug', 70000, '2027-01-20']]);
  });
  it('"paguei a luz" continua sendo um gasto, não conta futura', () => {
    expect(entender('paguei a luz 180 no nubank', ctx).tipo).toBe('lancamento');
  });
});

describe('check-in pelo chat', () => {
  it('frase do dono', () => {
    const r = entender('Registre meu check-in de hoje bebi toda água certa, treinei peito, gastei 700 calorias comi 1700', ctx);
    expect(r).toEqual({ tipo: 'checkin', p: { dia: '2026-12-22', treino: true, treinoTipo: 'Peito e Tríceps', treinoKcal: 700, cardios: [], dieta: null, dietaKcal: 1700, agua: 'tudo' } });
  });
  it('cardio com minutos, ontem, dieta', () => {
    const r = entender('ontem corri 40 min e segui a dieta, não treinei', ctx);
    if (r.tipo !== 'checkin') throw new Error(r.tipo);
    expect(r.p).toMatchObject({ dia: '2026-12-21', treino: false, cardios: [{ tipo: 'Corrida', minutos: 40 }], dieta: 'seguiu' });
  });
  it('água em litros', () => {
    const r = entender('bebi 2,5 litros de água', ctx);
    if (r.tipo !== 'checkin') throw new Error(r.tipo);
    expect(r.p.agua).toBe(2500);
  });
  it('compra de água com valor é gasto', () => {
    expect(entender('comprei água 5 reais no débito', ctx).tipo).toBe('lancamento');
  });
});

describe('estudo pelo chat', () => {
  it('matéria cadastrada e tempo', () => {
    expect(entender('estudei 1h e 20 de inglês', ctx)).toEqual({ tipo: 'estudo', p: { dia: '2026-12-22', materia: 'Inglês', materiaId: 'ing', minutos: 80 } });
  });
  it('matéria nova', () => {
    const r = entender('estudei 40 min de Matemática', ctx);
    expect(r).toMatchObject({ tipo: 'estudo', p: { materia: 'Matemática', materiaId: null, minutos: 40 } });
  });
});

describe('perguntas pelo chat', () => {
  it('quanto eu Joao gastei esse mês', () => {
    expect(entender('quanto eu Joao gastei esse mês?', ctx)).toEqual({ tipo: 'pergunta', p: { assunto: 'gastos', pessoa: 'joao', categoriaId: null, de: '2026-12-01', ate: '2026-12-31', rotulo: 'neste mês' } });
  });
  it('bolos e vendas', () => {
    expect(entender('quanto eu gastei pra fazer bolos, e quanto isso me retornou de vendas?', ctx)).toMatchObject({ tipo: 'pergunta', p: { assunto: 'confeitaria', pessoa: 'joao' } });
  });
  it('quanto a Ana recebeu mês passado / quanto gastamos com lazer no ano', () => {
    expect(entender('quanto a Ana recebeu mês passado?', ctx)).toMatchObject({ tipo: 'pergunta', p: { assunto: 'entradas', pessoa: 'ana', de: '2026-11-01', ate: '2026-11-30' } });
    expect(entender('quanto gastamos com lazer esse ano?', ctx)).toMatchObject({ tipo: 'pergunta', p: { assunto: 'gastos', pessoa: 'casal', categoriaId: 'lazer', de: '2026-01-01' } });
  });
  it('"dinheiro" não vira categoria', () => {
    expect(entender('quanto entrou de dinheiro esse mês?', ctx)).toMatchObject({ tipo: 'pergunta', p: { assunto: 'entradas', categoriaId: null } });
    expect(entender('quanto recebi de salário?', ctx)).toMatchObject({ tipo: 'pergunta', p: { assunto: 'entradas', categoriaId: 'sal' } });
  });
  it('lançamentos comuns continuam indo para o assistente de gastos', () => {
    expect(entender('gastei 25 no ifood no digio', ctx).tipo).toBe('lancamento');
    expect(entender('fiz um pix de 50 pra minha mãe', ctx).tipo).toBe('lancamento');
  });
});

describe('respostas', () => {
  const l = (x: Partial<Lancamento>): Lancamento => ({ id: Math.random().toString(), user_id: 'joao', conta_id: 'bb', tipo: 'saida', valor: -10, dia: '2026-12-10', categoria_id: null, descricao: 'x', transferencia_id: null, estornado_em: null, ...x });
  const dados: DadosPergunta = {
    cats, uid: 'joao', membros: ctx.membros, pessoasPix: new Map([['mae', 'Mãe']]),
    lancs: [
      l({ valor: -100, categoria_id: 'ins' }), l({ valor: -50, categoria_id: 'ins', user_id: 'ana' }),
      l({ tipo: 'entrada', valor: 400, categoria_id: 'vend', user_id: 'ana' }), l({ tipo: 'entrada', valor: 3000, categoria_id: 'sal' }),
      l({ tipo: 'transferencia', valor: 60, conta_id: 'mae', transferencia_id: 't1' }), l({ tipo: 'transferencia', valor: -60, transferencia_id: 't1' }),
      l({ valor: -999, estornado_em: '2026-12-11' }), l({ tipo: 'fatura', valor: -300, descricao: 'Nubank' }),
    ],
    parcelas: [{ valor: 25, card_purchases: { categoria_id: 'lazer', estornado_em: null, user_id: 'joao', descricao: 'Cinema' } }] as ParcelaMes[],
  };
  const q = (texto: string) => { const r = entender(texto, ctx); if (r.tipo !== 'pergunta') throw new Error(r.tipo); return responder(r.p, dados); };
  it('quanto eu gastei: saídas + cartão + Pix para pessoa, sem estornado nem fatura', () => {
    expect(q('quanto eu gastei esse mês?')).toMatch(/^Você gastou R\$\s185,00 neste mês/);
  });
  it('confeitaria do casal e minha', () => {
    expect(q('quanto gastamos com bolos e quanto vendemos?')).toMatch(/gastou R\$\s150,00 .* trouxeram R\$\s400,00\. Sobrou R\$\s250,00/);
    expect(q('quanto eu gastei pra fazer bolos?')).toMatch(/O casal todo: gastou R\$\s150,00 e vendeu R\$\s400,00/);
  });
  it('o que eu paguei lista pagamentos com fatura e Pix', () => {
    const r = q('o que eu paguei esse mês?');
    expect(r).toMatch(/pagou R\$\s460,00 neste mês \(3 pagamentos\)/);
    expect(r).toContain('Fatura: Nubank');
    expect(r).toContain('Pix para Mãe');
  });
});

import { itensDetalhados } from './relatorios';
describe('relatório detalhado', () => {
  const l = (x: Partial<Lancamento>): Lancamento => ({ id: Math.random().toString(), user_id: 'joao', conta_id: 'bb', tipo: 'saida', valor: -10, dia: '2026-12-10', categoria_id: null, descricao: 'x', transferencia_id: null, estornado_em: null, ...x });
  const ls = [l({ valor: -100, descricao: 'Mercado' }), l({ valor: -40, user_id: 'ana', descricao: 'Farmácia' }), l({ tipo: 'entrada', valor: 500, descricao: 'Salário' }),
    l({ tipo: 'fatura', valor: -300, descricao: 'Nubank' }), l({ tipo: 'transferencia', valor: 60, conta_id: 'mae' }), l({ valor: -999, estornado_em: 'x' })];
  const pc = [{ valor: 25, competencia: '2026-12-01', card_purchases: { categoria_id: null, estornado_em: null, user_id: 'joao', descricao: 'Cinema' } }];
  const pix = new Map([['mae', 'Mãe']]);
  it('gastos de uma pessoa: à vista + Pix + cartão', () => {
    expect(itensDetalhados('gastos', ls, pc, 'joao', pix).map((x) => [x.descricao, x.valor])).toEqual([['Mercado', 10000], ['Pix para Mãe', 6000], ['Cinema', 2500]]);
  });
  it('pagamentos incluem fatura e não incluem parcela; entradas só entrada', () => {
    expect(itensDetalhados('pagamentos', ls, pc, 'joao', pix).map((x) => x.descricao)).toEqual(['Nubank', 'Mercado', 'Pix para Mãe']);
    expect(itensDetalhados('entradas', ls, pc, 'casal', pix).map((x) => x.valor)).toEqual([50000]);
    expect(itensDetalhados('gastos', ls, pc, 'casal', pix)).toHaveLength(4);
  });
});

describe('compra dividida e ganhos por categoria', () => {
  it('a frase da compra dividida chega como lançamento', () => {
    for (const t of ['Gastei 100 reais porém 50 é da moto e 50 é pra fazer compra de bolo', 'gastei 100 no nubank, 60 da moto e 40 do bolo']) expect(entender(t, ctx).tipo).toBe('lancamento');
  });
  it.each(['quanto ganhamos por categoria', 'quanto ganhamos de dinheiro por categorias', 'crie um relatório de quanto ganhamos de dinheiro por categorias', 'relatório do que entrou'])('%s', (t) => {
    expect(entender(t, ctx)).toMatchObject({ tipo: 'pergunta', p: { assunto: 'entradas', categoriaId: null, pessoa: 'casal' } });
  });
});

describe('conta parcelada que já começou', () => {
  const ler = (f: string) => { const r = entender(f, ctx); return r.tipo === 'contas' ? [r.p.itens.map((i) => `${i.descricao} ${i.valor} ${i.vencimento}`).join('|'), r.p.primeira ?? 1, r.p.vezes, !!r.p.mensal] : r.tipo; };
  it.each([
    ['celular 80 parcela 5 de 6 vence dia 15 de janeiro', 'Celular 8000 2027-01-15', 5, 2],
    ['conta a pagar celular 80 parcela 5/6 vence dia 15 de janeiro', 'Celular 8000 2027-01-15', 5, 2],
    ['celular 80 vence dia 15 de janeiro, já paguei 4 de 6', 'Celular 8000 2027-01-15', 5, 2],
    ['celular 80 vence dia 15 de janeiro, faltam 2 de 6 parcelas', 'Celular 8000 2027-01-15', 5, 2],
    ['celular 80 parcela 1 de 8 todo mês dia 15 de janeiro', 'Celular 8000 2027-01-15', 1, 8],
    ['celular 80 parcela 6 de 6 dia 15 de janeiro', 'Celular 8000 2027-01-15', 6, 1],
  ])('%s', (f, item, primeira, vezes) => expect(ler(f)).toEqual([item, primeira, vezes, false]));
  it('não confunde data com parcela, nem conta paga com conta a pagar', () => {
    expect(ler('paguei 5/12 aluguel 700')).not.toBeInstanceOf(Array);
    expect(ler('gastei 80 no cartão parcela 5 de 6 dia 15')).not.toBeInstanceOf(Array);
    expect(ler('aluguel 700 vence 10/01')).toEqual([expect.any(String), 1, 1, false]);
    expect(ler('celular 80 parcela 9 de 6 vence dia 15 de janeiro')[1]).toBe(1);
  });
});
