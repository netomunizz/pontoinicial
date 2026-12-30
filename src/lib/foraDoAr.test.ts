import { describe, expect, it } from 'vitest';
import { avisoForaDoAr, MANUTENCAO, SEM_INTERNET } from './foraDoAr';

describe('servidor fora do ar', () => {
  it('erro de rede vira aviso de manutenção', () => {
    expect(avisoForaDoAr(new TypeError('Load failed'), true)).toBe(MANUTENCAO);
    expect(avisoForaDoAr({ message: 'TypeError: Failed to fetch' }, true)).toBe(MANUTENCAO);
    expect(avisoForaDoAr({ name: 'AuthRetryableFetchError', message: '{}', status: 0 }, true)).toBe(MANUTENCAO);
  });
  it('erro 5xx do servidor também', () => {
    expect(avisoForaDoAr({ message: 'x', status: 522 }, true)).toBe(MANUTENCAO);
    expect(avisoForaDoAr({ message: 'x', status: 503 }, true)).toBe(MANUTENCAO);
  });
  it('sem internet no aparelho tem aviso próprio', () => {
    expect(avisoForaDoAr(new TypeError('Failed to fetch'), false)).toBe(SEM_INTERNET);
  });
  it('erros normais seguem como estão', () => {
    expect(avisoForaDoAr({ message: 'Invalid login credentials', status: 400 }, true)).toBeNull();
    expect(avisoForaDoAr({ message: 'Nada foi alterado', status: 404 }, true)).toBeNull();
    expect(avisoForaDoAr(null, true)).toBeNull();
  });
});
