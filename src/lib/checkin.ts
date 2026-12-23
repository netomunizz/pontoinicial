import { somarDias } from './datas';
import type { Checkin } from './tipos';

export const TREINOS = ['Peito e Tríceps', 'Costas e Bíceps', 'Glúteos', 'Perna completa'];
export const CARDIOS = ['Bicicleta', 'Corrida', 'Caminhada', 'Futevôlei', 'Esteira'];

/** Sábado ou domingo (dia de descanso, mas o check-in pergunta se treinou). */
export function fimDeSemana(iso: string): boolean {
  const [a, m, d] = iso.split('-').map(Number);
  const dow = new Date(a, m - 1, d).getDay();
  return dow === 0 || dow === 6;
}

/** Dias sem check-in antes de hoje, do mais antigo ao mais novo. Olha no máximo `limite` dias para trás
 *  e nunca antes do primeiro check-in da pessoa (quem acabou de começar não recebe cobrança). */
export function diasFaltando(feitos: Set<string>, hoje: string, primeiro: string | null, limite = 14): string[] {
  if (!primeiro) return [];
  const out: string[] = [];
  for (let i = limite; i >= 1; i--) {
    const d = somarDias(hoje, -i);
    if (d >= primeiro && !feitos.has(d)) out.push(d);
  }
  return out;
}

/** "Igual ao de costume": o próximo treino da ficha com os números da última vez, e o cardio e a comida do último dia de treino. */
export function diaDeCostume(historico: Checkin[], proximo: string | undefined) {
  const ord = [...historico].sort((a, b) => b.dia.localeCompare(a.dia));
  const ult = ord.find((c) => c.treino);
  if (!ult || !proximo) return null;
  const igual = ord.find((c) => c.treino && c.treino_tipo === proximo);
  const cardios = ult.cardio ? ult.cardios ?? [] : [];
  return { treino: true, treino_tipo: proximo, treino_min: igual?.treino_min ?? ult.treino_min ?? null, treino_kcal: igual?.treino_kcal ?? null, feriado: false,
    cardio: cardios.length > 0, cardios, cardio_tipo: cardios[0]?.tipo ?? null, dieta: ult.dieta };
}

/** Os números do corpo num dia: minutos e calorias (null = não informado). */
export function corpoDoDia(c: Pick<Checkin, 'treino' | 'treino_min' | 'treino_kcal' | 'cardio' | 'cardios' | 'dieta_kcal'>) {
  const cs = c.cardio ? c.cardios ?? [] : [];
  const soma = (l: (number | null | undefined)[]) => { const v = l.filter((x): x is number => !!x); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const treinoMin = c.treino ? c.treino_min ?? null : null, cardioMin = soma(cs.map((x) => x.minutos));
  const treinoKcal = c.treino ? c.treino_kcal ?? null : null, cardioKcal = soma(cs.map((x) => x.kcal));
  return { treinoMin, treinoKcal, cardioMin, cardioKcal, comidaKcal: c.dieta_kcal ?? null, tempo: (treinoMin ?? 0) + (cardioMin ?? 0), gasto: (treinoKcal ?? 0) + (cardioKcal ?? 0) };
}
