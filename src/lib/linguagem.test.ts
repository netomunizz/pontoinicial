import { describe, expect, it } from 'vitest';
import { distancia, prepararFrase } from './linguagem';

const extras = ['Mercado', 'Alimentação', 'Farmácia', 'Nubank', 'Digio', 'Dinheiro em espécie', 'Ana Souza', 'Inglês'];

describe('preparar a frase', () => {
  it('abreviações viram palavras inteiras', () => {
    expect(prepararFrase('qto gastei hj?')).toBe('quanto gastei hoje?');
    expect(prepararFrase('vc sabe oq vence essa semana?')).toBe('você sabe o que vence essa semana?');
    expect(prepararFrase('qtos treinos fiz no mes')).toBe('quantos treinos fiz no mês');
  });
  it('gírias de dinheiro', () => {
    expect(prepararFrase('torrei 50 conto na padoca')).toBe('gastei 50 reais na padaria');
    expect(prepararFrase('quanto de grana sobrou')).toBe('quanto de dinheiro sobrou');
  });
  it('erros de digitação de palavras conhecidas', () => {
    expect(prepararFrase('mercadoo 80 no nubanck', extras)).toBe('mercado 80 no nubank');
    expect(prepararFrase('farmacai 30', extras)).toBe('farmácia 30');
  });
  it('não mexe em palavras certas parecidas', () => {
    expect(prepararFrase('gostei do resumo', extras)).toBe('gostei do resumo');
    expect(prepararFrase('dieta direta', extras)).toBe('dieta direta');
    expect(prepararFrase('Ana 120', extras)).toBe('Ana 120');
  });
  it('valores, datas e pontuação ficam iguais', () => {
    expect(prepararFrase('luz 150,90 dia 10/01', extras)).toBe('luz 150,90 dia 10/01');
    expect(prepararFrase('tênis 300 em 3x no Nubank', extras)).toBe('tênis 300 em 3x no Nubank');
  });
  it('distância entre palavras', () => {
    expect(distancia('mercado', 'mercadu')).toBe(1);
    expect(distancia('nubank', 'nubakn')).toBe(1);
    expect(distancia('mercado', 'farmacia')).toBeGreaterThan(1);
  });
});
