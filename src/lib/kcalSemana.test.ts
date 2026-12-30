import { describe, expect, it } from 'vitest';
import { kcalDaSemana, type CheckinRel } from './relatorios';

const c = (user_id: string, dia: string, treino_kcal: number, cardio = 0): CheckinRel =>
  ({ user_id, dia, treino: treino_kcal > 0, treino_kcal, cardio: cardio > 0, cardios: cardio ? [{ tipo: 'Esteira', minutos: 30, kcal: cardio }] : [], dieta: null });

describe('calorias da semana', () => {
  const cs = [c('u1', '2027-01-11', 300, 200), c('u1', '2027-01-13', 250), c('u1', '2027-01-08', 400), c('u2', '2027-01-12', 999), c('u1', '2027-01-18', 500)];
  it('soma de segunda a domingo, só da pessoa', () => {
    expect(kcalDaSemana(cs, 'u1', '2027-01-14')).toEqual({ de: '2027-01-11', treino: 550, cardio: 200, total: 750, passada: 400 });
  });
  it('sem nada lançado, tudo zero', () => {
    expect(kcalDaSemana([], 'u1', '2027-01-14').total).toBe(0);
  });
});
