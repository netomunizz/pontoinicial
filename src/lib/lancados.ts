// "o que lancei hoje?", "fiz 2 compras e não lembro se lancei": procura no que já está lançado e mostra item por item.
import { normalizar } from './assistente';
import { nomeCompleto, type Categoria } from './categorias';
import { isoLocal, ultimoDiaMes } from './datas';
import { brl, centavos, type Centavos } from './dinheiro';
import type { ParcelaMes } from './financas';
import type { Pergunta } from './chat';

// entender

const LANCOU = /\b(lancei|lancamos|lancou|lancad[oa]s?|registrei|registramos|registrou|registrad[oa]s?|anotei|anotamos|anotou|anotad[oa]s?)\b/;
const COMPRA = /\b(compras?|comprei|compramos|comprou|lancamentos?)\b/;
const DUVIDA = /\b(nao (?:me )?(?:lembro|sei|recordo)|nao tenho certeza|duvida|sera|ou nao|confer\w+|verifi\w+|(?:ver|saber|esqueci|lembro|lembrar) se)\b/;
const ROTINA = /\b(trein\w*|malh\w*|agua|dieta|cardio|estud\w*|peso|check ?in|lembretes?|calorias?|kcal|metas?)\b/;
const DINHEIRO = /\b(compras?|gastos?|contas?|boletos?|pagamentos?|lancamentos?)\b/;
const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const QUANTAS = new RegExp(String.raw`\b(\d{1,2}|${Object.keys(NUMEROS).join('|')})\s+(?:compras?|gastos?|lancamentos?|coisas)\b`);
// data e "2 compras" não são valor de gasto
const semDatas = (t: string) => t.replace(QUANTAS, ' ').replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\bdia \d{1,2}\b|\b20\d{2}\b/g, ' ');

export function quantasDoTexto(t: string): number | null {
  const m = QUANTAS.exec(t);
  return m ? NUMEROS[m[1]] ?? Number(m[1]) : null;
}

/** null = a frase não pergunta pelo que já foi lançado. `porLancamento` olha também o dia em que foi digitado. */
export function pedeLancados(texto: string): { so: 'compras' | 'tudo'; porLancamento: boolean } | null {
  const t = texto.trim();
  if (/^como\b/.test(t) || /\b(lembrar de|me lembr[ae] (?:de|que)|lembrete)\b/.test(t)) return null;
  const lancou = LANCOU.test(t), compra = COMPRA.test(t);
  if (ROTINA.test(t) && !DINHEIRO.test(t)) return null;
  const so = /\b(compras?|comprei|compramos|comprou|gastos?|gastei|gastamos|gastou)\b/.test(t) ? 'compras' as const : 'tudo' as const;
  const pergunta = /\?\s*$/.test(t) || /^(o que|oque|quais|qual|quantas|quantos|mostr\w+|me (?:mostr\w+|diz|diga|fala)|list\w+|ver|quero ver|tem|teve|cade)\b/.test(t);
  const temValor = /\d/.test(semDatas(t));
  if (lancou && (DUVIDA.test(t) || pergunta || !temValor)) return { so, porLancamento: true };
  if (/^quanto\b/.test(t)) return null;
  if (compra && pergunta && !temValor) return { so, porLancamento: /\blancamentos?\b/.test(t) };
  if (/\b(o que|oque|quais|com que|em que)\b.*\b(gastei|gastamos|gastou|gastos)\b/.test(t) && /\b(hoje|ontem)\b/.test(t) && !/\bmais\b/.test(t)) return { so: 'compras', porLancamento: false };
  // sem "?": "compras de hoje", "últimos lançamentos"
  if (/^(?:(?:as|os|minhas|meus|nossas|nossos)\s+)*(?:ultim[oa]s\s+)?(?:compras|lancamentos|gastos)\b/.test(t) && !temValor && !termoDaBusca(t)) return { so, porLancamento: /\blancamentos\b/.test(t) };
  return null;
}

const VAZIAS = new Set((
  'a o as os um uma uns umas de do da dos das em no na nos nas por pra para pro com sem e ou que se ja eu ele ela eles elas gente meu minha meus minhas nosso nossa nossos nossas '
  + 'isso essa esse esta este essas esses estas estes aquela aquele aquilo la aqui ai tambem so mais menos muito todas todos toda todo tudo nada algo alguma algum algumas alguns nenhuma nenhum '
  + 'qual quais quando onde como quem quanto quanta quantos quantas fiz fizemos fez feita feitas feito feitos foi foram estao ta tao tem temos teve ter tinha tenho havia ha ainda '
  + 'lembro lembrar lembra sei recordo sera duvida esqueci esquecer certeza conferir confere confira verificar verifica verifique ver veja mostra mostre mostrar lista liste listar diz diga fala me quero queria saber '
  + 'pode posso consegue app sistema extrato compra compras comprei comprou compramos lancamento lancamentos gasto gastos gastei gastamos gastou coisa coisas valor valores conta contas registro registros '
  + 'pagamento pagamentos paguei pagamos pago paga pagou pix debito boleto entrada entradas saida saidas hoje ontem anteontem agora pouco cedo manha tarde noite dia dias semana mes ano passado passada '
  + 'ultimo ultimos ultima ultimas recente recentes nesse neste nessa nesta desse deste dessa desta porem mas entao porque pois nao sim realmente mesmo certo ok oi ola bom boa favor voce vc '
  + 'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro domingo segunda terca quarta quinta sexta sabado feira reais real'
).split(' '));

/** O que sobra da frase sem as palavras comuns: "já lancei o mercado hoje?" → "mercado". */
export function termoDaBusca(t: string, ignorar: string[] = []): string {
  const fora = new Set(ignorar.map((n) => normalizar(n.split(' ')[0])));
  return t.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter((p) => p.length > 2 && !/\d/.test(p) && !VAZIAS.has(p) && !(p in NUMEROS) && !LANCOU.test(p) && !fora.has(p)).join(' ');
}

// responder

export interface TransacaoLancada {
  id: string; user_id: string; responsavel_id?: string | null; conta_id: string; tipo: string; valor: number | string; dia: string;
  categoria_id: string | null; descricao: string; transferencia_id: string | null; divisao_id?: string | null; criado_em: string;
}
export interface CompraLancada {
  id: string; user_id: string; responsavel_id?: string | null; cartao_id: string; valor_total: number | string; parcelas: number; dia_compra: string;
  categoria_id: string | null; descricao: string; divisao_id?: string | null; criado_em: string;
}
export interface ContaLancada {
  id: string; user_id: string; descricao: string; valor: number | string | null; vencimento: string; status: string; categoria_id: string | null;
  cobranca_de?: string | null; criado_em: string;
}
export interface DadosLancados {
  transacoes: TransacaoLancada[]; compras: CompraLancada[]; contas: ContaLancada[];
  /** saídas que pagaram uma conta a pagar */
  pagas: ReadonlySet<string>;
  cats: Categoria[]; nomesConta: ReadonlyMap<string, string>; nomesCartao: ReadonlyMap<string, string>; pessoasPix: ReadonlyMap<string, string>;
  membros: { id: string; nome: string }[]; uid: string; hoje: string;
}

interface Item {
  chave: string; dia: string; criado: Date; nome: string; valor: Centavos; meio: string; busca: string;
  autor: string; dono: string; compra: boolean; sinal: '' | '+';
}

const dm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const comAno = (iso: string, hoje: string) => (iso.slice(0, 4) === hoje.slice(0, 4) ? dm(iso) : `${dm(iso)}/${iso.slice(0, 4)}`);
const hora = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function montarItens(d: DadosLancados): Item[] {
  const cat = (id: string | null) => nomeCompleto(d.cats, id);
  const itens: Item[] = [];
  for (const c of d.compras) {
    const cartao = d.nomesCartao.get(c.cartao_id) ?? 'cartão';
    itens.push({
      chave: c.divisao_id ?? c.id, dia: c.dia_compra, criado: new Date(c.criado_em), nome: c.descricao, valor: centavos(c.valor_total),
      meio: `no ${cartao}, crédito${c.parcelas > 1 ? ` em ${c.parcelas}x` : ''}`, busca: `${c.descricao} ${cat(c.categoria_id)} ${cartao} cartao credito`,
      autor: c.user_id, dono: c.responsavel_id ?? c.user_id, compra: true, sinal: '',
    });
  }
  for (const t of d.transacoes) {
    const v = centavos(t.valor), pessoa = d.pessoasPix.get(t.conta_id), conta = d.nomesConta.get(t.conta_id) ?? 'conta';
    const base = { chave: t.divisao_id ?? t.id, dia: t.dia, criado: new Date(t.criado_em), valor: Math.abs(v), autor: t.user_id, dono: t.responsavel_id ?? t.user_id, sinal: '' as const };
    const busca = `${t.descricao} ${cat(t.categoria_id)} ${pessoa ?? conta}`;
    if (t.tipo === 'saida') itens.push({ ...base, nome: t.descricao, meio: d.pagas.has(t.id) ? `conta paga, saiu de ${conta}` : `em ${conta}`, busca, compra: !d.pagas.has(t.id) });
    else if (t.tipo === 'entrada') itens.push({ ...base, nome: t.descricao, meio: `entrada em ${conta}`, busca, compra: false, sinal: '+' });
    else if (t.tipo === 'fatura') itens.push({ ...base, nome: t.descricao, meio: `fatura paga, saiu de ${conta}`, busca, compra: false });
    else if (t.tipo === 'ajuste') itens.push({ ...base, nome: t.descricao, meio: `acerto de saldo em ${conta}`, busca, compra: false });
    // a transferência tem duas linhas: vale a que chegou
    else if (v > 0) itens.push({ ...base, nome: pessoa ? `Pix para ${pessoa}` : `Transferência para ${conta}`, meio: pessoa && t.descricao !== `Pix para ${pessoa}` ? t.descricao : '', busca, compra: !!pessoa });
  }
  // compra dividida em categorias é uma compra só
  const juntos = new Map<string, Item>();
  for (const i of itens) {
    const j = juntos.get(i.chave);
    if (!j) { juntos.set(i.chave, { ...i }); continue; }
    j.valor += i.valor; j.busca += ` ${i.busca}`;
    if (!j.nome.split(' + ').includes(i.nome)) j.nome += ` + ${i.nome}`;
  }
  return [...juntos.values()].sort((a, b) => b.criado.getTime() - a.criado.getTime());
}

const combina = (texto: string, termo: string) => { const n = normalizar(texto); return termo.split(' ').some((p) => n.includes(p)); };

/** "Luz: R$ 150,00, 12 vezes, a primeira vence 10/01" */
function linhasDeContas(contas: ContaLancada[], hoje: string): string[] {
  const g = new Map<string, ContaLancada[]>();
  for (const c of contas) { const k = `${c.descricao}|${c.valor}`; g.set(k, [...(g.get(k) ?? []), c]); }
  return [...g.values()].map((x) => {
    const v = [...x].sort((a, b) => a.vencimento.localeCompare(b.vencimento)), c = v[0];
    const valor = c.valor === null ? 'valor a definir' : brl(centavos(c.valor));
    const paga = v.every((y) => y.status === 'paga');
    return `• ${c.descricao}: ${valor}, ${paga ? 'já paga' : v.length > 1 ? `${v.length} vezes, a primeira vence ${comAno(c.vencimento, hoje)}` : `vence ${comAno(c.vencimento, hoje)}`}`;
  });
}

export function responderLancados(q: Pergunta, d: DadosLancados): string {
  const noPeriodo = (i: Item) => !!q.semPeriodo || (i.dia >= q.de && i.dia <= q.ate) || (!!q.porLancamento && isoLocal(i.criado) >= q.de && isoLocal(i.criado) <= q.ate);
  const outro = q.pessoa !== 'casal' && q.pessoa !== d.uid ? q.pessoa : null;
  const nomeDe = (id: string) => d.membros.find((m) => m.id === id)?.nome.split(' ')[0] ?? 'outra pessoa';
  const todos = montarItens(d).filter((i) => !outro || i.dono === outro || i.autor === outro);
  const doPeriodo = todos.filter(noPeriodo);
  const umDia = !q.semPeriodo && q.de === q.ate;

  const linha = (i: Item) => {
    const extras: string[] = [];
    if (!umDia || i.dia !== q.de) extras.push(umDia ? `com a data ${comAno(i.dia, d.hoje)}` : comAno(i.dia, d.hoje));
    if (umDia && isoLocal(i.criado) === q.de) extras.push(`lançada às ${hora(i.criado)}`);
    if (!outro && i.dono !== d.uid) extras.push(`de ${nomeDe(i.dono)}`);
    return `• ${i.nome}: ${i.sinal}${brl(i.valor)}${i.meio ? ` ${i.meio}` : ''}${extras.length ? ` (${extras.join(', ')})` : ''}`;
  };
  const lista = (xs: Item[], max = 12) => xs.slice(0, max).map(linha).join('\n') + (xs.length > max ? `\n…e mais ${xs.length - max}. Veja em Finanças › Extrato.` : '');
  const quando = q.semPeriodo ? '' : ` ${q.rotulo}`;
  const exemplo = 'Para lançar, escreva assim: "mercado 80 no nubank".';

  if (q.busca) {
    const termo = q.busca, bate = (i: Item) => combina(i.busca, termo);
    const achados = doPeriodo.filter(bate);
    const contas = d.contas.filter((c) => combina(`${c.descricao} ${nomeCompleto(d.cats, c.categoria_id)}`, termo));
    const blocoContas = contas.length ? `Em Contas a pagar:\n${linhasDeContas(contas, d.hoje).slice(0, 5).join('\n')}` : '';
    if (achados.length) return [`Sim, está lançado${quando}:\n${lista(achados)}`, blocoContas].filter(Boolean).join('\n\n');
    const fora = q.semPeriodo ? [] : todos.filter(bate);
    const partes = [`Não achei "${termo}"${quando || ' nos últimos 60 dias'}.`];
    if (fora.length) partes.push(`Mas tem em outra data:\n${fora.slice(0, 5).map((i) => `• ${i.nome}: ${i.sinal}${brl(i.valor)} ${i.meio} (${comAno(i.dia, d.hoje)})`).join('\n')}`);
    if (blocoContas) partes.push(blocoContas);
    if (doPeriodo.length && !q.semPeriodo) partes.push(`O que está lançado${quando}:\n${lista(doPeriodo)}`);
    if (!fora.length && !blocoContas) partes.push(exemplo);
    return partes.join('\n\n');
  }

  const so = q.so ?? 'tudo';
  const xs = so === 'compras' ? doPeriodo.filter((i) => i.compra) : doPeriodo;
  const nome = (n: number) => (so === 'compras' ? (n === 1 ? 'compra' : 'compras') : n === 1 ? 'lançamento' : 'lançamentos');
  const contasNovas = so === 'tudo' && !q.semPeriodo && !outro ? d.contas.filter((c) => !c.cobranca_de && isoLocal(new Date(c.criado_em)) >= q.de && isoLocal(new Date(c.criado_em)) <= q.ate) : [];
  const blocoContas = contasNovas.length ? `Contas a pagar criadas${quando}:\n${linhasDeContas(contasNovas, d.hoje).slice(0, 8).join('\n')}` : '';
  const quem = outro ? ` de ${nomeDe(outro)}` : '';

  if (!xs.length) {
    const partes = [`Não achei ${so === 'compras' ? 'nenhuma compra' : 'nenhum lançamento'}${quem}${quando}.${q.quantas ? ` ${q.quantas === 1 ? 'Ela ainda falta' : `As ${q.quantas} ainda faltam`}.` : ''}`];
    if (doPeriodo.length) partes.push(`Só tem isto, que não é compra:\n${lista(doPeriodo)}`);
    if (blocoContas) partes.push(blocoContas);
    partes.push(exemplo);
    return partes.join('\n\n');
  }

  const vistos = q.semPeriodo ? xs.slice(0, 10) : xs;
  const total = vistos.reduce((t, i) => t + i.valor, 0);
  const partes = [q.semPeriodo ? `${so === 'compras' ? 'As últimas compras lançadas' : 'Os últimos lançamentos'}${quem}:\n${lista(vistos)}`
    : `Achei ${vistos.length} ${nome(vistos.length)}${quem}${quando}${so === 'compras' && vistos.length > 1 ? `, ${brl(total)} no total` : ''}:\n${lista(vistos)}`];
  if (q.quantas) {
    const minhas = outro ? vistos.length : vistos.filter((i) => i.dono === d.uid || i.autor === d.uid).length, falta = q.quantas - minhas;
    if (falta === 0) partes.push(minhas === 1 ? 'Então está lançada.' : `São ${minhas}, o número que você falou: estão lançadas.`);
    else if (falta > 0) partes.push(`Você falou em ${q.quantas}, então ${falta === 1 ? 'falta 1' : `faltam ${falta}`}. ${exemplo}`);
    else partes.push(`Você falou em ${q.quantas} e aqui tem ${minhas}. Veja se alguma não ficou repetida.`);
  }
  const repetida = vistos.find((i, n) => vistos.some((j, m) => m > n && j.dia === i.dia && j.valor === i.valor && normalizar(j.nome) === normalizar(i.nome)));
  if (repetida) partes.push(`Atenção: "${repetida.nome}" de ${brl(repetida.valor)} aparece mais de uma vez no mesmo dia.`);
  if (blocoContas) partes.push(blocoContas);
  return partes.join('\n\n');
}

// "quanto gastei hoje?"

/** Dia ou semana: o cartão conta pela data da compra, e não pela parcela da fatura do mês. */
export const periodoCurto = (de: string, ate: string) => !(de.endsWith('-01') && ate === ultimoDiaMes(ate.slice(0, 7)));

export function comprasComoGasto(compras: CompraLancada[]): ParcelaMes[] {
  return compras.map((c) => ({
    valor: c.valor_total,
    card_purchases: { categoria_id: c.categoria_id, estornado_em: null, user_id: c.user_id, descricao: c.descricao, responsavel_id: c.responsavel_id ?? undefined },
  }));
}
