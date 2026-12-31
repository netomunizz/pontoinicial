import { describe, expect, it } from 'vitest';
import { aEntregar, pagamento, proximoStatus, ranking, resumoVendas, rotuloStatus, totalVenda, type Cliente, type Venda } from './vendas';

const venda = (x: Partial<Venda>): Venda => ({
  id: 'v', dono_id: 'u1', cliente_id: null, dia: '2027-01-05', entrega: null, descricao: null, acrescimo: 0, desconto: 0, total: 100, status: 'lancado',
  entrega_tipo: 'retirada', taxa_entrega: 0, entrega_paga: 'junto', entregue_em: null, recebido_em: null, forma: null, ...x,
});

describe('vendas', () => {
  it('total = itens + acréscimo − desconto', () => {
    expect(totalVenda([{ produto_id: null, nome: 'Bolo', valor: '80.00', qtd: 2 }, { produto_id: null, nome: 'Vela', valor: 5, qtd: 1 }], 1000, 500)).toBe(17000);
  });
  it('delivery pago junto: cliente paga produto + taxa', () => {
    expect(pagamento(venda({ total: 100, entrega_tipo: 'delivery', taxa_entrega: 10, entrega_paga: 'junto' }))).toEqual({ produto: 10000, taxa: 1000, junto: true, clientePaga: 11000, motoboyDireto: false });
  });
  it('delivery pago ao motoboy: cliente paga só o produto para a gente', () => {
    const p = pagamento(venda({ total: 100, entrega_tipo: 'delivery', taxa_entrega: 10, entrega_paga: 'motoboy' }));
    expect(p.clientePaga).toBe(10000); expect(p.motoboyDireto).toBe(true);
  });
  it('retirada não tem taxa', () => {
    expect(pagamento(venda({ total: 50, taxa_entrega: 10 })).clientePaga).toBe(5000);
  });
  it('andamento: lançado → fazendo → pronto → entregue', () => {
    expect([proximoStatus('lancado'), proximoStatus('fazendo'), proximoStatus('pronto'), proximoStatus('entregue')]).toEqual(['fazendo', 'pronto', 'entregue', null]);
    expect(rotuloStatus({ status: 'entregue', entrega_tipo: 'retirada' })).toBe('Retirado');
    expect(rotuloStatus({ status: 'entregue', entrega_tipo: 'delivery' })).toBe('Entregue');
    expect(rotuloStatus({ status: 'entregue', entrega_tipo: 'definir' }, true)).toBe('Concluído');
    expect(rotuloStatus({ status: 'pronto', entrega_tipo: 'definir' }, true)).toBe('Pronto');
  });
  it('ranking do cliente que mais comprou', () => {
    const cs: Cliente[] = [{ id: 'a', dono_id: 'u1', nome: 'Ana', telefone: null, obs: null }, { id: 'b', dono_id: 'u1', nome: 'Bia', telefone: null, obs: null }];
    const r = ranking([venda({ cliente_id: 'a', total: 50 }), venda({ cliente_id: 'b', total: 80 }), venda({ cliente_id: 'a', total: 40, dia: '2027-02-01' })], cs);
    expect(r.map((x) => [x.c.nome, x.vendas, x.total, x.ultima])).toEqual([['Ana', 2, 9000, '2027-02-01'], ['Bia', 1, 8000, '2027-01-05']]);
  });
  it('a entregar: só os não entregues até a data, atrasados marcados', () => {
    const l = aEntregar([venda({ id: '1', entrega: '2027-01-04' }), venda({ id: '2', entrega: '2027-01-30' }), venda({ id: '3', entrega: '2027-01-06', status: 'entregue' }), venda({ id: '4' })], '2027-01-05', '2027-01-25');
    expect(l.map((x) => [x.v.id, x.atrasada])).toEqual([['1', true]]);
  });
  it('resumo: vendido, recebido e a receber', () => {
    expect(resumoVendas([venda({ total: 100, recebido_em: '2027-01-05' }), venda({ total: 30 })])).toEqual({ vendido: 13000, recebido: 10000, aReceber: 3000, pedidos: 2 });
  });
});
