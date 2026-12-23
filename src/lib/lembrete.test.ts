import { describe, expect, it } from 'vitest';
import { entender, type CtxChat } from './chat';
import { corpoDoDia, diaDeCostume } from './checkin';
import { mesDoDinheiro } from './datas';
import { pesoNoTrecho, trechos } from './relatorios';
import type { Checkin } from './tipos';

const ctx: CtxChat = { hoje: '2026-12-22', uid: 'j', categorias: [], membros: [{ id: 'j', nome: 'Joao Lima' }, { id: 'a', nome: 'Ana Lima' }], treinos: ['Peito e Tríceps'], cardios: ['Esteira'], materias: [] };
const l = (t: string) => { const r = entender(t, ctx); return r.tipo === 'lembrete' ? [r.p.titulo, r.p.dia, r.p.tipo] : r.tipo; };

describe('lembretes pelo chat', () => {
  it('entende título e data', () => {
    expect(l('me lembra de levar o carro na revisão sexta')).toEqual(['Levar o carro na revisão', '2026-12-25', 'lembrete']);
    expect(l('criar lembrete dentista dia 15')).toEqual(['Dentista', '2027-01-15', 'lembrete']);
    expect(l('lembrete: consulta às 15h 20/01')).toEqual(['Consulta às 15h', '2027-01-20', 'lembrete']);
    expect(l('lembrar de pagar o IPVA amanhã')).toEqual(['Pagar o IPVA', '2026-12-23', 'lembrete']);
    expect(l('amanhã me lembre de comprar ração')).toEqual(['Comprar ração', '2026-12-23', 'lembrete']);
    expect(l('lembrete renovar seguro daqui a 3 dias')).toEqual(['Renovar seguro', '2026-12-25', 'lembrete']);
    expect(l('lembrete aniversário da mãe 10 de março todo ano')).toEqual(['Aniversário da mãe', '2027-03-10', 'data']);
    expect(l('não me deixe esquecer do exame dia 31')).toEqual(['Exame', '2026-12-31', 'lembrete']);
    expect(l('lembrete comprar presente')).toEqual(['Comprar presente', '', 'lembrete']);
  });
  it('não rouba as outras frases', () => {
    expect(entender('quanto gastamos esse mês?', ctx).tipo).toBe('pergunta');
    expect(entender('água, luz vencimento em janeiro', ctx).tipo).toBe('contas');
    expect(entender('gastei 50 no mercado no feriado', ctx).tipo).toBe('lancamento');
  });
  it('feriado e tempo de treino no check-in', () => {
    const c = (t: string) => { const r = entender(t, ctx); return r.tipo === 'checkin' ? r.p : null; };
    expect(c('hoje foi feriado, academia fechada')).toMatchObject({ treino: false, feriado: true });
    expect(c('a academia estava fechada ontem')).toMatchObject({ treino: false, feriado: true, dia: '2026-12-21' });
    expect(c('treinei peito 1h10')).toMatchObject({ treino: true, treinoMin: 70 });
  });
});

describe('check-in de costume e números do corpo', () => {
  const k = (dia: string, o: Partial<Checkin>) => ({ id: dia, user_id: 'j', dia, treino: null, cardio: null, dieta: null, ...o }) as Checkin;
  const hist = [k('2026-12-18', { treino: true, treino_tipo: 'A', treino_min: 50, treino_kcal: 400 }),
    k('2026-12-20', { treino: true, treino_tipo: 'B', treino_min: 70, cardio: true, cardios: [{ tipo: 'Esteira', minutos: 30 }], dieta: 'seguiu' }), k('2026-12-21', { treino: false, feriado: true })];
  it('junta o próximo treino com o último dia de treino', () => {
    expect(diaDeCostume(hist, 'A')).toMatchObject({ treino_tipo: 'A', treino_min: 50, treino_kcal: 400, cardio: true, cardio_tipo: 'Esteira', dieta: 'seguiu' });
    expect(diaDeCostume([], 'A')).toBeNull();
  });
  it('soma tempo e calorias só do que foi informado', () => {
    expect(corpoDoDia({ treino: true, treino_min: 60, treino_kcal: 400, cardio: true, cardios: [{ tipo: 'x', minutos: 30, kcal: 200 }, { tipo: 'y', minutos: 10 }], dieta_kcal: null })).toMatchObject({ tempo: 100, gasto: 600, cardioMin: 40, comidaKcal: null });
    expect(corpoDoDia({ treino: false, treino_min: 60, cardio: false, cardios: [] })).toMatchObject({ tempo: 0, treinoMin: null });
  });
});

describe('janeiro e evolução', () => {
  it('antes de janeiro abre em janeiro; depois segue o mês', () => {
    expect(mesDoDinheiro('2026-12-22')).toBe('2027-01'); expect(mesDoDinheiro('2027-02-03')).toBe('2027-02');
  });
  it('divide em semanas ou meses sem sobrar nem faltar dia', () => {
    const s = trechos('2026-12-02', '2026-12-31');
    expect(s.por).toBe('semana'); expect(s.lista.map((x) => x.de)).toEqual(['2026-12-02', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']); expect(s.lista.at(-1)!.ate).toBe('2026-12-31');
    expect(trechos('2026-11-15', '2027-02-10').lista.map((x) => x.rotulo)).toEqual(['nov/26', 'dez/26', 'jan/27', 'fev/27']);
    expect(pesoNoTrecho([{ user_id: 'j', dia: '2026-12-08', peso_kg: 80 }, { user_id: 'j', dia: '2026-12-10', peso_kg: '79.5' }], 'j', s.lista[1])).toBe(79.5);
    expect(pesoNoTrecho([], 'j', s.lista[0])).toBeNull();
  });
});
