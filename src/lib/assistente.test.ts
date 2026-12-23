import { describe, expect, it } from 'vitest';
import { competenciaCompra, interpretar, lerNumero, type Contexto } from './assistente';

const ctx: Contexto = {
  hoje: '2027-01-20',
  contas: [{ id: 'bb', nome: 'Banco do Brasil' }, { id: 'nuconta', nome: 'Nubank', instituicao: 'Nubank' }, { id: 'din', nome: 'Dinheiro vivo' }],
  cartoes: [{ id: 'digio', nome: 'Digio', instituicao: 'Digio' }, { id: 'nucard', nome: 'Nubank', instituicao: 'Nubank' }],
  categorias: [
    { id: 'alim', nome: 'Alimentação', tipo: 'despesa' }, { id: 'veic', nome: 'Revisão', tipo: 'despesa' },
    { id: 'mor', nome: 'Moradia e Higiene', tipo: 'despesa' }, { id: 'sal', nome: 'Salário', tipo: 'receita' }, { id: 'lazer', nome: 'Lazer', tipo: 'despesa' },
  ],
};

describe('lerNumero', () => {
  it('formatos brasileiros', () => {
    expect(lerNumero('13')).toBe(1300);
    expect(lerNumero('13,5')).toBe(1350);
    expect(lerNumero('1.234,56')).toBe(123456);
    expect(lerNumero('1.500')).toBe(150000);
    expect(lerNumero('13.50')).toBe(1350);
  });
});

describe('interpretar', () => {
  it('compra no cartão Digio com comida', () => {
    const p = interpretar('comprei 13 reais no cartão digio, gastei com comida ou refrigerante', ctx);
    expect(p).toMatchObject({ tipo: 'cartao', valorTotal: 1300, parcelas: 1, cartaoId: 'digio', categoriaId: 'lazer', dia: '2027-01-20' });
    expect(p.descricao).toBe('Comida ou refrigerante');
    expect(p.duvidas).toEqual([]);
  });

  it('parcelado em 3 de 170: total 510 em 3 parcelas', () => {
    const p = interpretar('fiz revisão na moto e parcelei em 3 de 170 no nubank', ctx);
    expect(p).toMatchObject({ tipo: 'cartao', valorTotal: 51000, parcelas: 3, cartaoId: 'nucard', categoriaId: 'veic' });
    expect(p.descricao).toBe('Revisão na moto');
  });

  it('parcelado sem dizer o cartão pede para escolher', () => {
    const p = interpretar('revisão da moto 3x de 170', ctx);
    expect(p.tipo).toBe('cartao');
    expect(p.valorTotal).toBe(51000);
    expect(p.duvidas).toContain('cartao');
  });

  it('valor total em parcelas: 600 em 4x', () => {
    const p = interpretar('comprei um tênis de 600 reais em 4x no digio', ctx);
    expect(p).toMatchObject({ tipo: 'cartao', valorTotal: 60000, parcelas: 4, cartaoId: 'digio' });
  });

  it('pix entre contas vira transferência', () => {
    const p = interpretar('fiz um pix de 200 da conta banco do brasil para a conta nubank', ctx);
    expect(p).toMatchObject({ tipo: 'transferencia', valorTotal: 20000, contaId: 'bb', destinoId: 'nuconta', descricao: 'Pix' });
  });

  it('pix ao contrário (bb por sigla)', () => {
    const p = interpretar('pix 50,90 do nubank pro bb', ctx);
    expect(p).toMatchObject({ tipo: 'transferencia', valorTotal: 5090, contaId: 'nuconta', destinoId: 'bb' });
  });

  it('salário entra na conta', () => {
    const p = interpretar('recebi o salário de 3.200,00 no banco do brasil', ctx);
    expect(p).toMatchObject({ tipo: 'entrada', valorTotal: 320000, contaId: 'bb', categoriaId: 'sal' });
  });

  it('saída da conta com data de ontem', () => {
    const p = interpretar('paguei o aluguel 1200 ontem pela conta do banco do brasil', ctx);
    expect(p).toMatchObject({ tipo: 'saida', valorTotal: 120000, contaId: 'bb', categoriaId: 'mor', dia: '2027-01-19' });
    expect(p.descricao.toLowerCase()).toContain('aluguel');
  });

  it('dia que ainda não chegou é do mês passado', () => {
    expect(interpretar('lanche 20 reais dia 25 no digio', ctx).dia).toBe('2026-12-25');
    expect(interpretar('lanche 20 reais dia 05 no digio', ctx).dia).toBe('2027-01-05');
  });

  it('sem valor marca dúvida', () => {
    expect(interpretar('gastei com lazer no digio', ctx).duvidas).toContain('valor');
  });
});

describe('competenciaCompra', () => {
  it('fecha dia 3, vence dia 10', () => {
    expect(competenciaCompra('2027-01-02', 3, 10)).toBe('2027-01-01');
    expect(competenciaCompra('2027-01-20', 3, 10)).toBe('2027-02-01');
  });
  it('vence antes de fechar: mês seguinte', () => {
    expect(competenciaCompra('2027-01-02', 28, 5)).toBe('2027-02-01');
    expect(competenciaCompra('2027-12-30', 28, 5)).toBe('2028-02-01');
  });
});

// igual ao cadastro real do casal: contas "Banco do Brasil" e "Banco Nubank" (débito/Pix), cartões "Nubank" e "Digio"
const real: Contexto = {
  hoje: '2026-12-21',
  contas: [{ id: 'bb', nome: 'Banco do Brasil', instituicao: null }, { id: 'nu', nome: 'Banco Nubank', instituicao: null }],
  cartoes: [{ id: 'nucard', nome: 'Nubank' }, { id: 'digio', nome: 'Digio' }],
  categorias: [
    { id: 'alim', nome: 'Alimentação', tipo: 'despesa' }, { id: 'lanche', nome: 'Lanche', tipo: 'despesa' },
    { id: 'transp', nome: 'Transporte', tipo: 'despesa' }, { id: 'seguro', nome: 'Seguro veicular', tipo: 'despesa' },
    { id: 'manut', nome: 'Revisão', tipo: 'despesa' }, { id: 'mor', nome: 'Moradia e Higiene', tipo: 'despesa' },
    { id: 'agua', nome: 'Água – Embasa', tipo: 'despesa' }, { id: 'luz', nome: 'Luz', tipo: 'despesa' }, { id: 'sal', nome: 'Salário', tipo: 'receita' },
  ],
};

describe('frases do casal (contas reais)', () => {
  it('pix da conta Banco do Brasil para a conta Nubank', () => {
    const p = interpretar('fiz um pix de 50 da conta banco do brasil, para a conta nubank', real);
    expect(p).toMatchObject({ tipo: 'transferencia', contaId: 'bb', destinoId: 'nu', valorTotal: 5000 });
  });
  it('e o contrário: do nubank pro bb', () => {
    expect(interpretar('pix de 30 do nubank pro bb', real)).toMatchObject({ tipo: 'transferencia', contaId: 'nu', destinoId: 'bb', valorTotal: 3000 });
    expect(interpretar('transferi 100 do nubank para o banco do brasil', real)).toMatchObject({ tipo: 'transferencia', contaId: 'nu', destinoId: 'bb' });
  });
  it('pix sem valor pergunta o valor, mas já sabe as contas', () => {
    const p = interpretar('fiz um pix da conta banco do brasil, para a conta nubank', real);
    expect(p).toMatchObject({ tipo: 'transferencia', contaId: 'bb', destinoId: 'nu' });
    expect(p.duvidas).toContain('valor');
  });
  it('transferi para o nubank sem dizer de onde: pergunta a origem', () => {
    const p = interpretar('transferi 200 pro nubank', real);
    expect(p).toMatchObject({ tipo: 'transferencia', destinoId: 'nu' });
    expect(p.duvidas).toContain('conta');
  });
  it('débito do nubank sai da conta, não do cartão', () => {
    expect(interpretar('comprei 20 de lanche no debito do nubank', real)).toMatchObject({ tipo: 'saida', contaId: 'nu', categoriaId: 'lanche' });
    expect(interpretar('paguei 15 no cartão de débito do nubank', real)).toMatchObject({ tipo: 'saida', contaId: 'nu' });
  });
  it('crédito do nubank vai para a fatura', () => {
    expect(interpretar('gastei 40 no credito do nubank', real)).toMatchObject({ tipo: 'cartao', cartaoId: 'nucard' });
  });
  it('"no nubank" sem dizer crédito ou débito: pergunta a forma', () => {
    const p = interpretar('gastei 25 no nubank', real);
    expect(p.duvidas).toContain('forma');
    expect(p.contaId).toBe('nu');
    expect(p.cartaoId).toBe('nucard');
  });
  it('subcategorias: seguro veicular é Transporte › Seguro veicular; água é Moradia › Água', () => {
    expect(interpretar('paguei 210 do seguro da moto no bb', real).categoriaId).toBe('seguro');
    expect(interpretar('paguei 85 de agua da embasa pelo pix do bb', real).categoriaId).toBe('agua');
    expect(interpretar('fiz revisão na moto e parcelei em 3 de 170 no digio', real)).toMatchObject({ categoriaId: 'manut', cartaoId: 'digio', parcelas: 3 });
  });
});


// categorias do casal (Vida 5)
const casal: Contexto = {
  hoje: '2026-12-21',
  contas: [{ id: 'bb', nome: 'Banco do Brasil' }, { id: 'nu', nome: 'Banco Nubank' }],
  cartoes: [{ id: 'nucard', nome: 'Nubank' }, { id: 'digio', nome: 'Digio' }, { id: 'inf', nome: 'InfinitePay' }],
  categorias: [
    ['veic', 'Veículo'], ['gas', 'Gasolina'], ['rev', 'Revisão'], ['pneu', 'Pneus'], ['seg', 'Seguro veicular'],
    ['lazer', 'Lazer'], ['viagem', 'Viagem'], ['almoco', 'Almoço'], ['janta', 'Janta'], ['deliv', 'Delivery'],
    ['ass', 'Assinaturas'], ['yt', 'YouTube Music'], ['globo', 'Globoplay'], ['prime', 'Prime Video'],
    ['mor', 'Moradia e Higiene'], ['feira', 'Feira alimentação'], ['hig', 'Produtos de higiene'], ['gasc', 'Gás'],
    ['inv', 'Investimento'], ['curso', 'Curso'], ['corpo', 'Corpo e saúde'], ['exame', 'Exames e consultas'], ['acad', 'Academia'],
  ].map(([id, nome]): Contexto['categorias'][number] => ({ id, nome, tipo: 'despesa' })).concat(
    [['din', 'Dinheiro'], ['sal', 'Salário'], ['he', 'Hora extra'], ['conf', 'Vendas Confeitaria'], ['serv', 'Serviços']].map(([id, nome]) => ({ id, nome, tipo: 'receita' as const }))),
};

describe('categorias do casal', () => {
  it('troquei o óleo da moto 130 reais -> Veículo › Revisão', () => {
    expect(interpretar('troquei o oléo da moto 130 reais', casal)).toMatchObject({ categoriaId: 'rev', valorTotal: 13000, tipo: 'saida' });
    expect(interpretar('troquei o óleo da moto 130 reais', casal).categoriaId).toBe('rev');
  });
  it('YouTube Music pago esse mês -> Assinaturas › YouTube Music, sem valor', () => {
    const p = interpretar('Youtube Music pago esse mês', casal);
    expect(p.categoriaId).toBe('yt');
    expect(p.duvidas).toContain('valor');
    expect(p.descricao.toLowerCase()).toBe('youtube music');
  });
  it('fiz uma viagem gastei 350 reais, lazer -> Lazer › Viagem', () => {
    const p = interpretar('Fiz uma Viagem gastei 350 reais, lazer', casal);
    expect(p).toMatchObject({ categoriaId: 'viagem', valorTotal: 35000, descricao: 'Viagem' });
  });
  it('outras frases', () => {
    expect(interpretar('abasteci 50 no posto', casal).categoriaId).toBe('gas');
    expect(interpretar('comprei shampoo e sabonete 32', casal).categoriaId).toBe('hig');
    expect(interpretar('almoçamos fora 80', casal).categoriaId).toBe('almoco');
    expect(interpretar('paguei 120 do gás', casal).categoriaId).toBe('gasc');
    expect(interpretar('mensalidade da academia 99', casal).categoriaId).toBe('acad');
    expect(interpretar('recebi 200 de hora extra', casal)).toMatchObject({ tipo: 'entrada', categoriaId: 'he' });
    expect(interpretar('vendi 3 bolos por 150', casal)).toMatchObject({ tipo: 'entrada', categoriaId: 'conf', valorTotal: 15000 });
    expect(interpretar('recebi o salário de 2.500', casal)).toMatchObject({ categoriaId: 'sal', valorTotal: 250000 });
  });
});

describe('parcelado', () => {
  const casos: [string, number, number, string | null][] = [
    ['comprei um tênis de 300 parcelado em 3x no nubank', 30000, 3, 'nucard'],
    ['comprei um tênis parcelado em 3x de 100 no nubank', 30000, 3, 'nucard'],
    ['parcelei 600 em 4 vezes no digio', 60000, 4, 'digio'],
    ['comprei uma tv de 1.200 em 10x no infinitepay', 120000, 10, 'inf'],
    ['comprei pneu 3 vezes 300 reais no digio', 30000, 3, 'digio'],
    ['pneu da moto 450 dividido em 3 no digio', 45000, 3, 'digio'],
    ['comprei celular em 12 parcelas de 150 no nubank', 180000, 12, 'nucard'],
    ['comprei um fone 3x 100 no digio', 30000, 3, 'digio'],
  ];
  for (const [frase, total, n, cartao] of casos) {
    it(frase, () => {
      expect(interpretar(frase, casal)).toMatchObject({ tipo: 'cartao', valorTotal: total, parcelas: n, cartaoId: cartao });
    });
  }
});

describe('lanches, compras e dinheiro em mãos', () => {
  const ctx2: Contexto = {
    ...casal,
    contas: [...casal.contas, { id: 'cash', nome: 'Dinheiro em mãos', tipo: 'dinheiro' }],
    categorias: [...casal.categorias, { id: 'lanche', nome: 'Lanche', tipo: 'despesa' }, { id: 'farm', nome: 'Farmácia', tipo: 'despesa' },
      { id: 'roupa', nome: 'Roupas', tipo: 'despesa' }, { id: 'rend', nome: 'Rendimentos', tipo: 'receita' }],
  };
  it('comi uma coxinha na rua -> Lazer › Lanche', () => {
    const p = interpretar('comi uma coxinha na rua 7 reais', ctx2);
    expect(p).toMatchObject({ categoriaId: 'lanche', valorTotal: 700, tipo: 'saida' });
    expect(p.descricao.toLowerCase()).toContain('coxinha');
  });
  it('coxinha paga em dinheiro sai da carteira', () => {
    expect(interpretar('comi uma coxinha 6 reais no dinheiro', ctx2)).toMatchObject({ categoriaId: 'lanche', contaId: 'cash' });
  });
  it('saquei 100 do nubank -> do banco para o dinheiro em mãos', () => {
    expect(interpretar('saquei 100 do nubank', ctx2)).toMatchObject({ tipo: 'transferencia', contaId: 'nu', destinoId: 'cash', valorTotal: 10000 });
  });
  it('farmácia, roupa e rendimento', () => {
    expect(interpretar('comprei remédio na farmácia 40', ctx2).categoriaId).toBe('farm');
    expect(interpretar('comprei uma camisa 80 no digio', ctx2)).toMatchObject({ categoriaId: 'roupa', tipo: 'cartao' });
    expect(interpretar('rendeu 12 reais na poupança do nubank', ctx2)).toMatchObject({ tipo: 'entrada', categoriaId: 'rend' });
  });
  it('sem categoria conhecida, pede para escolher', () => {
    expect(interpretar('gastei 30 com uma coisa aleatória', ctx2).duvidas).toContain('categoria');
  });
});

describe('confeitaria', () => {
  const ctx3: Contexto = {
    ...casal,
    categorias: [...casal.categorias, { id: 'ins', nome: 'Insumos', tipo: 'despesa' }, { id: 'topo', nome: 'Topo de bolo', tipo: 'despesa' },
      { id: 'emb', nome: 'Embalagens', tipo: 'despesa' }, { id: 'dec', nome: 'Decoração', tipo: 'despesa' }],
  };
  it('insumos, topo, embalagem e decoração', () => {
    expect(interpretar('comprei leite condensado e farinha 45 reais', ctx3).categoriaId).toBe('ins');
    expect(interpretar('paguei 25 no topo de bolo', ctx3).categoriaId).toBe('topo');
    expect(interpretar('caixas de bolo 30 reais no nubank débito', ctx3).categoriaId).toBe('emb');
    expect(interpretar('granulado e corante 18', ctx3).categoriaId).toBe('dec');
    expect(interpretar('gastei 60 com coisas para os bolos', ctx3).categoriaId).toBe('ins');
  });
});

describe('pix para pessoas', () => {
  const c2: Contexto = { ...ctx, pessoas: [{ id: 'mae', nome: 'Mãe' }, { id: 'outras', nome: 'Outras pessoas' }] };
  it('pix para a mãe já cadastrada sai do nubank', () => {
    const p = interpretar('fiz um pix de 50 pra minha mãe do nubank', c2);
    expect(p).toMatchObject({ tipo: 'transferencia', valorTotal: 5000, contaId: 'nuconta', destinoId: 'mae', descricao: 'Pix para Mãe', novaPessoa: null });
  });
  it('pessoa nova vira sugestão para cadastrar', () => {
    const p = interpretar('mandei 30 reais pro joão no pix', c2);
    expect(p).toMatchObject({ tipo: 'transferencia', valorTotal: 3000, destinoId: null, novaPessoa: 'João' });
    expect(p.duvidas).toContain('conta');
  });
  it('ajuda a alguém na rua vai para Outras pessoas', () => {
    const p = interpretar('dei 10 reais de pix pra uma pessoa na rua do bb', c2);
    expect(p).toMatchObject({ tipo: 'transferencia', valorTotal: 1000, contaId: 'bb', destinoId: 'outras' });
  });
  it('pix entre contas nossas continua igual', () => {
    expect(interpretar('pix 50,90 do nubank pro bb', c2)).toMatchObject({ tipo: 'transferencia', contaId: 'nuconta', destinoId: 'bb', novaPessoa: null });
  });
  it('pagar no pix numa loja continua gasto', () => {
    expect(interpretar('paguei 40 no pix pro mercado', c2).tipo).toBe('saida');
    expect(interpretar('almocei 35 reais no débito do Nubank', c2).tipo).toBe('saida');
  });
});

describe('categoria pelo texto (contas a pagar)', () => {
  it('reconhece "Internet - FBNet" e "aluguel"', async () => {
    const { categoriaDoTexto } = await import('./assistente');
    const cats = [{ id: 'i', nome: 'Internet – FBNet', tipo: 'despesa' }, { id: 'a', nome: 'Aluguel', tipo: 'despesa' }, { id: 'm', nome: 'Moradia e Higiene', tipo: 'despesa' }] as never;
    expect(categoriaDoTexto('Internet - FBNet', cats, 'despesa')).toBe('i');
    expect(categoriaDoTexto('fbnet', cats, 'despesa')).toBe('i');
    expect(categoriaDoTexto('Aluguel da casa', cats, 'despesa')).toBe('a');
    expect(categoriaDoTexto('xyz', cats, 'despesa')).toBeNull();
  });
});
