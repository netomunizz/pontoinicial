// "Percebi aqui": o app olha os números e conta o que vale a pena saber. Regras locais, sem serviço de fora.
import { brl, centavos, type Centavos } from './dinheiro';
import { diasAte, inicioSemana, somarDias } from './datas';
import { resumo, type Lancamento, type ParcelaMes } from './financas';
import { gastosPorGrupo } from './relatorios';
import type { Categoria } from './categorias';

export interface Percepcao { chave: string; tom: 'atencao' | 'bom' | 'info'; texto: string; para: string }
export interface DadosPercepcao {
  hoje: string;
  lancs: Lancamento[];
  parcelas: (ParcelaMes & { competencia: string })[];
  cats: Categoria[];
  idsPessoas: ReadonlySet<string>;
  checkins: { user_id: string; dia: string; treino: boolean | null }[];
  uid: string;
  treinosSemana: number; metaTreinos: number;
  nasContas: Centavos; aPagar: Centavos;
  pesos: { user_id: string; dia: string; peso_kg: number | string }[];
  pesoMeta: number | null;
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const mesAnterior = (mes: string) => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };

export function percepcoes(d: DadosPercepcao, maximo = 3): Percepcao[] {
  const out: Percepcao[] = [];
  const mes = d.hoje.slice(0, 7), antes = mesAnterior(mes), dd = d.hoje.slice(8);

  if (d.nasContas > 0 && d.aPagar > d.nasContas) { // sem saldo informado não dá para dizer que falta
    out.push({ chave: 'falta', tom: 'atencao', para: '/financeiro?aba=contas', texto: `O que vence nos próximos 15 dias (${brl(d.aPagar)}) passa do que há nas contas. Faltam ${brl(d.aPagar - Math.max(0, d.nasContas))}.` });
  }

  // gastos até este dia do mês, contra o mesmo ponto do mês passado (só à vista: parcela de cartão cai no mês inteiro)
  const ate = (m: string) => d.lancs.filter((l) => l.dia.startsWith(m) && l.dia.slice(8) <= dd);
  const agora = ate(mes), passado = ate(antes);
  const g1 = gastosPorGrupo(agora, [], d.cats), g0 = gastosPorGrupo(passado, [], d.cats);
  const s1 = resumo(agora, [], d.idsPessoas).saidas, s0 = resumo(passado, [], d.idsPessoas).saidas;
  const subiu = g1.filter((g) => g.id).map((g) => ({ g, antes: g0.find((x) => x.id === g.id)?.total ?? 0 }))
    .filter((x) => x.antes > 0 && x.g.total - x.antes >= 5000 && x.g.total >= x.antes * 1.3)
    .sort((a, b) => (b.g.total - b.antes) - (a.g.total - a.antes))[0];
  if (subiu) out.push({ chave: 'subiu', tom: 'atencao', para: '/relatorios?r=gastos', texto: `${subiu.g.nome} está ${brl(subiu.g.total - subiu.antes)} acima do mês passado até o dia ${Number(dd)}.` });
  if (Number(dd) >= 7 && s0 >= 10000 && s1 <= s0 * 0.85) out.push({ chave: 'economia', tom: 'bom', para: '/relatorios?r=gastos', texto: `Até o dia ${Number(dd)}, vocês gastaram ${brl(s0 - s1)} a menos à vista que no mês passado.` });

  // treinos da semana: diz se ainda cabe
  const restam = diasAte(d.hoje, somarDias(inicioSemana(d.hoje), 6)) + 1;
  const faltam = d.metaTreinos - d.treinosSemana;
  if (d.metaTreinos > 0 && faltam <= 0) out.push({ chave: 'treinos', tom: 'bom', para: '/saude', texto: `Meta de treinos da semana batida: ${d.treinosSemana} de ${d.metaTreinos}.` });
  else if (d.metaTreinos > 0 && faltam === restam) out.push({ chave: 'treinos', tom: 'atencao', para: '/saude', texto: faltam === 1 ? 'Falta 1 treino para a meta, e hoje é o último dia da semana.' : `Faltam ${faltam} treinos e ${restam} dias: para bater a meta, é um por dia.` });

  // peso: só fala quando andou na direção da meta
  const meus = d.pesos.filter((p) => p.user_id === d.uid).sort((a, b) => a.dia.localeCompare(b.dia));
  const ultimo = meus[meus.length - 1], base = meus.filter((p) => ultimo && p.dia <= somarDias(ultimo.dia, -21)).pop();
  if (ultimo && base && d.pesoMeta) {
    const u = Number(ultimo.peso_kg), b = Number(base.peso_kg), mudou = Math.abs(b - d.pesoMeta) - Math.abs(u - d.pesoMeta);
    if (mudou >= 0.5) out.push({ chave: 'peso', tom: 'bom', para: '/saude', texto: `Você está ${mudou.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg mais perto da sua meta de peso do que em ${base.dia.slice(8)}/${base.dia.slice(5, 7)}.` });
  }

  // o dia da semana em que a pessoa mais treina (precisa se destacar)
  const conta = [0, 0, 0, 0, 0, 0, 0];
  for (const c of d.checkins) if (c.user_id === d.uid && c.treino) conta[new Date(`${c.dia}T12:00`).getDay()]++;
  const ord = conta.map((n, i) => ({ n, i })).sort((a, b) => b.n - a.n);
  if (ord[0].n >= 4 && ord[0].n > ord[1].n) out.push({ chave: 'dia', tom: 'info', para: '/relatorios?r=exercicios', texto: `${DIAS[ord[0].i][0].toUpperCase()}${DIAS[ord[0].i].slice(1)} é o seu dia mais forte de treino.` });

  const parc = d.parcelas.filter((p) => p.competencia.startsWith(mes) && p.card_purchases && !p.card_purchases.estornado_em).reduce((t, p) => t + centavos(p.valor), 0);
  const entrou = resumo(d.lancs.filter((l) => l.dia.startsWith(mes)), []).entradas;
  if (entrou > 0 && parc >= entrou * 0.3) out.push({ chave: 'cartao', tom: 'info', para: '/financeiro?aba=lancar', texto: `O cartão levou ${Math.round((parc / entrou) * 100)}% do que entrou neste mês (${brl(parc)}).` });

  const peso = { atencao: 0, bom: 1, info: 2 };
  return out.sort((a, b) => peso[a.tom] - peso[b.tom]).slice(0, maximo);
}
