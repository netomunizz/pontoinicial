import { describe, expect, it } from 'vitest';
import { emailInterno, normalizarUsuario, usuarioDoEmail } from './usuario';

describe('usuário', () => {
  it('normaliza e valida', () => {
    expect(normalizarUsuario('  João.Silva ')).toBe('joao.silva');
    expect(normalizarUsuario('ab')).toBeNull();
    expect(normalizarUsuario('com espaço')).toBeNull();
    expect(normalizarUsuario('x@y')).toBeNull();
    expect(normalizarUsuario('.ponto')).toBeNull();
  });
  it('ida e volta do endereço interno', () => {
    expect(usuarioDoEmail(emailInterno('neto'))).toBe('neto');
  });
});
