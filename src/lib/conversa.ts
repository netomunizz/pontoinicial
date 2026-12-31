// Conversa do assistente que não mexe em dinheiro: datas ("quantos dias faltam para o natal?",
// "há quanto tempo estamos juntos?") e ajuda sobre o app ("como pago uma fatura?").
import { diasAte, juntosDesde, proximaData, tempoEntre, ultimoDiaMes } from './datas';

export interface ItemAgenda { titulo: string; dia: string; tipo: string; repete_anual: boolean; compartilhado: boolean; feito_em?: string | null }

export type Conversa =
  | { tipo: 'ajuda'; tema: string }
  | { tipo: 'hoje' }
  | { tipo: 'juntos'; unidade: 'meses' | 'dias' | 'anos' | null }
  | { tipo: 'falta'; alvo: string }
  | { tipo: 'quando'; alvo: string }
  | { tipo: 'agenda'; so: 'feriado' | 'aniversario' | null }
  | { tipo: 'papo'; jeito: 'oi' | 'bomdia' | 'boatarde' | 'boanoite' | 'tudo' | 'obrigado' | 'riso' | 'tchau' };

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const pad = (n: number) => String(n).padStart(2, '0');
const limpar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();

export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  return `${SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}, ${d} de ${NOME_MES[m - 1]} de ${a}`;
}

// ajuda

interface Tema { chave: string; palavras: RegExp; texto: string }

export const TEMAS: Tema[] = [
  { chave: 'tudo', palavras: /\b(o que (voce|vc) (sabe|faz|consegue)|o que (da|posso) (pra |para )?(fazer|perguntar)|ajuda|funcoes|para que serve (o )?app|pra que serve (o )?app)\b/,
    texto: 'Eu ajudo com tudo do app:\n• Lançar gastos e entradas: "mercado 80 no nubank", "recebi 3000 de salário".\n• Contas a pagar: "luz 150 dia 10", "cobrar todo mês internet 119,90 dia 10".\n• Check-in: "treinei peito, 30 min de esteira e bebi 2 litros".\n• Estudos: "estudei inglês 40 min".\n• Lembretes: "lembrar de pagar o IPVA dia 15/01".\n• Perguntas de dinheiro: "quanto gastamos esse mês?", "quanto vendi em março?", "o que vence essa semana?", "quanto temos na conta?".\n• O que já foi lançado: "o que lancei hoje?", "já lancei o mercado?", "fiz 2 compras e não lembro se lancei".\n• Rotina: "quantos treinos fiz essa semana?", "quanto estudei esse mês?", "qual meu peso?".\n• Datas: "quantos dias faltam para o natal?", "há quanto tempo estamos juntos?", "quando é o aniversário da mamãe?", "próximos feriados".\n• Como usar cada tela: "como pago uma fatura?", "onde troco a senha?".' },
  { chave: 'lancar', palavras: /\b(lanc\w*|registr\w* (um )?(gasto|despesa|entrada)|anotar (um )?gasto)\b/,
    texto: 'Para lançar, escreva aqui mesmo: "mercado 80 no nubank" ou "recebi 3000 de salário". Dá para mandar vários de uma vez: "padaria 12 e farmácia 40 no débito". Eu mostro antes e só salvo quando você confirma. Também dá pela tela Finanças › Lançar e cartões. Na dúvida se já lançou, pergunte: "o que lancei hoje?".' },
  { chave: 'cartao', palavras: /\b(cartao|cartoes|credito|parcelad\w*|compra parcelada)\b/,
    texto: 'Cartões ficam em Cadastros › Contas e cartões (só o apelido, nunca o número). A compra no cartão entra na fatura do mês certo pelo dia de fechamento; parcelada vira uma parcela por mês. Exemplo no chat: "tênis 300 em 3x no nubank".' },
  { chave: 'fatura', palavras: /\b(fatura|faturas)\b/,
    texto: 'A fatura aparece em Finanças › Lançar e cartões. Para pagar, toque no cartão e em pagar a fatura: o dinheiro sai da conta escolhida, mas não conta como gasto de novo (o gasto foi a compra).' },
  { chave: 'contas', palavras: /\b(exportar (as )?contas|conta a pagar|contas a pagar|boleto|vencimento|conta fixa|todo mes|mensal|recorrente)\b/,
    texto: 'Contas a pagar ficam em Finanças › Contas a pagar. No chat: "luz 150 dia 10" ou "cobrar todo mês internet 119,90 dia 10". Conta de valor que muda (água, luz) pede o valor na hora de pagar. Para pagar, toque em Pagar ou editar. Os botões WhatsApp e PDF mandam ou salvam a lista do período.' },
  { chave: 'extrato', palavras: /\b(extrato|apagar (um )?lancamento|editar (um )?lancamento|desfazer|estorn\w*|corrigir)\b/,
    texto: 'Tudo o que aconteceu está em Finanças › Extrato. Toque no lançamento para editar ou apagar. Apagar vira um estorno: o valor volta e fica o registro. No chat, logo depois de salvar, aparece o botão Desfazer.' },
  { chave: 'saldo', palavras: /\b(acertar saldo|saldo errado|conta bancaria|cadastrar (uma )?conta|nova conta|pix para|pessoa)\b/,
    texto: 'Contas (débito e Pix) e pessoas ficam em Finanças › Contas e pessoas, ou em Cadastros › Contas e cartões. Se o saldo não bate com o banco, use Acertar saldo. Pessoa só recebe Pix: serve para "pix 50 para a Maria".' },
  { chave: 'categorias', palavras: /\b(categoria|categorias|fornecedor|fornecedores)\b/,
    texto: 'Categorias ficam em Cadastros › Categorias, em grupos (Moradia › Água, Transporte › Combustível…). Dá para pôr valor fixo e "cobrar todo mês, vence dia X" na categoria ou no fornecedor.' },
  { chave: 'checkin', palavras: /\b(check ?in|dieta|agua|calorias?|kcal|feriado|academia)\b/,
    texto: 'O check-in fica na tela Check-in: treino, cardio, dieta, calorias e água, e cada toque já salva. "Hoje foi igual ao de costume?" registra tudo de uma vez. Dá para lançar vários dias e marcar feriado ou academia fechada. No chat: "treinei, 30 min de bike e bebi 2 litros".' },
  { chave: 'saude', palavras: /\b(treino|treinos|ficha|fichas|exercicio|exercicios|carga|cargas|peso|saude|cardio)\b/,
    texto: 'Na tela Saúde ficam o treino de hoje e as fichas, a evolução das cargas por exercício e o peso. Exercícios e tipos de cardio se cadastram em Cadastros. No topo aparecem as calorias gastas na semana (treino + cardio) e as da semana passada. Na academia, toque em "Começar treino": um exercício por vez, o peso em kg ou placas (pode deixar em branco na primeira vez), "Série feita" e o descanso conta sozinho. No fim ele mostra se você evoluiu e já marca o treino no check-in.' },
  { chave: 'estudos', palavras: /\b(estud\w*|materia|materias|cronometr\w*)\b/,
    texto: 'Na tela Estudos você liga o cronômetro, escolhe a matéria e salva. Esqueceu de cronometrar? Informe os minutos. Matéria pode ser só sua ou dos dois. No chat: "estudei inglês 40 min".' },
  { chave: 'metas', palavras: /\b(meta|metas|objetivo|objetivos)\b/,
    texto: 'Metas ficam na tela Metas, separadas por ano. Cada um tem as suas e o outro não vê. Contagem: use + ou Somar. Todo mês: toque no mês para marcar. No fim do ano, "Encerrar" mostra o balanço do que foi batido e do que faltou. O dia de cada marcação fica em Metas › Datas (ou Relatórios › Datas das metas).' },
  { chave: 'empreender', palavras: /\b(empreend\w*|cliente|clientes|tarefa|tarefas|encomenda\w*|mesversario|pedido|pedidos|delivery|motoboy|produto|produtos|variac\w*)\b/,
    texto: 'Empreender é dos dois (cada coisa tem dono): Pedidos (Lançado, Fazendo, Pronto, Entregue; retirada ou delivery com taxa), Clientes (ranking e lembretes do cliente), Produtos com variações, Datas e Tarefas. Negócio de serviços (em Resumo › Configurações) não tem entrega: o pedido vai até Concluído. Em Pedidos, "Receber" lança a entrada em Finanças na conta escolhida; no delivery pago junto entram a venda e a taxa e sai o motoboy. Em Negócio cada um escolhe as categorias e vê o resumo do mês. Os lembretes aparecem no Início.' },
  { chave: 'relatorios', palavras: /\b(relatorio|relatorios|pdf|whatsapp|imprimir|grafico|graficos)\b/,
    texto: 'Na tela Relatórios você escolhe: Resumo geral, Onde mais gastamos, Quanto ganhamos, Item por item, Exercícios e Evolução, por mês, ano ou datas, de você ou dos dois. O resumo sai em PDF e dá para mandar pelo WhatsApp.' },
  { chave: 'datas', palavras: /\b(data especial|datas especiais|aniversario|aniversarios|lembrete|lembretes|agenda|casamento|namoro)\b/,
    texto: 'Datas especiais (aniversários, casamento, feriados) ficam em Cadastros › Datas especiais. "Juntos desde" e "Casados desde" se configuram em Perfil › Nós dois. Lembretes se criam no chat: "lembrar de levar o carro na revisão dia 20". No Início aparecem os lembretes dos próximos 20 dias.' },
  { chave: 'senha', palavras: /\b(senha|trocar (a )?senha|esqueci)\b/,
    texto: 'Para trocar a sua senha: Perfil › Alterar senha. Se o seu par esquecer, o administrador troca em Perfil › Senha do par (pede a senha do administrador para confirmar).' },
  { chave: 'tema', palavras: /\b(tema|modo escuro|modo claro|escuro|claro|aparencia|cores?)\b/,
    texto: 'O visual se troca em Perfil › Aparência: Claro, Escuro ou Automático (segue o celular).' },
  { chave: 'sair', palavras: /\b(sair|deslogar|logout|desconectar)\b/,
    texto: 'Para sair, use Sair no menu (no celular, fica em Mais).' },
  { chave: 'teste', palavras: /\bmodo teste\b/,
    texto: 'O modo teste fica em Cadastros › Modo teste (só para o administrador). Lá nada é real e, ao sair, tudo o que foi feito nele some.' },
  { chave: 'instalar', palavras: /\b(instalar|tela inicial|atalho|aplicativo no celular)\b/,
    texto: 'Para ter o app na tela do celular: abra o site no navegador e use "Adicionar à tela inicial" (no iPhone, pelo botão de compartilhar).' },
];

const PEDE_AJUDA = /^(como (eu |a gente |que )?(faco|faz|lanco|lancar|pago|pagar|cadastro|cadastrar|crio|criar|troco|trocar|mudo|mudar|vejo|ver|uso|usar|apago|apagar|edito|editar|coloco|registro|registrar|marco|marcar|instalo|instalar|saio|sair|funciona|acerto|desfaco)|como se\b|onde (fica|ficam|esta|estao|vejo|eu|troco|cadastro|acho|encontro|mudo|lanco|marco)|pra que serve|para que serve|o que (e|eh|sao|significa)|tem como|da pra|da para|consigo|posso|me ajuda|me explica|explica|qual (a )?tela)\b/;

function ajuda(t: string): Conversa | null {
  const tudo = TEMAS[0];
  if (tudo.palavras.test(t)) return { tipo: 'ajuda', tema: 'tudo' };
  if (!PEDE_AJUDA.test(t)) return null;
  const achado = TEMAS.slice(1).find((x) => x.palavras.test(t));
  return achado ? { tipo: 'ajuda', tema: achado.chave } : null;
}

// datas

const JUNTOS = /\b(juntos|casad[oa]s|de casamento|de namoro|namorando|estamos casados)\b/;

function datas(t: string): Conversa | null {
  if (/\b(que dia (e|eh) hoje|hoje (e|eh) que dia|que dia da semana|qual (a )?data de hoje|que data (e|eh) hoje)\b/.test(t)) return { tipo: 'hoje' };
  if (JUNTOS.test(t) && /\b(quanto tempo|quantos|quantas|faz quanto|ha quanto|desde quando)\b/.test(t) && !/\b(gast\w*|pag\w*|receb\w*|reais|vend\w*|ganh\w*)\b/.test(t)) {
    const unidade = /\bmeses\b/.test(t) ? 'meses' : /\bdias\b/.test(t) ? 'dias' : /\banos\b/.test(t) ? 'anos' : null;
    return { tipo: 'juntos', unidade };
  }
  const falta = /\b(?:quantos|quantas|quanto tempo)\s+(?:dias|semanas|meses|tempo)?\s*(?:faltam?|falta|ainda faltam|tem|temos|ate)\s+(?:(?:para|pra|pro|ate|até)\s+)?(?:o |a |os |as )?(.+)$/.exec(t)
    ?? /\b(?:falta|faltam)\s+quantos\s+(?:dias|meses|semanas)\s+(?:para|pra|pro|ate)\s+(?:o |a )?(.+)$/.exec(t);
  if (falta) return { tipo: 'falta', alvo: falta[1].trim() };
  const quando = /^(?:quando|que dia)\s+(?:e|eh|sera|vai ser|cai)\s+(?:o |a )?(.+)$/.exec(t);
  if (quando) return { tipo: 'quando', alvo: quando[1].trim() };
  if (/\b(proxim[oa]s?|quais|o que tem)\b.*\bferiados?\b/.test(t)) return { tipo: 'agenda', so: 'feriado' };
  if (/\b(proxim[oa]s?|quais)\b.*\baniversarios?\b/.test(t)) return { tipo: 'agenda', so: 'aniversario' };
  if (/\b(proxim[oa]s? (datas|eventos|compromissos|lembretes)|o que tem na agenda|minha agenda|nossa agenda|o que vem por ai)\b/.test(t)) return { tipo: 'agenda', so: null };
  return null;
}

/** Perguntas de conversa que não são de dinheiro. null = não é com esta parte. */
export function entenderConversa(texto: string): Conversa | null {
  const t = limpar(texto);
  return papo(t) ?? datas(t) ?? ajuda(t);
}

// cumprimento e conversa solta: só quando a frase inteira é isso (nada de valor ou pedido junto)
const PAPO = /\b(e ai|eai|oi+|ola|opa|fala|salve|bom dia|boa tarde|boa noite|tudo bem|tudo bom|tudo certo|tudo tranquilo|como (voce )?(esta|vai)|beleza|blz|suave|obrigad[oa]|valeu|vlw|brigad[oa]|tchau|ate mais|ate logo|falou|amor|querid[oa]|por ai|com voce|contigo|k{2,}|ha(ha)+|rs+|hehe+|tranquilo|show|massa|top|ok|certo)\b/g;
const SOBRA = /\b(e|eu|voce|vc|ai|ae|aqui|ta|esta|por|so|muito|mt|bem|sim|ne|hein|me|meu|minha|tambem|tb)\b/g;
function papo(t: string): Conversa | null {
  if (/\d/.test(t) || !t.match(PAPO) || t.replace(PAPO, ' ').replace(SOBRA, ' ').replace(/[^a-z]/g, '')) return null;
  const jeito = /\b(obrigad|valeu|vlw|brigad)/.test(t) ? 'obrigado' : /\b(tchau|ate mais|ate logo|falou)\b/.test(t) ? 'tchau'
    : /\b(tudo (bem|bom|certo|tranquilo)|como (voce )?(esta|vai)|beleza|blz)\b/.test(t) ? 'tudo' : /\bbom dia\b/.test(t) ? 'bomdia'
    : /\bboa tarde\b/.test(t) ? 'boatarde' : /\bboa noite\b/.test(t) ? 'boanoite' : /\b(k{2,}|ha(ha)+|rs+|hehe+)\b/.test(t) ? 'riso' : 'oi';
  return { tipo: 'papo', jeito };
}

const SUGESTAO = 'Posso lançar um gasto ("mercado 80 no nubank"), dizer quanto vocês gastaram no mês ou o que vence essa semana.';
function responderPapo(jeito: Extract<Conversa, { tipo: 'papo' }>['jeito']): string {
  switch (jeito) {
    case 'tudo': return `Tudo certo por aqui! E com você? ${SUGESTAO}`;
    case 'bomdia': return `Bom dia! ${SUGESTAO}`;
    case 'boatarde': return `Boa tarde! ${SUGESTAO}`;
    case 'boanoite': return `Boa noite! ${SUGESTAO}`;
    case 'obrigado': return 'Por nada! Quando precisar, é só falar.';
    case 'riso': return 'Haha! Quer lançar alguma coisa ou perguntar algo?';
    case 'tchau': return 'Até mais! Tô por aqui.';
    default: return `Oi! ${SUGESTAO}`;
  }
}

export const precisaAgenda = (c: Conversa) => c.tipo !== 'ajuda' && c.tipo !== 'hoje' && c.tipo !== 'papo';

/** Data que o texto cita: "natal", "25/12", "10 de março", "2027", "fim do mês" ou um item da agenda. */
export function dataDoAlvo(alvo: string, hoje: string, agenda: ItemAgenda[]): { dia: string; nome: string } | null {
  const a = limpar(alvo).replace(/^(o|a|os|as|do|da|de)\s+/, '');
  const ano = Number(hoje.slice(0, 4));
  const proxima = (mmdd: string) => (`${ano}-${mmdd}` >= hoje ? `${ano}-${mmdd}` : `${ano + 1}-${mmdd}`);
  if (/^natal\b/.test(a)) return { dia: proxima('12-25'), nome: 'o Natal' };
  if (/^(ano novo|reveillon|virada)\b/.test(a)) return { dia: hoje.slice(5) === '01-01' ? hoje : `${ano + 1}-01-01`, nome: 'o Ano-Novo' };
  if (/^(fim|final) do ano\b/.test(a)) return { dia: `${ano}-12-31`, nome: 'o fim do ano' };
  if (/^(fim|final) do mes\b/.test(a)) return { dia: ultimoDiaMes(hoje.slice(0, 7)), nome: 'o fim do mês' };
  if (/^dia das maes\b/.test(a)) return { dia: domingoDoMes(hoje, 5, 2), nome: 'o Dia das Mães' };
  if (/^dia dos pais\b/.test(a)) return { dia: domingoDoMes(hoje, 8, 2), nome: 'o Dia dos Pais' };
  if (/^dia dos namorados\b/.test(a)) return { dia: proxima('06-12'), nome: 'o Dia dos Namorados' };
  let m = /^(20\d{2})$/.exec(a);
  if (m) return { dia: `${m[1]}-01-01`, nome: m[1] };
  m = /^(?:dia\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(a);
  if (m) {
    const d = Number(m[1]), mes = Number(m[2]);
    if (mes < 1 || mes > 12 || d < 1 || d > 31) return null;
    const dia = m[3] ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(mes)}-${pad(d)}` : proxima(`${pad(mes)}-${pad(d)}`);
    return { dia, nome: `${pad(d)}/${pad(mes)}` };
  }
  m = new RegExp(`^(?:dia\\s+)?(\\d{1,2})\\s+de\\s+(${MESES.join('|')})(?:\\s+de\\s+(\\d{4}))?$`).exec(a);
  if (m) {
    const mes = MESES.indexOf(m[2]) + 1, mmdd = `${pad(mes)}-${pad(Number(m[1]))}`;
    return { dia: m[3] ? `${m[3]}-${mmdd}` : proxima(mmdd), nome: `${Number(m[1])} de ${NOME_MES[mes - 1]}` };
  }
  m = new RegExp(`^(${MESES.join('|')})(?:\\s+de\\s+(\\d{4}))?$`).exec(a);
  if (m) {
    const mes = MESES.indexOf(m[1]) + 1;
    const dia = m[2] ? `${m[2]}-${pad(mes)}-01` : proxima(`${pad(mes)}-01`);
    return { dia, nome: NOME_MES[mes - 1] };
  }
  const item = acharNaAgenda(a, hoje, agenda);
  return item ? { dia: proximaData(item.dia, item.repete_anual, hoje), nome: item.titulo } : null;
}

function domingoDoMes(hoje: string, mes: number, n: number): string {
  const achar = (ano: number) => {
    const primeiro = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay();
    return `${ano}-${pad(mes)}-${pad(1 + ((7 - primeiro) % 7) + (n - 1) * 7)}`;
  };
  const ano = Number(hoje.slice(0, 4));
  return achar(ano) >= hoje ? achar(ano) : achar(ano + 1);
}

const semAcento = limpar;
const PALAVRAS_VAZIAS = new Set(['o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'e', 'meu', 'minha', 'nosso', 'nossa', 'para', 'pra', 'pro']);

/** O item da agenda que mais combina com o texto ("aniversário da mamãe", "ipva", "carnaval"). */
function acharNaAgenda(alvo: string, hoje: string, agenda: ItemAgenda[]): ItemAgenda | null {
  const palavras = alvo.split(' ').filter((p) => p.length > 1 && !PALAVRAS_VAZIAS.has(p));
  if (!palavras.length) return null;
  const vivos = agenda.filter((x) => x.repete_anual || (x.dia >= hoje && !x.feito_em));
  let melhor: ItemAgenda | null = null, nota = 0;
  for (const x of vivos) {
    const titulo = semAcento(x.titulo);
    const n = palavras.filter((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(titulo)).length;
    const perto = melhor ? proximaData(x.dia, x.repete_anual, hoje) < proximaData(melhor.dia, melhor.repete_anual, hoje) : true;
    if (n > nota || (n === nota && n > 0 && perto)) { melhor = x; nota = n; }
  }
  return nota > 0 ? melhor : null;
}

function diasEmTexto(n: number): string {
  if (n === 0) return 'É hoje!';
  if (n === 1) return 'É amanhã.';
  const semanas = Math.floor(n / 7), meses = Math.floor(n / 30.44);
  const extra = n >= 60 ? ` (uns ${meses} meses)` : n >= 14 ? ` (${semanas} semanas${n % 7 ? ` e ${n % 7} ${n % 7 === 1 ? 'dia' : 'dias'}` : ''})` : '';
  return `Faltam ${n} dias${extra}.`;
}

const br = (iso: string) => iso.split('-').reverse().join('/');

/** Resposta pronta para a conversa. A agenda só é usada nas perguntas de datas. */
export function responderConversa(c: Conversa, hoje: string, agenda: ItemAgenda[] = [], casal: { juntos: string | null; casados: string | null } = { juntos: null, casados: null }): string {
  if (c.tipo === 'papo') return responderPapo(c.jeito);
  if (c.tipo === 'ajuda') return (TEMAS.find((x) => x.chave === c.tema) ?? TEMAS[0]).texto;
  if (c.tipo === 'hoje') {
    const fim = ultimoDiaMes(hoje.slice(0, 7)), resta = diasAte(hoje, fim);
    return `Hoje é ${dataPorExtenso(hoje)}. ${resta ? `Faltam ${resta} ${resta === 1 ? 'dia' : 'dias'} para o mês acabar.` : 'É o último dia do mês.'}`;
  }
  if (c.tipo === 'juntos') {
    const desde = casal.juntos ?? juntosDesde(agenda, hoje);
    if (!desde) return 'Não achei a data de vocês. Coloque em Perfil › Nós dois ("Juntos desde" e "Casados desde") e eu passo a contar.';
    const [a, m] = desde.split('-').map(Number), [a2, m2, d2] = hoje.split('-').map(Number);
    let meses = (a2 - a) * 12 + m2 - m;
    if (d2 < Number(desde.slice(8))) meses--;
    const dias = diasAte(desde, hoje);
    const pedido = c.unidade === 'meses' ? `São ${meses} meses juntos. ` : c.unidade === 'dias' ? `São ${dias.toLocaleString('pt-BR')} dias juntos. ` : c.unidade === 'anos' ? `São ${Math.floor(meses / 12)} anos juntos. ` : '';
    const casados = casal.casados && casal.casados <= hoje ? ` Casados desde ${br(casal.casados)}: ${tempoEntre(casal.casados, hoje)}.` : '';
    return `${pedido}Juntos desde ${br(desde)}: ${tempoEntre(desde, hoje)} (${meses} meses, ${dias.toLocaleString('pt-BR')} dias).${casados}`;
  }
  if (c.tipo === 'falta' || c.tipo === 'quando') {
    const alvo = dataDoAlvo(c.alvo, hoje, agenda);
    if (!alvo) return `Não achei "${c.alvo}". Escreva uma data (25/12, 10 de março) ou o nome de algo da agenda. Datas especiais se cadastram em Cadastros › Datas especiais.`;
    const n = diasAte(hoje, alvo.dia);
    if (n < 0) return `${primeira(alvo.nome)} foi em ${br(alvo.dia)}, há ${-n} ${n === -1 ? 'dia' : 'dias'}.`;
    const quando = `${primeira(alvo.nome)}${c.tipo === 'quando' ? ' é' : ':'} ${dataPorExtenso(alvo.dia)}.`;
    return `${quando} ${diasEmTexto(n)}`;
  }
  const proximos = agenda
    .filter((x) => x.repete_anual || (x.dia >= hoje && !x.feito_em))
    .filter((x) => (c.so === 'feriado' ? /^feriado/i.test(x.titulo) : c.so === 'aniversario' ? /anivers/i.test(x.titulo) : true))
    .map((x) => ({ titulo: x.titulo, dia: proximaData(x.dia, x.repete_anual, hoje) }))
    .sort((a, b) => a.dia.localeCompare(b.dia))
    .slice(0, 6);
  const nome = c.so === 'feriado' ? 'feriado' : c.so === 'aniversario' ? 'aniversário' : 'data';
  if (!proximos.length) return `Nenhum ${nome} cadastrado. As datas ficam em Cadastros › Datas especiais.`;
  return `Próximos:\n${proximos.map((x) => `• ${br(x.dia).slice(0, 5)} ${x.titulo}: ${diasAte(hoje, x.dia) === 0 ? 'hoje' : `em ${diasAte(hoje, x.dia)} ${diasAte(hoje, x.dia) === 1 ? 'dia' : 'dias'}`}`).join('\n')}`;
}

const primeira = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
