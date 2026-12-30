// O que a pessoa quer dizer no chat: lançar dinheiro (assistente.ts), criar contas a pagar futuras,
// registrar o check-in, registrar estudo ou perguntar algo dos relatórios. Tudo local, sem serviço de fora.
import { categoriaDoTexto, lerNumero, normalizar, type Contexto } from './assistente';
import { inicioSemana, somarDias, ultimoDiaMes } from './datas';
import type { Dieta } from './tipos';
import { entenderConversa, type Conversa } from './conversa';
import { pedeLancados, quantasDoTexto, termoDaBusca } from './lancados';

export interface CtxChat {
  hoje: string;
  uid: string;
  categorias: Contexto['categorias'];
  membros: { id: string; nome: string }[];
  treinos: string[];
  cardios: string[];
  materias: { id: string; nome: string }[];
  /** última pergunta respondida: permite "e mês passado?", "e a Ana?" */
  anterior?: Pergunta | null;
  /** descrições já lançadas, contas e cartões (sem acento, minúsculas): "yan dark" sozinho ainda é lançamento */
  conhecidas?: string[];
}

export interface ItemConta { descricao: string; categoriaId: string | null; valor: number | null; vencimento: string; diaInformado: boolean }
export interface PropostaContas { itens: ItemConta[]; vezes: number; mensal?: boolean; valorAte?: string; /** número da próxima parcela: 5 com 2 vezes = 5/6 e 6/6 */ primeira?: number }
export interface PropostaCheckin {
  dia: string; treino: boolean | null; treinoTipo: string | null; treinoKcal: number | null;
  cardios: { tipo: string; minutos: number; kcal?: number }[]; dieta: Dieta | null; dietaKcal: number | null; agua: 'tudo' | number | null;
  treinoMin?: number; feriado?: boolean;
}
export interface PropostaLembrete { titulo: string; dia: string; anual: boolean; tipo: 'lembrete' | 'data' }
export interface PropostaEstudo { dia: string; materia: string; materiaId: string | null; minutos: number | null }
export type AssuntoRotina = 'treinos' | 'cardio' | 'estudos' | 'agua' | 'peso' | 'calorias' | 'saldo' | 'cartoes' | 'vencer' | 'comparar';
export type Assunto = 'gastos' | 'entradas' | 'pagamentos' | 'confeitaria' | 'resumo' | 'lancados' | AssuntoRotina;
export interface Pergunta {
  assunto: Assunto; pessoa: string | 'casal'; de: string; ate: string; rotulo: string; categoriaId: string | null;
  // só em "lancados"
  so?: 'compras' | 'tudo'; busca?: string; quantas?: number | null; porLancamento?: boolean; semPeriodo?: boolean;
}

export type Intencao =
  | { tipo: 'contas'; p: PropostaContas }
  | { tipo: 'checkin'; p: PropostaCheckin }
  | { tipo: 'estudo'; p: PropostaEstudo }
  | { tipo: 'lembrete'; p: PropostaLembrete }
  | { tipo: 'pergunta'; p: Pergunta }
  | { tipo: 'conversa'; c: Conversa }
  | { tipo: 'lancamento' }
  | { tipo: 'naoEntendi'; pergunta: boolean };

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DINHEIRO = /\b(reais|real|r\$|pix|cartao|credito|debito|boleto|fatura|parcel\w*)\b|r\$/;
const pad = (n: number) => String(n).padStart(2, '0');
const primeiraMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "janeiro 2027", "jan/27", "em março" (próximo março), "10/01/2027" -> { ano, mes, dia? } */
function lerMes(t: string, hoje: string): { ano: number; mes: number; dia: number | null; ini: number; fim: number } | null {
  const ah = Number(hoje.slice(0, 4)), mh = Number(hoje.slice(5, 7));
  let m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    const mes = Number(m[2]); let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ah;
    if (!m[3] && mes < mh) ano++;
    return { ano, mes, dia: Number(m[1]), ini: m.index, fim: m.index + m[0].length };
  }
  const nomes = `${MESES.join('|')}|(?:${MESES_CURTOS.join('|')})(?=\\s*(?:\\/|de\\s+)?\\s*\\d{2,4}\\b)`;
  m = new RegExp(String.raw`\b(?:dia\s+(\d{1,2})\s+(?:de\s+)?)?(${nomes})\b(?:\s*(?:\/|de|do ano de)?\s*(\d{4}|\d{2})\b)?`).exec(t);
  if (!m) return null;
  const nome = m[2];
  const mes = (MESES.indexOf(nome) + 1) || (MESES_CURTOS.indexOf(nome.slice(0, 3)) + 1);
  let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ah;
  if (!m[3] && mes < mh) ano++;
  return { ano, mes, dia: m[1] ? Number(m[1]) : null, ini: m.index, fim: m.index + m[0].length };
}

function diaDoTexto(t: string, hoje: string): string {
  if (/\banteontem\b/.test(t)) return somarDias(hoje, -2);
  if (/\bontem\b/.test(t)) return somarDias(hoje, -1);
  const m = /\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})\b/.exec(t);
  if (m) {
    const ano = Number(hoje.slice(0, 4)), d = `${ano}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
    return d > hoje ? `${ano - 1}${d.slice(4)}` : d;
  }
  return hoje;
}

function minutosDoTexto(t: string): number | null {
  let m = /(\d{1,2})\s*h(?:oras?)?\s*(?:e\s*)?(\d{1,2})\s*(?:min|minutos?)?\b/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = /(\d+(?:[.,]5)?)\s*h(?:oras?)?\b/.exec(t))) return Math.round(Number(m[1].replace(',', '.')) * 60);
  if (/\buma hora e meia\b/.test(t)) return 90;
  if (/\bmeia hora\b/.test(t)) return 30;
  if (/\buma hora\b/.test(t)) return 60;
  if ((m = /(\d{1,3})\s*(?:min|minutos?|m)\b/.exec(t))) return Number(m[1]);
  return null;
}

// contas a pagar futuras
const PEDE_CONTA = /\b(vencimento|vence|vencem|vencendo|vencer|a pagar|contas? (?:pra|para) pagar|boletos?|conta futura)\b/;
const JA_PAGOU = /\b(paguei|pagamos|pagou|pago hoje|ja paguei)\b/;

/** "parcela 5 de 6", "5/6 parcelas", "já paguei 4 de 6", "faltam 2 de 6": em qual parcela está e quantas são. */
function parcelaDoTexto(t: string): { atual: number; total: number; trecho: string } | null {
  const N = String.raw`(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})`;
  const ler = (re: string, conta: (a: number, b: number) => number) => {
    const m = new RegExp(re).exec(t); if (!m) return null;
    const total = Number(m[2]), atual = conta(Number(m[1]), total);
    return atual >= 1 && atual <= total && total <= 60 ? { atual, total, trecho: m[0] } : null;
  };
  const P = String.raw`(?:\s+(?:parcelas|vezes))?\b`;
// "paguei 5/12" pode ser data: com barra, só vale se disser "parcela"
  const JA = String.raw`\b(?:ja\s+)?(?:paguei|pagamos)\s+(?:a\s+)?`;
  return ler(String.raw`${JA}(\d{1,2})\s+de\s+(\d{1,2})(?![\d/])${P}`, (a) => a + 1)
    ?? ler(String.raw`${JA}(?:parcelas?\s+)${N}(?![\d/])`, (a) => a + 1)
    ?? ler(String.raw`${JA}${N}\s+parcelas?\b`, (a) => a + 1)
    ?? ler(String.raw`\bfalta[mn]?\s+(?:parcelas?\s+)?${N}(?![\d/])${P}`, (a, b) => b - a + 1)
    ?? ler(String.raw`\b(?:(?:esta|estou|ja)\s+)?(?:na\s+)?parcelas?\s+(?:numero\s+)?${N}(?![\d/])`, (a) => a)
    ?? ler(String.raw`\b${N}\s+parcelas?\b`, (a) => a);
}

function contas(original: string, t: string, ctx: CtxChat): PropostaContas | null {
  const parc = parcelaDoTexto(t);
  if (parc) t = t.replace(parc.trecho, ' ');
  // "até junho", "até o mês 6", "até 06/2027": até quando o valor vale (só na cobrança mensal)
  const mAte = new RegExp(String.raw`\bate\s+(?:o\s+)?(?:(?:fim|final)\s+de\s+)?(?:mes\s+(?:de\s+)?(\d{1,2})\b|(?:mes\s+de\s+)?(${MESES.join('|')})\b|(\d{1,2})(?=\/\d{4}))(?:\s*(?:\/|de)?\s*(\d{4})\b)?`).exec(t);
  const mensal = /\b(todo mes|todos os meses|mensal|mensalmente)\b/.test(t) || (!!mAte && /\bcobr(e|ar)\b/.test(t));
  const parcelada = !!parc && /\bdia \d{1,2}\b/.test(t) && !/\b(cartao|credito|gastei|comprei)\b/.test(t);
  if (!(PEDE_CONTA.test(t) || parcelada || (mensal && /\b(dia \d{1,2}|cobrar?)\b/.test(t))) || JA_PAGOU.test(t)) return null;
  let resto = t, valorAte: string | undefined;
  if (mensal && mAte) {
    const n = Number(mAte[1] ?? mAte[3]) || MESES.indexOf(mAte[2]) + 1;
    if (n >= 1 && n <= 12) {
      const a = Number(mAte[4]) || Number(ctx.hoje.slice(0, 4)) + (n < Number(ctx.hoje.slice(5, 7)) ? 1 : 0);
      valorAte = ultimoDiaMes(`${a}-${pad(n)}`);
      resto = t = `${t.slice(0, mAte.index)} ${t.slice(mAte.index + mAte[0].length)}`;
    }
  }
  const mes = lerMes(t, ctx.hoje);
  if (mes) resto = resto.slice(0, mes.ini) + ' ' + resto.slice(mes.fim);
  let dia = mes?.dia ?? null;
  const md = /\bdia\s+(\d{1,2})\b/.exec(resto);
  if (md) { dia = Number(md[1]); resto = resto.replace(md[0], ' '); }
  let vezes = 1;
  const mv = /\b(\d{1,2})\s*(?:x|vezes|meses)\b|\b(todo mes|todos os meses|o ano todo|ano inteiro|mensal)\b/.exec(resto);
  if (mv) { vezes = mv[1] ? Math.min(60, Math.max(1, Number(mv[1]))) : 12; resto = resto.replace(mv[0], ' '); }
  if (parc) vezes = parc.total - parc.atual + 1;
  const ano = mes?.ano ?? Number(ctx.hoje.slice(0, 4));
  const numMes = mes?.mes ?? Number(ctx.hoje.slice(5, 7));
  const chaveMes = `${ano}-${pad(numMes)}`;
  const ultimo = Number(ultimoDiaMes(chaveMes).slice(8));
  let venc = `${chaveMes}-${pad(Math.min(dia ?? 10, ultimo))}`;
  // "todo mês dia 15" dito no dia 22 começa no mês que vem
  if (mensal && !mes && venc < ctx.hoje) {
    const prox = numMes === 12 ? `${ano + 1}-01` : `${ano}-${pad(numMes + 1)}`;
    venc = `${prox}-${pad(Math.min(dia ?? 10, Number(ultimoDiaMes(prox).slice(8))))}`;
  }
  resto = resto
    .replace(new RegExp(PEDE_CONTA.source, 'g'), ' ')
    .replace(/\b(lance|lanca|lancar|lancem|crie|criar|cria|registre|registrar|adicione|adicionar|coloque|colocar|cadastre|cadastrar|agende|agendar|anote|cobre|cobrar|mensalmente)\b/g, ' ')
    .replace(/\b(despesas?|contas?|ambos|ambas|todas|todos|cada|as duas|os dois|as|os|o|a|de|da|do|das|dos|em|no|na|para|pra|pro|vencimento|com|valor|ainda|sem)\b/g, ' ');
  const partes = resto.split(/(?<!\d),|,(?!\d)|\s+e\s+|;|\+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => /[a-z0-9]/.test(x));
  if (!partes.length) return null;
  // "água, embasa, 120": fornecedor e valor soltos pertencem ao nome que veio antes
  const pedacos: string[] = [];
  for (const x of partes) {
    const antes = pedacos[pedacos.length - 1];
    const cat = antes ? ctx.categorias.find((c) => c.id === categoriaDoTexto(antes, ctx.categorias, 'despesa')) : undefined;
    if (antes && !/[a-z]/.test(x)) { if (!/\d/.test(antes)) pedacos[pedacos.length - 1] = `${antes} ${x}`; }
    else if (cat?.fornecedores?.some((f) => x.replace(/[\d.,]+/g, ' ').trim() === normalizar(f.nome).trim())) pedacos[pedacos.length - 1] = `${antes} ${x}`;
    else if (/[a-z]/.test(x)) pedacos.push(x);
  }
  if (!pedacos.length) return null;
  const itens: ItemConta[] = pedacos.map((p) => {
    const mn = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*reais)?/.exec(p);
    const valor = mn ? lerNumero(mn[1]) : null;
    const nome = (mn ? p.replace(mn[0], ' ') : p).replace(/\s+/g, ' ').trim();
    const cat = categoriaDoTexto(nome, ctx.categorias, 'despesa');
    const catNome = ctx.categorias.find((c) => c.id === cat)?.nome;
    // usa o nome escrito pela pessoa, com a mesma grafia do original quando der
    const i = normalizar(original).indexOf(nome);
    const escrito = i >= 0 ? original.slice(i, i + nome.length) : nome;
    const c = ctx.categorias.find((x) => x.id === cat);
    const forn = c?.fornecedores?.find((f) => ` ${nome} `.includes(` ${normalizar(f.nome).trim()} `)) ?? (c?.fornecedores?.length === 1 && normalizar(c.nome) === nome ? c.fornecedores[0] : undefined);
    if (c && forn) return { descricao: `${c.nome} – ${forn.nome}`, categoriaId: cat, valor, vencimento: venc, diaInformado: dia !== null };
    return { descricao: primeiraMaiuscula(catNome && normalizar(catNome).startsWith(nome) ? catNome : escrito), categoriaId: cat, valor, vencimento: venc, diaInformado: dia !== null };
  });
  return { itens, vezes, mensal: mensal && !parc, ...(valorAte ? { valorAte } : {}), ...(parc && parc.atual > 1 ? { primeira: parc.atual } : {}) };
}

// check-in
const PEDE_CHECKIN = /\b(treinei|nao treinei|treino de|check.?in|bebi|agua|dieta|refeicao livre|ref livre|kcal|calorias?|corri|caminhei|pedalei|nadei|cardio|esteira|bicicleta|caminhada|corrida)\b/;

const FERIADO = /\bacademia\s+(?:\w+\s+){0,2}fech\w+|\bfech\w+ a academia\b|^(?:hoje\s+|ontem\s+)?(?:foi\s+|e\s+|era\s+|teve\s+)?feriado\b/;

function checkin(t: string, ctx: CtxChat): PropostaCheckin | null {
  const feriado = FERIADO.test(t) && !/\b(gast\w+|pag\w+|compr\w+)\b/.test(t);
  if (!(PEDE_CHECKIN.test(t) || feriado) || DINHEIRO.test(t) || /\bestudei\b/.test(t)) return null;
  const p: PropostaCheckin = { dia: diaDoTexto(t, ctx.hoje), treino: null, treinoTipo: null, treinoKcal: null, cardios: [], dieta: null, dietaKcal: null, agua: null };
  if (/\bnao treinei\b|\bsem treino\b/.test(t)) p.treino = false;
  else if (/\b(treinei|treino de|fiz treino|malhei)\b/.test(t)) {
    p.treino = true;
    const achado = ctx.treinos.find((x) => normalizar(x).split(/\s+|,/).filter((w) => w.length > 3).some((w) => new RegExp(`\\b${w}\\b`).test(t)));
    if (achado) p.treinoTipo = achado;
    else {
      const m = /\b(?:treinei|treino de|malhei)\s+([a-z ]+?)(?=,|\.|\s+e\s+|\s+(?:gastei|queimei|comi|bebi|fiz|corri|hoje|ontem)\b|$)/.exec(t);
      const nome = m?.[1].replace(/^(de|o|a)\s+/, '').trim();
      if (nome) p.treinoTipo = primeiraMaiuscula(nome);
    }
  }
  if (feriado && !p.treino) { p.treino = false; p.feriado = true; }
  // cardios: tipos cadastrados + verbos comuns
  const verbos: [RegExp, string][] = [[/\bcorri\b/, 'Corrida'], [/\bcaminhei\b/, 'Caminhada'], [/\bpedalei\b/, 'Bicicleta'], [/\bnadei\b/, 'Natação']];
  const tipos = new Set<string>();
  for (const c of ctx.cardios) if (new RegExp(`\\b${normalizar(c)}\\b`).test(t)) tipos.add(c);
  for (const [re, nome] of verbos) if (re.test(t)) tipos.add(ctx.cardios.find((c) => normalizar(c) === normalizar(nome)) ?? nome);
  const min = minutosDoTexto(t);
  for (const tipo of tipos) p.cardios.push({ tipo, minutos: min ?? 30 });
  if (p.treino && !tipos.size && min) p.treinoMin = min;
  // calorias: "gastei/queimei 700 calorias" (treino ou cardio) e "comi 1700"
  const gasto = /\b(?:gastei|queimei|perdi)\s+(\d{2,5})\s*(?:kcal|calorias?|cal)?\b/.exec(t) ?? /\b(\d{2,5})\s*(?:kcal|calorias?)\s+(?:gastas?|queimadas?|no treino|de treino)\b/.exec(t);
  if (gasto) {
    const n = Number(gasto[1]);
    if (p.treino || !p.cardios.length) { p.treinoKcal = n; if (p.treino === null) p.treino = true; } else p.cardios[0].kcal = n;
  }
  const comi = /\b(?:comi|ingeri|consumi|comendo)\s+(?:umas?\s+)?(\d{3,5})\s*(?:kcal|calorias?|cal)?\b/.exec(t);
  if (comi) p.dietaKcal = Number(comi[1]);
  if (/\b(nao segui|fugi da dieta|sai da dieta|furei a dieta)\b/.test(t)) p.dieta = 'nao';
  else if (/\b(refeicao livre|ref\.? livre|jaquei|dia do lixo)\b/.test(t)) p.dieta = 'livre';
  else if (/\b(dieta parcial|parcialmente|mais ou menos a dieta|segui parcial)\b/.test(t)) p.dieta = 'parcial';
  else if (/\b(segui a dieta|segui dieta|dieta (?:ok|certa|certinha|em dia|100)|fiz a dieta)\b/.test(t)) p.dieta = 'seguiu';
  const ml = /\bbebi\s+(\d+(?:[.,]\d+)?)\s*(l|litros?|ml)\b/.exec(t);
  if (ml) { const n = Number(ml[1].replace(',', '.')); p.agua = Math.round(ml[2] === 'ml' ? n : n * 1000); }
  else if (/\b(bebi (?:toda|tudo|a agua toda|toda a agua|minha agua)|agua (?:certa|toda|ok|em dia|batida)|meta de agua|bati a (?:meta de )?agua)\b/.test(t)) p.agua = 'tudo';
  const algo = p.treino !== null || p.cardios.length || p.dieta || p.dietaKcal || p.agua !== null || p.treinoKcal;
  return algo ? p : null;
}

// lembretes
const PEDE_LEMBRETE = /\b(lembretes?|lembrar|lembre|lembra|nao (?:me )?deix\w+ (?:eu )?esquecer|data especial)\b/;
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

/** A data de um lembrete olha para a frente: "sexta", "dia 15", "20/01", "daqui a 3 dias". Devolve também o trecho lido. */
export function dataFutura(t: string, hoje: string): { dia: string; ini: number; fim: number } | null {
  const ah = Number(hoje.slice(0, 4)), mh = Number(hoje.slice(5, 7));
  const sai = (m: RegExpExecArray, dia: string) => ({ dia, ini: m.index, fim: m.index + m[0].length });
  const valida = (a: number, m: number, d: number) => { const x = `${a}-${pad(m)}`; return m >= 1 && m <= 12 && d >= 1 && d <= Number(ultimoDiaMes(x).slice(8)) ? `${x}-${pad(d)}` : null; };
  let m = /\bdepois de amanha\b/.exec(t); if (m) return sai(m, somarDias(hoje, 2));
  if ((m = /\bamanha\b/.exec(t))) return sai(m, somarDias(hoje, 1));
  if ((m = /\bhoje\b/.exec(t))) return sai(m, hoje);
  if ((m = /\b(?:daqui a|daqui|em)\s+(\d{1,3})\s+(dias?|semanas?)\b/.exec(t))) return sai(m, somarDias(hoje, Number(m[1]) * (m[2].startsWith('s') ? 7 : 1)));
  if ((m = new RegExp(String.raw`\b(?:dia\s+)?(\d{1,2})(?:\/(\d{1,2})|\s+de\s+(${MESES.join('|')}))(?:(?:\/|\s+de\s+)(\d{4}|\d{2}))?\b`).exec(t))) {
    const mes = m[2] ? Number(m[2]) : MESES.indexOf(m[3]) + 1, d = Number(m[1]);
    const a = m[4] ? Number(m[4].length === 2 ? `20${m[4]}` : m[4]) : ah;
    let dia = valida(a, mes, d);
    if (dia && !m[4] && dia < hoje) dia = valida(ah + 1, mes, d);
    if (dia) return sai(m, dia);
  }
  if ((m = /\bdia\s+(\d{1,2})\b/.exec(t))) {
    // o próximo mês que tem esse dia (31 pula fevereiro)
    for (let i = 0; i < 4; i++) { const x = mh - 1 + i, dia = valida(ah + Math.floor(x / 12), (x % 12) + 1, Number(m[1])); if (dia && dia >= hoje) return sai(m, dia); }
  }
  if ((m = new RegExp(String.raw`\b(?:(?:proxim[ao]|ess[ae]|est[ae])\s+)?(${SEMANA.join('|')})(?:[ -]feira)?(?:\s+que vem)?\b`).exec(t))) {
    const falta = (SEMANA.indexOf(m[1]) - new Date(`${hoje}T12:00`).getDay() + 7) % 7 || 7;
    return sai(m, somarDias(hoje, falta));
  }
  if ((m = /\b(?:semana que vem|proxima semana)\b/.exec(t))) return sai(m, somarDias(hoje, 7));
  return null;
}

function lembrete(original: string, t: string, hoje: string): PropostaLembrete | null {
  if (!PEDE_LEMBRETE.test(t) || /\b(quais|quanto|quantos|o que|tenho|temos)\b/.test(t)) return null;
  // corta sempre nos dois textos, para o título sair com os acentos que a pessoa escreveu
  let n = t, o = original;
  const corta = (ini: number, fim: number) => { n = `${n.slice(0, ini)} ${n.slice(fim)}`; o = `${o.slice(0, ini)} ${o.slice(fim)}`; };
  const anual = /\b(?:todo ano|todos os anos|anualmente)\b/.exec(n);
  if (anual) corta(anual.index, anual.index + anual[0].length);
  const d = dataFutura(n, hoje);
  if (d) corta(d.ini, d.fim);
  const comeco = /^[\s:,.-]*(?:por favor|crie|criar|cria|adicion\w+|coloc\w+|coloque|anot\w+|faca|fazer|marque|marcar|me|um|uma|novo|nova|o|a|lembretes?|lembrar|lembre|lembra|nao|deix\w+|eu|esquecer|data especial|de|do|da|para|pra|que|no|na|em)(?=[\s:,.-]|$)/;
  for (let m = comeco.exec(n); m; m = comeco.exec(n)) { n = n.slice(m[0].length); o = o.slice(m[0].length); }
  const fim = /(?:^|\s)(?:para|pra|no|na|em|de|do|da|dia|me|lembre|lembra|lembrar)[\s:,.-]*$/;
  for (let m = fim.exec(n); m; m = fim.exec(n)) { n = n.slice(0, m.index); o = o.slice(0, m.index); }
  const titulo = o.replace(/\s+/g, ' ').replace(/^[\s:,.-]+|[\s:,.-]+$/g, '').slice(0, 120);
  const especial = !!anual || /\b(aniversario|data especial|bodas)\b/.test(t);
  return { titulo: primeiraMaiuscula(titulo), dia: d?.dia ?? '', anual: especial, tipo: especial ? 'data' : 'lembrete' };
}

// estudo
function estudo(t: string, original: string, ctx: CtxChat): PropostaEstudo | null {
  if (!/\b(estudei|estudamos|estudo de|estudando)\b/.test(t) || DINHEIRO.test(t)) return null;
  const minutos = minutosDoTexto(t);
  const achada = ctx.materias.find((m) => new RegExp(`\\b${normalizar(m.nome)}\\b`).test(t));
  let materia = achada?.nome ?? '';
  if (!achada) {
    const m = /\b(?:estudei|estudamos|estudo de|estudando)\s+(?:\d+\s*(?:h|horas?|min|minutos?)\s*(?:e\s*\d+\s*min\w*)?\s*)?(?:de\s+|sobre\s+)?([a-z ]+?)(?=,|\.|\s+(?:por|durante|hoje|ontem|\d)|$)/.exec(t);
    const n = m?.[1].trim();
    if (n) { const i = normalizar(original).indexOf(n); materia = primeiraMaiuscula(i >= 0 ? original.slice(i, i + n.length) : n); }
  }
  return { dia: diaDoTexto(t, ctx.hoje), materia, materiaId: achada?.id ?? null, minutos };
}

// perguntas
const PERGUNTA = /^(quanto|quantos|quantas|qual|quais|como|o que|oque|me (?:diga|diz|fala|mostra|mostre)|mostra|mostre|resumo|(?:(?:crie|cria|criar|gere|gera|gerar|faz|faca|quero|ver) (?:um |o )?)?relatorio)\b|\?\s*$/;

function periodoDoTexto(t: string, hoje: string): { de: string; ate: string; rotulo: string } {
  const ah = Number(hoje.slice(0, 4)), mh = Number(hoje.slice(5, 7));
  const mesRot = (a: number, m: number) => ({ de: `${a}-${pad(m)}-01`, ate: ultimoDiaMes(`${a}-${pad(m)}`), rotulo: `em ${NOME_MES[m - 1]} de ${a}` });
  if (/\bhoje\b/.test(t)) return { de: hoje, ate: hoje, rotulo: 'hoje' };
  if (/\bontem\b/.test(t)) { const d = somarDias(hoje, -1); return { de: d, ate: d, rotulo: 'ontem' }; }
  if (/\bsemana passada\b/.test(t)) { const i = somarDias(inicioSemana(hoje), -7); return { de: i, ate: somarDias(i, 6), rotulo: 'na semana passada' }; }
  if (/\b(nessa|nesta|essa|esta) semana\b|\bna semana\b/.test(t)) return { de: inicioSemana(hoje), ate: hoje, rotulo: 'nesta semana' };
  if (/\bmes passado\b/.test(t)) return mh === 1 ? mesRot(ah - 1, 12) : mesRot(ah, mh - 1);
  if (/\b(nesse|neste|esse|este|no) ano\b|\bano todo\b/.test(t)) return { de: `${ah}-01-01`, ate: `${ah}-12-31`, rotulo: `em ${ah}` };
  if (/\bano passado\b/.test(t)) return { de: `${ah - 1}-01-01`, ate: `${ah - 1}-12-31`, rotulo: `em ${ah - 1}` };
  const mes = new RegExp(String.raw`\b(${MESES.join('|')})\b(?:\s*(?:de\s+)?(\d{4}))?`).exec(t);
  if (mes) { const m = MESES.indexOf(mes[1]) + 1; return mesRot(mes[2] ? Number(mes[2]) : (m > mh ? ah - 1 : ah), m); }
  const ano = /\b(?:em|no ano de)\s+(20\d{2})\b/.exec(t);
  if (ano) { const a = Number(ano[1]); return { de: `${a}-01-01`, ate: `${a}-12-31`, rotulo: `em ${a}` }; }
  return { ...mesRot(ah, mh), rotulo: 'neste mês' };
}

const DO_CASAL = /\b(nos dois|a gente|casal|gastamos|recebemos|pagamos|vendemos|ganhamos|treinamos|estudamos|bebemos|temos|devemos|juntos|nosso|nossa|do casal)\b/;
const EU = /\b(eu|gastei|recebi|paguei|vendi|ganhei|treinei|estudei|bebi|corri|queimei|comi|emagreci|engordei|meu|minha|meus|minhas|fiz)\b/;
const PERIODO = /\b(hoje|ontem|semana|mes|ano|20\d{2})\b/;

/** Quem a frase cita, ou null se não cita ninguém. */
function pessoaDoTexto(t: string, ctx: CtxChat): string | 'casal' | null {
  const cita = (n: string) => new RegExp(`\\b${normalizar(n.split(' ')[0])}\\b`).test(t);
  if (DO_CASAL.test(t)) return 'casal';
  const outro = ctx.membros.find((m) => m.id !== ctx.uid && cita(m.nome));
  if (outro) return outro.id;
  const eu = ctx.membros.find((m) => m.id === ctx.uid);
  return (eu && cita(eu.nome)) || EU.test(t) ? ctx.uid : null;
}

function assuntoRotina(t: string): AssuntoRotina | null {
  if (/\b(calorias?|kcal)\b/.test(t)) return 'calorias';
  if (/\b(vence|vencem|vencer|vencendo|a pagar|falta pagar|tenho (?:que|para|pra) pagar|temos (?:que|para|pra) pagar|pendentes?)\b/.test(t)) return 'vencer';
  const gasto = /\bgast\w*/.test(t);
  if (gasto && /\b(mais|menos|compar\w*|diferenca)\b/.test(t) && /\bpassad[oa]\b/.test(t)) return 'comparar';
  if (gasto || /\b(paguei|pagamos|recebi|entrou|custou)\b/.test(t)) return null;
  if (/\b(devo|devemos|devendo|faturas?)\b/.test(t)) return 'cartoes';
  if (/\b(saldo|nas? contas?|quanto (?:eu )?(?:tenho|temos)|quanto a gente tem)\b/.test(t)) return 'saldo';
  if (/\b(cardio|corri|corridas?|caminhadas?)\b/.test(t)) return 'cardio';
  if (/\b(trein\w*|malh\w*)\b/.test(t)) return 'treinos';
  if (/\b(estud\w*)\b/.test(t)) return 'estudos';
  if (/\b(agua|bebi|bebemos|bebeu)\b/.test(t)) return 'agua';
  if (/\b(peso|pesando|pesou|emagreci|engordei|emagreceu|engordou|quilos?|kg)\b/.test(t)) return 'peso';
  return null;
}

/** Contas a vencer olham para a frente: "essa semana" vai até domingo, "esse mês" até o fim do mês. */
function periodoAVencer(t: string, hoje: string) {
  if (/\bhoje\b/.test(t)) return { de: hoje, ate: hoje, rotulo: 'hoje' };
  if (/\bamanha\b/.test(t)) { const d = somarDias(hoje, 1); return { de: d, ate: d, rotulo: 'amanhã' }; }
  if (/\bsemana que vem|proxima semana\b/.test(t)) { const i = somarDias(inicioSemana(hoje), 7); return { de: i, ate: somarDias(i, 6), rotulo: 'na semana que vem' }; }
  if (/\bsemana\b/.test(t)) return { de: hoje, ate: somarDias(inicioSemana(hoje), 6), rotulo: 'até domingo' };
  if (/\b(mes que vem|proximo mes)\b/.test(t)) { const i = somarDias(ultimoDiaMes(hoje.slice(0, 7)), 1); return { de: i, ate: ultimoDiaMes(i.slice(0, 7)), rotulo: 'no mês que vem' }; }
  const mes = lerMes(t, hoje);
  if (mes) return { de: `${mes.ano}-${pad(mes.mes)}-01`, ate: ultimoDiaMes(`${mes.ano}-${pad(mes.mes)}`), rotulo: `em ${NOME_MES[mes.mes - 1]} de ${mes.ano}` };
  if (/\bmes\b/.test(t)) return { de: hoje, ate: ultimoDiaMes(hoje.slice(0, 7)), rotulo: 'até o fim do mês' };
  return { de: hoje, ate: somarDias(hoje, 15), rotulo: 'nos próximos 15 dias' };
}

/** Mês sem ano no que já foi lançado: o mais perto de hoje (em dezembro, "janeiro" é o que vem). */
function anoMaisPerto(mes: number, hoje: string): number {
  const ah = Number(hoje.slice(0, 4)), mh = Number(hoje.slice(5, 7)), longe = mes - mh;
  return longe > 6 ? ah - 1 : longe < -6 ? ah + 1 : ah;
}

/** "dia 20", "20/12", "anteontem", "no sábado" */
function diaLancado(t: string, hoje: string): { de: string; ate: string; rotulo: string } | null {
  const um = (d: string, rotulo: string) => ({ de: d, ate: d, rotulo });
  if (/\banteontem\b/.test(t)) return um(somarDias(hoje, -2), 'anteontem');
  if (/\b(agora(?: ha)?(?: pouco)?|mais cedo|(?:essa|esta) (?:manha|tarde|noite))\b/.test(t)) return um(hoje, 'hoje');
  const comMes = new RegExp(String.raw`\b(\d{1,2})(?:\/(\d{1,2})|\s+de\s+(${MESES.join('|')}))(?:(?:\/|\s+de\s+)(\d{4}|\d{2}))?\b`).exec(t);
  if (comMes) {
    const d = Number(comMes[1]), mes = comMes[2] ? Number(comMes[2]) : MESES.indexOf(comMes[3]) + 1;
    if (mes < 1 || mes > 12) return null;
    const ano = comMes[4] ? Number(comMes[4].length === 2 ? `20${comMes[4]}` : comMes[4]) : anoMaisPerto(mes, hoje), x = `${ano}-${pad(mes)}`;
    if (d < 1 || d > Number(ultimoDiaMes(x).slice(8))) return null;
    return um(`${x}-${pad(d)}`, `no dia ${pad(d)}/${pad(mes)}${ano === Number(hoje.slice(0, 4)) ? '' : `/${ano}`}`);
  }
  const soDia = /\bdia\s+(\d{1,2})\b/.exec(t);
  if (soDia && Number(soDia[1]) >= 1 && Number(soDia[1]) <= 31) {
    // o mais recente que já passou
    let d = hoje;
    while (Number(d.slice(8)) !== Number(soDia[1])) d = somarDias(d, -1);
    return um(d, `no dia ${d.slice(8)}/${d.slice(5, 7)}`);
  }
  const s = new RegExp(String.raw`\b(?:na|no|nesta|neste|nessa|nesse|de|desta|deste|desse|dessa)\s+(${SEMANA.join('|')})\b`).exec(t);
  if (!s) return null;
  const d = somarDias(hoje, -((new Date(`${hoje}T12:00`).getDay() - SEMANA.indexOf(s[1]) + 7) % 7 || 7));
  const nome = s[1] === 'terca' ? 'terça' : s[1] === 'sabado' ? 'sábado' : s[1];
  return um(d, `${/^(sabado|domingo)$/.test(s[1]) ? 'no' : 'na'} ${nome} (${d.slice(8)}/${d.slice(5, 7)})`);
}

function periodoLancado(t: string, hoje: string) {
  const dia = diaLancado(t, hoje);
  if (dia) return dia;
  const mes = new RegExp(String.raw`\b(${MESES.join('|')})\b`).exec(t);
  if (mes && !/\b20\d{2}\b/.test(t)) return periodoDoTexto(`${mes[1]} de ${anoMaisPerto(MESES.indexOf(mes[1]) + 1, hoje)}`, hoje);
  return mes || PERIODO.test(t) ? periodoDoTexto(t, hoje) : null;
}

/** "o que lancei hoje?", "não lembro se lancei o mercado" */
function lancados(t: string, ctx: CtxChat): Pergunta | null {
  const p = pedeLancados(t);
  if (!p) return null;
  const outro = ctx.membros.find((m) => m.id !== ctx.uid && new RegExp(`\\b${normalizar(m.nome.split(' ')[0])}\\b`).test(t));
  const periodo = periodoLancado(t, ctx.hoje);
  return {
    assunto: 'lancados', pessoa: outro?.id ?? 'casal', categoriaId: null, ...p, quantas: quantasDoTexto(t),
    busca: termoDaBusca(t, ctx.membros.map((m) => m.nome)), semPeriodo: !periodo, ...(periodo ?? { de: somarDias(ctx.hoje, -60), ate: ctx.hoje, rotulo: '' }),
  };
}

/** "e mês passado?", "e a Ana?", "e com lazer?": aproveita a pergunta anterior e troca só o que foi dito. */
function continuacao(t: string, ctx: CtxChat): Pergunta | null {
  const q = ctx.anterior;
  if (!q || !/^e\b/.test(t) || t.split(' ').length > 7 || (/\d/.test(t) && !/\b20\d{2}\b/.test(t))) return null;
  const resto = t.replace(/^e\s+/, '').replace(/\?/g, '').trim();
  const pessoa = pessoaDoTexto(resto, ctx);
  const temPeriodo = PERIODO.test(resto) || lerMes(resto, ctx.hoje) !== null;
  if (q.assunto === 'lancados') {
    const periodo = periodoLancado(resto, ctx.hoje);
    const busca = termoDaBusca(resto, ctx.membros.map((m) => m.nome));
    if (!pessoa && !periodo && !busca) return null;
    return { ...q, quantas: null, busca: busca || q.busca, pessoa: pessoa ?? q.pessoa, ...(periodo ? { ...periodo, semPeriodo: false } : {}) };
  }
  const categoriaId = q.assunto === 'gastos' ? categoriaDoTexto(resto, ctx.categorias, 'despesa') : q.assunto === 'entradas' ? categoriaDoTexto(resto, ctx.categorias, 'receita') : null;
  if (!pessoa && !temPeriodo && !categoriaId) return null;
  const periodo = temPeriodo ? (q.assunto === 'vencer' ? periodoAVencer(resto, ctx.hoje) : periodoDoTexto(resto, ctx.hoje)) : { de: q.de, ate: q.ate, rotulo: q.rotulo };
  return { ...q, ...periodo, pessoa: pessoa ?? q.pessoa, categoriaId: categoriaId ?? q.categoriaId };
}

function pergunta(t: string, ctx: CtxChat): Pergunta | null {
  const segue = continuacao(t.trim(), ctx);
  if (segue) return segue;
  if (!PERGUNTA.test(t.trim())) return null;
  const citada = pessoaDoTexto(t, ctx);
  const rotina = /\b(bolos?|confeitaria|doces|encomendas?)\b/.test(t) ? null : assuntoRotina(t);
  if (rotina) {
    const periodo = rotina === 'vencer' ? periodoAVencer(t, ctx.hoje) : periodoDoTexto(rotina === 'comparar' ? '' : t, ctx.hoje);
    // dinheiro é do casal; corpo e estudo são de quem pergunta
    const doCasal = ['saldo', 'cartoes', 'vencer', 'comparar'].includes(rotina);
    return { assunto: rotina, pessoa: rotina === 'comparar' ? citada ?? 'casal' : doCasal ? 'casal' : citada ?? ctx.uid, categoriaId: null, ...periodo };
  }
  let assunto: Assunto = 'resumo';
  if (/\b(bolos?|confeitaria|doces|encomendas?)\b/.test(t)) assunto = 'confeitaria';
  else if (/\b(paguei|pagamos|pagou|pagos?|pagas|pagamentos?|contas pagas)\b/.test(t)) assunto = 'pagamentos';
  else if (/\b(entrou|entrada|entradas|recebi|recebemos|recebeu|ganhei|ganhamos|ganhou|vendi|vendemos|vendeu|vendas?|vendid[oa]s?|faturei|faturamos|renda|salario)\b/.test(t)) assunto = 'entradas';
  else if (/\b(gast\w*|despesas?|saiu|sairam|custou|torrei)\b/.test(t)) assunto = 'gastos';
  // "dinheiro", "grana" e "conta" são o assunto da pergunta, não uma categoria
  const semGenericas = t.replace(/\b(de |em )?(dinheiro|grana|reais|conta|contas)\b/g, ' ');
  const categoriaId = assunto === 'gastos' ? categoriaDoTexto(semGenericas, ctx.categorias, 'despesa') : assunto === 'entradas' ? categoriaDoTexto(semGenericas, ctx.categorias, 'receita') : null;
  // resumo só quando a pergunta é de dinheiro ou de período; "tudo certo por aí?" não é
  if (assunto === 'resumo' && !RESUMO.test(t)) return null;
  return { assunto, pessoa: citada ?? 'casal', categoriaId, ...periodoDoTexto(t, ctx.hoje) };
}

export function entender(texto: string, ctx: CtxChat): Intencao {
  const original = texto.normalize('NFC').trim();
  const t = normalizar(original);
  const j = lancados(t, ctx);
  if (j) return { tipo: 'pergunta', p: j };
  const l = lembrete(original, t, ctx.hoje);
  if (l) return { tipo: 'lembrete', p: l };
  const cv = entenderConversa(t);
  if (cv) return { tipo: 'conversa', c: cv };
  const q = pergunta(t, ctx);
  if (q) return { tipo: 'pergunta', p: q };
  const c = contas(original, t, ctx);
  if (c) return { tipo: 'contas', p: c };
  const e = estudo(t, original, ctx);
  if (e) return { tipo: 'estudo', p: e };
  const k = checkin(t, ctx);
  if (k) return { tipo: 'checkin', p: k };
  return pareceLancamento(t, ctx) ? { tipo: 'lancamento' } : { tipo: 'naoEntendi', pergunta: PERGUNTOU.test(t) };
}

const RESUMO = /\b(resumo|balanco|dinheiro|grana|financ\w*|sobr\w*|saldo|quanto|quantos|reais|hoje|ontem|semana|mes|ano|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|custo|custou|orcamento)\b/;
const VERBO_DINHEIRO = /\b(gast\w*|paguei|pagamos|pagou|pagar|compr\w*|receb\w*|vend\w*|pix|transfer\w*|lanc\w*|deposit\w*|saquei|saque|almocei|jantei|abasteci|ganhei|ganhamos)\b/;
const PERGUNTOU = /\?\s*$|^(quanto|quantos|quantas|como|onde|qual|quais|por que|porque|o que|quando|sera|estou|estamos|to|ta)\b/;
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Só vira lançamento o que tem cara de dinheiro: valor, palavra de dinheiro, categoria ou algo que vocês já lançaram. */
function pareceLancamento(t: string, ctx: CtxChat): boolean {
  if (/\d/.test(t)) return true;
  if (PERGUNTOU.test(t)) return false;
  if (DINHEIRO.test(t) || VERBO_DINHEIRO.test(t)) return true;
  if (categoriaDoTexto(t, ctx.categorias, 'despesa') || categoriaDoTexto(t, ctx.categorias, 'receita')) return true;
  return (ctx.conhecidas ?? []).some((c) => c.length > 3 && new RegExp(`(^|[^a-z0-9])${escapar(c)}([^a-z0-9]|$)`).test(t));
}
