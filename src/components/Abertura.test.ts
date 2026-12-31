import { describe, expect, it } from 'vitest';
import { passoMorfar } from './Abertura';

describe('passoMorfar', () => {
  const fixo = () => 0;
  it('começa na palavra antiga e termina na nova', () => {
    expect(passoMorfar('Aguarde', 'Tudo pronto', 0, fixo)).toBe('Aguarde');
    expect(passoMorfar('Aguarde', 'Tudo pronto', 1, fixo)).toBe('Tudo pronto');
  });
  it('no meio as primeiras letras já mudaram e o tamanho não passa do maior', () => {
    const m = passoMorfar('Aguarde', 'Tudo pronto', 0.5, fixo);
    expect(m.startsWith('Tu')).toBe(true);
    expect(m.length).toBeLessThanOrEqual(11);
  });
});
