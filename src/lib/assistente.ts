// Assistente de lançamento: entende frases do dia a dia em português e monta um lançamento
// para a pessoa CONFIRMAR. Roda só no navegador (nada é enviado para serviços de fora).
import { somarDias } from './datas';

export type TipoProposta = 'saida' | 'entrada' | 'cartao' | 'transferencia';
interface Nomeado { id: string; nome: string; instituicao?: string | null; tipo?: string }
export interface Contexto {
  contas: Nomeado[];
  cartoes: Nomeado[];
  /** contas de pessoas (mãe, pai, Outras pessoas): só recebem Pix */
  pessoas?: Nomeado[];
  categorias: { id: string; nome: string; tipo: 'receita' | 'despesa'; fornecedores?: { nome: string }[] | null }[];
  hoje: string;
}
export interface Proposta {
  tipo: TipoProposta;
  valorTotal: number | null; // centavos
  parcelas: number;
  contaId: string | null;
  destinoId: string | null;
  cartaoId: string | null;
  categoriaId: string | null;
  dia: string;
  descricao: string;
  duvidas: ('valor' | 'conta' | 'destino' | 'cartao' | 'forma' | 'categoria')[];
  /** Pix para alguém que ainda não está cadastrado: nome sugerido para criar a pessoa */
  novaPessoa?: string | null;
}

export const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const NUM = String.raw`(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;

/** "1.234,56" / "13,5" / "13.50" / "1.500" -> centavos */
export function lerNumero(txt: string): number | null {
  let t = txt.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

// [subcategoria, grupo de reserva] -> palavras. Se a subcategoria não existir (renomeada/escondida), usa o grupo.
// A ordem importa só no empate de posição; vale a palavra que aparece primeiro na frase.
const CATEGORIAS: [[string, ...string[]], string[]][] = [
  // Veículo
  [['Gasolina', 'Veículo'], ['gasolina', 'combustivel', 'etanol', 'alcool', 'posto', 'abasteci', 'abastecer', 'abastecimento']],
  [['Pneus', 'Veículo'], ['pneu', 'pneus', 'borracharia', 'borracheiro', 'calibragem']],
  [['Seguro veicular', 'Veículo'], ['seguro', 'protege']],
  [['Revisão', 'Veículo'], ['revisao', 'oleo', 'troca de oleo', 'oficina', 'mecanico', 'filtro', 'freio', 'pastilha', 'relacao', 'bateria', 'lava jato', 'lavagem']],
  [['IPVA e licenciamento', 'Veículo'], ['ipva', 'licenciamento', 'detran', 'multa']],
  [['Veículo', 'Veículo'], ['moto', 'carro', 'veiculo', 'estacionamento', 'pedagio']],
  // Moradia e Higiene
  [['Aluguel', 'Moradia e Higiene'], ['aluguel']],
  [['Água', 'Água – Embasa', 'Moradia e Higiene'], ['agua', 'embasa']],
  [['Luz', 'Luz – Coelba', 'Moradia e Higiene'], ['luz', 'energia', 'coelba']],
  [['Internet', 'Internet – FBNet', 'Moradia e Higiene'], ['internet', 'fbnet', 'wifi']],
  [['Gás', 'Moradia e Higiene'], ['gas', 'botijao']],
  [['Feira alimentação', 'Moradia e Higiene'], ['feira', 'mercado', 'supermercado', 'atacadao', 'assai', 'fruta', 'frutas', 'verdura', 'verduras', 'hortifruti', 'acougue', 'carne', 'compras do mes']],
  [['Produtos de higiene', 'Moradia e Higiene'], ['higiene', 'shampoo', 'xampu', 'sabonete', 'papel higienico', 'pasta de dente', 'creme dental', 'desodorante', 'escova de dente', 'absorvente', 'fralda']],
  [['Moradia e Higiene', 'Moradia e Higiene'], ['casa', 'condominio', 'iptu', 'reforma', 'limpeza', 'detergente', 'sabao']],
  // Lazer
  [['Viagem', 'Lazer'], ['viagem', 'viajei', 'viajamos', 'hotel', 'pousada', 'passagem']],
  [['Delivery', 'Lazer'], ['delivery', 'ifood', 'rappi', 'pedi comida', 'pedimos']],
  [['Almoço', 'Lazer'], ['almoco', 'almocei', 'almocamos', 'restaurante']],
  [['Janta', 'Lazer'], ['janta', 'jantar', 'jantei', 'jantamos', 'pizza', 'pizzaria', 'hamburguer', 'hamburgueria', 'churrasco', 'rodizio']],
  [['Lanche', 'Lazer'], ['lanche', 'lanchei', 'lanchamos', 'coxinha', 'salgado', 'salgadinho', 'pastel', 'esfiha', 'esfirra', 'empada', 'kibe', 'quibe', 'hot dog',
    'cachorro quente', 'acaraje', 'abara', 'tapioca', 'espetinho', 'pipoca', 'sorvete', 'picole', 'acai', 'agua de coco', 'refrigerante', 'refri', 'padaria',
    'pao', 'cafe', 'cafezinho', 'doce', 'chocolate', 'biscoito', 'bolacha', 'misto', 'sanduiche', 'suco', 'comi', 'comemos', 'na rua']],
  [['Lazer', 'Lazer'], ['lazer', 'cinema', 'show', 'passeio', 'bar', 'festa', 'praia', 'cerveja', 'comida', 'marmita']],
  // Assinaturas
  [['YouTube Music', 'Assinaturas'], ['youtube music', 'youtube', 'yt music']],
  [['Globoplay', 'Assinaturas'], ['globoplay', 'globo play']],
  [['Prime Video', 'Assinaturas'], ['prime video', 'prime', 'amazon prime']],
  [['Assinaturas', 'Assinaturas'], ['assinatura', 'netflix', 'spotify', 'disney', 'icloud', 'mensalidade do app']],
  // Investimento e Corpo e saúde
  [['Curso', 'Investimento'], ['curso', 'faculdade', 'aula', 'livro', 'apostila', 'mentoria']],
  [['Academia', 'Corpo e saúde'], ['academia', 'personal', 'suplemento', 'whey', 'creatina']],
  [['Exames e consultas', 'Corpo e saúde'], ['exame', 'exames', 'consulta', 'medico', 'dentista', 'laboratorio']],
  [['Farmácia', 'Corpo e saúde'], ['farmacia', 'drogaria', 'remedio', 'remedios', 'vitamina']],
  [['Corpo e saúde', 'Corpo e saúde'], ['saude', 'plano de saude']],
  // Confeitaria (os bolos)
  [['Topo de bolo', 'Confeitaria'], ['topo de bolo', 'topo', 'topper', 'toppers']],
  [['Embalagens', 'Confeitaria'], ['embalagem', 'embalagens', 'caixa de bolo', 'caixas de bolo', 'caixinha', 'caixinhas', 'base de bolo', 'cake board', 'saquinho', 'saquinhos', 'forminha', 'forminhas']],
  [['Decoração', 'Confeitaria'], ['confeito', 'confeitos', 'granulado', 'corante', 'corantes', 'glitter comestivel', 'pasta americana', 'chantilly', 'perolas', 'papel de arroz']],
  [['Utensílios e formas', 'Confeitaria'], ['forma de bolo', 'formas de bolo', 'assadeira', 'espatula', 'bico de confeitar', 'saco de confeitar', 'batedeira', 'bailarina', 'utensilio', 'utensilios']],
  [['Insumos', 'Confeitaria'], ['insumo', 'insumos', 'confeitaria', 'farinha', 'trigo', 'leite condensado', 'creme de leite', 'acucar', 'fermento', 'manteiga', 'margarina',
    'ovos', 'cacau', 'chocolate em po', 'chocolate nobre', 'barra de chocolate', 'recheio', 'massa de bolo', 'pro bolo', 'para o bolo', 'pros bolos', 'para os bolos', 'bolo', 'bolos']],
  // Compras
  [['Roupas', 'Compras'], ['roupa', 'roupas', 'camisa', 'camiseta', 'calca', 'bermuda', 'vestido', 'sapato', 'tenis', 'chinelo', 'sandalia', 'cueca', 'calcinha', 'sutia', 'meia']],
  [['Presentes', 'Compras'], ['presente', 'presentes', 'lembrancinha']],
  [['Eletrônicos', 'Compras'], ['eletronico', 'eletronicos', 'celular', 'fone', 'notebook', 'carregador', 'cabo', 'tv', 'televisao', 'videogame']],
  [['Compras', 'Compras'], ['shopping', 'loja', 'perfume', 'maquiagem', 'compras']],
  [['Dívidas', 'Dívidas'], ['divida', 'parcela do emprestimo']],
  // receitas
  [['Hora extra', 'Dinheiro'], ['hora extra', 'horas extras', 'extra']],
  [['Salário', 'Dinheiro'], ['salario', 'pagamento do mes']],
  [['Vendas Confeitaria', 'Dinheiro'], ['confeitaria', 'bolo', 'bolos', 'doces', 'docinho', 'docinhos', 'brigadeiro', 'encomenda']],
  [['Serviços', 'Dinheiro'], ['servico', 'servicos', 'freela', 'bico', 'trabalho extra']],
  [['Rendimentos', 'Dinheiro'], ['rendimento', 'rendimentos', 'rendeu', 'juros', 'dividendo', 'dividendos', 'cdb', 'poupanca']],
  [['Dinheiro – Outros', 'Dinheiro'], ['presente', 'pix de', 'dinheiro']],
  [['Empréstimo', 'Empréstimo'], ['emprestimo']],
];

// palavras que não identificam um banco ("Banco Nubank" é achado por "nubank")
const GENERICAS = new Set(['banco', 'conta', 'contas', 'cartao', 'credito', 'debito', 'corrente', 'poupanca', 'carteira', 'digital', 'de', 'do', 'da', 'dos', 'das', 'e', 'meu', 'minha']);

function temPalavra(t: string, p: string) {
  return new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t);
}

const ACENTOS: Record<string, string> = { mae: 'Mãe', irma: 'Irmã', irmao: 'Irmão', avo: 'Avó', vo: 'Vó', vovo: 'Vovó', sogra: 'Sogra', sogro: 'Sogro', joao: 'João', jose: 'José', antonio: 'Antônio', conceicao: 'Conceição' };
const ANTES_NOME = new Set(['a', 'o', 'as', 'os', 'minha', 'meu', 'minhas', 'meus', 'uma', 'um', 'pra', 'para', 'pro', 'nossa', 'nosso', 'dona', 'seu']);
const FIM_NOME = new Set(['de', 'do', 'da', 'dos', 'das', 'no', 'na', 'com', 'pelo', 'pela', 'via', 'hoje', 'ontem', 'anteontem', 'reais', 'real', 'r$', 'que', 'e', 'pix', 'agora', 'porque', 'pq']);
/** "minha mae do nubank" -> "Mãe"; "o joao silva" -> "João Silva" */
function nomePessoa(trecho: string): string | null {
  const ws = trecho.replace(/[,.;!?]/g, ' ').split(/\s+/).filter(Boolean);
  while (ws.length && ANTES_NOME.has(ws[0])) ws.shift();
  const nome: string[] = [];
  for (const w of ws) { if (FIM_NOME.has(w) || /\d/.test(w) || nome.length === 3) break; nome.push(w); }
  if (!nome.length || nome.join('').length < 2) return null;
  return nome.map((w) => ACENTOS[w] ?? w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function apelidos(x: Nomeado): string[] {
  const out = new Set<string>();
  for (const s of [x.nome, x.instituicao ?? '']) {
    const n = normalizar(s).replace(/[–-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (n.length >= 2) out.add(n);
    const palavras = n.split(' ').filter((w) => w.length > 0 && !['de', 'do', 'da', 'dos', 'das', 'e'].includes(w));
    if (palavras.length >= 2) out.add(palavras.map((w) => w[0]).join('')); // "banco do brasil" -> "bb"
    for (const w of palavras) if (w.length >= 3 && !GENERICAS.has(w)) out.add(w); // "banco nubank" -> "nubank"
  }
  return [...out];
}

/** acha o item citado no texto (o apelido mais longo vence); devolve id e posição */
function acharCitado(t: string, itens: Nomeado[]): { id: string; pos: number; fim: number } | null {
  let melhor: { id: string; pos: number; fim: number; tam: number } | null = null;
  for (const it of itens) {
    for (const a of apelidos(it)) {
      const re = new RegExp(`(^|[^a-z0-9])(${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})([^a-z0-9]|$)`);
      const m = re.exec(t);
      if (m) {
        const pos = m.index + m[1].length;
        if (!melhor || a.length > melhor.tam) melhor = { id: it.id, pos, fim: pos + a.length, tam: a.length };
      }
    }
  }
  return melhor;
}

/** Categoria pelo texto ("Internet - FBNet" -> Internet – FBNet). Usado no chat e nas contas a pagar. */
export function categoriaDoTexto(texto: string, categorias: Contexto['categorias'], tipoCat: 'receita' | 'despesa'): string | null {
  const t = normalizar(texto);
  // fornecedor cadastrado manda: "fbnet" é Internet
  for (const c of categorias) if (c.tipo === tipoCat && c.fornecedores?.some((f) => f.nome.trim().length > 2 && temPalavra(t, normalizar(f.nome).trim()))) return c.id;
  let melhor: { pos: number; id: string } | null = null;
  for (const [nomes, chaves] of CATEGORIAS) {
    const cat = nomes.map((nome) => categorias.find((c) => c.tipo === tipoCat && normalizar(c.nome) === normalizar(nome))).find(Boolean);
    if (!cat) continue;
    for (const k of chaves) {
      if (!temPalavra(t, k)) continue;
      const pos = t.search(new RegExp(`(^|[^a-z0-9])${k}`));
      if (!melhor || pos < melhor.pos) melhor = { pos, id: cat.id };
    }
  }
  // o nome da própria categoria também vale ("gastei com lazer")
  if (!melhor) for (const c of categorias) if (c.tipo === tipoCat && temPalavra(t, normalizar(c.nome))) { melhor = { pos: 0, id: c.id }; break; }
  return melhor?.id ?? null;
}

export function interpretar(texto: string, ctx: Contexto): Proposta {
  const original = texto.normalize('NFC').trim();
  const t = normalizar(original);
  const apagar: [number, number][] = []; // trechos que saem da descrição
  const marca = (m: RegExpExecArray | null, grupo = 0) => {
    if (!m) return;
    const ini = m.index + (grupo ? m[0].indexOf(m[grupo]) : 0);
    apagar.push([ini, ini + m[grupo].length]);
  };

  // parcelas e valor
  let parcelas = 1;
  let valorTotal: number | null = null;
  const vMil = (m: string, mil?: string) => { const c = lerNumero(m); return c === null ? null : mil ? c * 1000 : c; };
  let m: RegExpExecArray | null;
  // "3x de 170", "em 3 vezes de 170", "parcelei em 3 de 170"
  if ((m = new RegExp(String.raw`(?:(?:parcel\w*|dividi\w*)\s+)?(?:em\s+)?(\d{1,2})\s*(?:x\s*(?:de\s+|cada\s+)?|(?:vezes|parcelas?)\s*(?:de|cada)\s+)(?:r\$\s*)?${NUM}(\s*mil)?(?:\s*reais)?(?!\s*(?:no|na)\s+total)`).exec(t))
    || (m = new RegExp(String.raw`(?:parcel\w*|dividi\w*)\s+(?:em\s+)?(\d{1,2})\s+de\s+(?:r\$\s*)?${NUM}(\s*mil)?(?:\s*reais)?`).exec(t))) {
    parcelas = Number(m[1]);
    const cada = vMil(m[2], m[3]);
    valorTotal = cada === null ? null : cada * parcelas;
    marca(m);
  } else if ((m = new RegExp(String.raw`(?:r\$\s*)?${NUM}(\s*mil)?(?:\s*reais)?\s*(?:,?\s*(?:parcelad[oa]s?|dividid[oa]s?|parcelei|dividi))?\s*em\s+(\d{1,2})\s*(?:x|vezes|parcelas?)`).exec(t))) {
    valorTotal = vMil(m[1], m[2]);
    parcelas = Number(m[3]);
    marca(m);
  } else {
    if ((m = /(?:parcel\w*|dividi\w*)\s+(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)?/.exec(t))
      || (m = /\b(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas)\b/.exec(t))) { parcelas = Number(m[1]); marca(m); }
  }

  // data
  let dia = ctx.hoje;
  let semDatas = t.replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, (s) => ' '.repeat(s.length)).replace(/\bdia\s+\d{1,2}\b/g, (s) => ' '.repeat(s.length));
  // o "3x" das parcelas não é o valor
  for (const [a, b] of apagar) semDatas = semDatas.slice(0, a) + ' '.repeat(b - a) + semDatas.slice(b);
  if ((m = /\banteontem\b/.exec(t))) { dia = somarDias(ctx.hoje, -2); marca(m); }
  else if ((m = /\bontem\b/.exec(t))) { dia = somarDias(ctx.hoje, -1); marca(m); }
  else if ((m = /\bhoje\b/.exec(t))) marca(m);
  if ((m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(t))) {
    const [a, mm] = [Number(m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : ctx.hoje.slice(0, 4)), Number(m[2])];
    const d = Number(m[1]);
    if (mm >= 1 && mm <= 12 && d >= 1 && d <= 31) dia = `${a}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    marca(m);
  } else if ((m = /\bdia\s+(\d{1,2})\b/.exec(t))) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) {
      let ym = ctx.hoje.slice(0, 7);
      if (d > Number(ctx.hoje.slice(8))) ym = somarDias(`${ym}-01`, -1).slice(0, 7); // dia ainda não chegou: mês passado
      dia = `${ym}-${String(d).padStart(2, '0')}`;
    }
    marca(m);
  }

  // valor simples
  if (valorTotal === null) {
    const re = new RegExp(String.raw`(?:r\$\s*)?${NUM}(\s*mil)?(?:\s*(?:reais|real|conto|pila))?`, 'g');
    const achados: { v: number | null; m: RegExpExecArray; forte: boolean }[] = [];
    let x: RegExpExecArray | null;
    while ((x = re.exec(semDatas))) {
      const forte = /r\$|reais|real|conto|pila|mil/.test(x[0]);
      achados.push({ v: vMil(x[1], x[2]), m: x, forte });
    }
    // sem "reais"/"R$": prefere o número depois de "por/de/custou"; senão o maior (3 bolos por 150 -> 150)
    const antes = (a: { m: RegExpExecArray }) => /(por|de|custou|deu|foi|valor)\s*$/.test(semDatas.slice(0, a.m.index));
    const esc = achados.find((a) => a.forte) ?? achados.find(antes) ?? [...achados].sort((a, b) => (b.v ?? 0) - (a.v ?? 0))[0];
    if (esc) { valorTotal = esc.v; marca(esc.m); }
  }

  // tipo
  const verboTransf = /\b(pix|transferi|transferencia|transfiro|mandei|enviei|passei|movi)\b/.test(t);
  const entrada = /\b(recebi|ganhei|entrou|caiu|receb\w*|rendeu|vendi)\b/.test(t) || /\bsalario\b/.test(t) && !/\bpaguei\b/.test(t);
  let tipo: TipoProposta = 'saida';
  let contaId: string | null = null;
  let destinoId: string | null = null;
  let cartaoId: string | null = null;
  let formaDuvida = false;

  // "saquei 100 do nubank": do banco para a conta de dinheiro em mãos
  const carteira = ctx.contas.find((c) => c.tipo === 'dinheiro');
  if (carteira && /\b(saquei|saque|sacamos|saquei|tirei no caixa|retirei)\b/.test(t)) {
    const o = acharCitado(t, ctx.contas.filter((c) => c.id !== carteira.id));
    tipo = 'transferencia'; contaId = o?.id ?? null; destinoId = carteira.id;
  }
  const divisor = /\s(para|pra|pro|p\/|pa)\s/.exec(t);
  let transfSemOrigem = false;
  if (tipo !== 'transferencia' && verboTransf && divisor) {
    const o = acharCitado(t.slice(0, divisor.index), ctx.contas);
    const d = acharCitado(t.slice(divisor.index + divisor[0].length), ctx.contas);
    if (o && d && o.id !== d.id) {
      tipo = 'transferencia'; contaId = o.id; destinoId = d.id;
    } else if (d && !o && /\b(transferi|transferencia|passei|movi)\b|\bpara (a )?(minha )?conta\b|\bpra (a )?(minha )?conta\b/.test(t)) {
      // "transferi 100 pro nubank": dinheiro indo para uma conta nossa; falta saber de onde saiu
      tipo = 'transferencia'; destinoId = d.id; transfSemOrigem = true;
    }
  }
  // "fiz um pix de 50 pra minha mãe": Pix para uma PESSOA (conta que só recebe). Não vale para loja/serviço.
  let novaPessoa: string | null = null;
  let pessoaNome: string | null = null;
  const pessoas = ctx.pessoas ?? [];
  if (tipo !== 'transferencia' && !entrada && divisor && /\b(pix|mandei|enviei|transferi|dei|doei)\b/.test(t) && !/\b(paguei|comprei|gastei)\b/.test(t)) {
    const depois = t.slice(divisor.index + divisor[0].length);
    const p = acharCitado(depois, pessoas);
    const generico = /\b(alguem|uma pessoa|pessoa|morador|ajuda|ajudar|pedinte|desconhecido)\b/.test(depois);
    const outras = pessoas.find((x) => normalizar(x.nome).includes('outras'));
    const nome = p ? null : nomePessoa(depois);
    // "pro nubank" é conta nossa; "pra minha mãe do nubank" não (o banco vem depois do nome)
    const citado = acharCitado(depois, ctx.contas) ?? acharCitado(depois, ctx.cartoes);
    const ehNosso = !p && !generico && citado !== null && depois.slice(0, citado.pos).split(/\s+/).filter(Boolean).every((w) => ANTES_NOME.has(w));
    const ehLoja = nome !== null && CATEGORIAS.some(([, chaves]) => chaves.some((k) => temPalavra(normalizar(nome), k)));
    if (!ehNosso && (p || generico || (nome && !ehLoja))) {
      tipo = 'transferencia';
      const alvo = p ? pessoas.find((x) => x.id === p.id) : generico ? outras : undefined;
      destinoId = alvo?.id ?? null;
      pessoaNome = alvo?.nome ?? (generico ? 'Outras pessoas' : nome);
      if (!destinoId) novaPessoa = pessoaNome;
      contaId = acharCitado(t.slice(0, divisor.index), ctx.contas)?.id ?? acharCitado(depois, ctx.contas)?.id ?? null;
    }
  }
  if (tipo !== 'transferencia') {
    const cartaoCitado = acharCitado(t, ctx.cartoes);
    const contaCitada = acharCitado(t, ctx.contas);
    const debito = /\bdebito\b/.test(t);
    const falaCartao = /\b(credito|fatura)\b/.test(t) || (/\bcartao\b/.test(t) && !debito) || parcelas > 1;
    const falaConta = /\b(conta|debito|pix|dinheiro|saldo|boleto)\b/.test(t);
    if (entrada) {
      tipo = 'entrada'; contaId = contaCitada?.id ?? null;
    } else if (falaCartao || (cartaoCitado && !(falaConta && contaCitada))) {
      tipo = 'cartao'; cartaoId = cartaoCitado?.id ?? null;
      if (cartaoCitado) apagar.push([cartaoCitado.pos, cartaoCitado.fim]);
      // "no nubank" sem dizer crédito/débito, e existe conta E cartão com esse nome: pergunta
      if (!falaCartao && contaCitada) { contaId = contaCitada.id; formaDuvida = true; }
    } else {
      tipo = 'saida'; contaId = contaCitada?.id ?? null;
    }
    if (tipo !== 'cartao' && contaCitada) apagar.push([contaCitada.pos, contaCitada.fim]);
  }

  // categoria
  const categoriaId = tipo === 'transferencia' ? null : categoriaDoTexto(t, ctx.categorias, tipo === 'entrada' ? 'receita' : 'despesa');

  // descrição: o que sobra da frase sem valor, datas, cartão/conta e verbos
  let descricao: string;
  if (tipo === 'transferencia') descricao = pessoaNome ? `Pix para ${pessoaNome}` : /\bpix\b/.test(t) ? 'Pix' : 'Transferência';
  else {
    const chars = [...original];
    const mesmoTamanho = chars.length === t.length;
    const base = mesmoTamanho ? chars : [...t];
    for (const [a, b] of apagar) for (let i = a; i < b && i < base.length; i++) base[i] = ' ';
    const VAZIAS = new Set(['comprei', 'gastei', 'paguei', 'fiz', 'foi', 'eu', 'um', 'uma', 'de', 'do', 'da', 'no', 'na', 'nos', 'nas', 'com', 'e', 'em', 'reais', 'real',
      'r$', 'gasto', 'compra', 'pix', 'conta', 'cartao', 'credito', 'debito', 'parcelei', 'parcelado', 'parcelada', 'que', 'o', 'a', 'pra', 'para', 'pro', 'recebi', 'ganhei',
      'entrou', 'caiu', 'meu', 'minha', 'hoje', 'ontem', 'anteontem', 'via', 'pelo', 'pela', 'ai', 'mais', 'tambem', 'dividi', 'vezes', 'x',
      'pago', 'paga', 'pagou', 'esse', 'este', 'nesse', 'neste', 'mes', 'troquei', 'comi', 'comemos', 'tomei', 'bebi', 'lanchei', 'gastamos', 'gastou', 'comprou', 'compramos', 'os', 'as', 'total', 'valor']);
    const nomesCat = new Set(ctx.categorias.map((c) => normalizar(c.nome)));
    const trechos = base.join('').split(/[,;.!?]|\s+e\s+/).map((tr) => {
      const ws = tr.trim().split(/\s+/).filter(Boolean);
      while (ws.length && VAZIAS.has(normalizar(ws[0]))) ws.shift();
      while (ws.length && VAZIAS.has(normalizar(ws[ws.length - 1]))) ws.pop();
      return ws.join(' ');
    }).filter((tr) => tr.length > 1 && !nomesCat.has(normalizar(tr))); // ", lazer" é a categoria, não descrição
    descricao = trechos.join(', ').slice(0, 120);
    if (!descricao) descricao = ctx.categorias.find((c) => c.id === categoriaId)?.nome ?? (tipo === 'entrada' ? 'Entrada' : 'Compra');
    descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1);
  }

  // padrões e dúvidas
  const duvidas: Proposta['duvidas'] = [];
  if (valorTotal === null) duvidas.push('valor');
  if (tipo === 'cartao' && !cartaoId) { if (ctx.cartoes.length === 1) cartaoId = ctx.cartoes[0].id; else duvidas.push('cartao'); }
  if ((tipo === 'saida' || tipo === 'entrada') && !contaId) { if (ctx.contas.length === 1) contaId = ctx.contas[0].id; else duvidas.push('conta'); }
  if (tipo === 'transferencia' && !transfSemOrigem && !contaId && pessoaNome && ctx.contas.length === 1) contaId = ctx.contas[0].id;
  if (tipo === 'transferencia' && (transfSemOrigem || !contaId)) duvidas.push('conta');
  if (tipo !== 'transferencia' && !categoriaId) duvidas.push('categoria');
  if (formaDuvida) duvidas.push('forma');
  if (parcelas < 1 || parcelas > 48) parcelas = 1;

  return { tipo, valorTotal, parcelas, contaId, destinoId, cartaoId, categoriaId, dia, descricao, duvidas, novaPessoa };
}

/** mês (AAAA-MM-01) da fatura em que a compra cai, mesma regra do banco */
export function competenciaCompra(dia: string, fech: number, venc: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  let soma = (d > Math.min(fech, ultimo) ? 1 : 0) + (venc <= fech ? 1 : 0);
  let ano = a, mes = m;
  while (soma-- > 0) { mes++; if (mes > 12) { mes = 1; ano++; } }
  return `${ano}-${String(mes).padStart(2, '0')}-01`;
}
