import { describe, expect, it } from 'vitest';
import { categoriaDoTexto, interpretar } from './assistente';
import { dividirCompra } from './dividir';

const ver = (t: string, contas = ['Nubank', 'Banco Azul']) => { const d = dividirCompra(t, contas); return d && [d.total, ...d.partes.map((p) => `${p.descricao}=${p.valor}`)]; };
describe('uma compra, várias categorias', () => {
  it.each([
    ['Gastei 100 reais porém 50 é da moto e 50 é pra fazer compra de bolo', [10000, 'Moto=5000', 'Bolo=5000']],
    ['Gastei 100 reais porém 50 é da moto e 50 é pra fazer compra de bolo porém uma compra só de 100 mas que são 2 categórias', [10000, 'Moto=5000', 'Bolo=5000']],
    ['gastei 100 no nubank, 60 da moto e 40 do bolo', [10000, 'Moto=6000', 'Bolo=4000']],
    ['paguei 150,50 sendo gasolina 100 e bolo 50,50 no débito', [15050, 'Gasolina=10000', 'Bolo=5050']],
    ['gastei 100 metade moto e metade bolo', [10000, 'Moto=5000', 'Bolo=5000']],
    ['gastei 101 reais, metade pra moto e a outra metade pro topo de bolo', [10100, 'Moto=5050', 'Topo de bolo=5050']],
    ['gastei 100 no pix, 30 de gasolina e o resto de embalagens', [10000, 'Gasolina=3000', 'Embalagens=7000']],
    ['50 da moto e 50 de bolo, deu 100 no total', [10000, 'Moto=5000', 'Bolo=5000']],
    ['gastei 1.200 em 3x no nubank, 700 de pneu e 500 de forma', [120000, 'Pneu=70000', 'Forma=50000']],
    ['gastei 100 no mercado sendo 40 de bolo', [10000, 'Mercado=6000', 'Bolo=4000']],
    ['recebi 300, 200 de salário e 100 da venda de bolo', [30000, 'Salário=20000', 'Venda de bolo=10000']],
    ['comprei 90 ontem, dividido em 30 moto, 30 bolo e 30 farmácia', [9000, 'Moto=3000', 'Bolo=3000', 'Farmácia=3000']],
  ])('%s', (t, esperado) => { expect(ver(t)).toEqual(esperado); });

  it.each([
    'almocei 35, uber 20 e mercado 150 no nubank', 'gastei 50 no mercado', 'gastei 100 no mercado e 20 de uber', 'quanto gastei com moto e bolo?', 'comprei tênis 300 em 3x', 'gastei 35,90 no uber dia 12',
    'lance água 90 e luz 120 com vencimento em janeiro', 'treinei 60 min, 30 de cardio e 30 de peito', 'gastei 100 em bolo, 50 de topo e 80 de caixa', 'comprei celular de 1200 em 10x no nubank',
  ])('continua como era: %s', (t) => { expect(ver(t)).toBeNull(); });

  it('partes que não fecham são mostradas para corrigir, só quando a pessoa disse que era dividido', () => {
    expect(dividirCompra('gastei 100 dividido em 50 moto e 40 bolo')).toMatchObject({ total: 10000, certo: false });
  });
  it('conta, parcelas e dia da frase valem para a compra toda', () => {
    const d = dividirCompra('gastei 1.200 em 3x no nubank ontem, 700 de pneu e 500 de forma', ['Nubank'])!;
    const p = interpretar(d.base, { hoje: '2027-01-10', contas: [], cartoes: [{ id: 'nu', nome: 'Nubank' }], categorias: [] });
    expect(p).toMatchObject({ tipo: 'cartao', cartaoId: 'nu', parcelas: 3, dia: '2027-01-09' });
  });
  it('as partes caem em categorias diferentes', () => {
    const c = (id: string, nome: string) => ({ id, nome, tipo: 'despesa' as const });
    const cats = [c('ve', 'Veículo'), c('co', 'Confeitaria'), c('in', 'Insumos'), c('tb', 'Topo de bolo')];
    expect(['Moto', 'Bolo', 'Topo de bolo'].map((x) => categoriaDoTexto(x, cats, 'despesa'))).toEqual(['ve', 'in', 'tb']);
  });
});
