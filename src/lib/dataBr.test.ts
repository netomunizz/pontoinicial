import { describe, expect, it } from 'vitest';
import { completar, lerBr, mascara, paraBr } from './dataBr';

const HOJE = '2026-12-22';
describe('data em números', () => {
  it('coloca as barras e volta para o formato interno', () => {
    expect([mascara('2'), mascara('22'), mascara('221'), mascara('22122026'), mascara('22/12/20269')]).toEqual(['2', '22', '22/1', '22/12/2026', '22/12/2026']);
    expect(paraBr('2026-12-22')).toBe('22/12/2026'); expect(paraBr('')).toBe('');
    expect(lerBr('22/12/2026')).toBe('2026-12-22'); expect(lerBr('29/02/2028')).toBe('2028-02-29');
  });
  it('recusa data incompleta, inexistente ou fora do limite', () => {
    for (const t of ['', '22/12', '31/02/2026', '29/02/2026', '10/13/2026', '00/12/2026', '01/01/0026']) expect(lerBr(t)).toBe('');
    expect(lerBr('23/12/2026', undefined, HOJE)).toBe(''); expect(lerBr('21/12/2026', HOJE)).toBe('');
  });
  it('completa o ano', () => {
    expect(completar('22/12/26', HOJE)).toBe('22/12/2026'); expect(completar('05/01', HOJE)).toBe('05/01/2026');
    expect(completar('08/01/92', HOJE, '1900-01-01', HOJE)).toBe('08/01/1992');
    expect(completar('08/01', HOJE, '1900-01-01', HOJE)).toBe('08/01'); expect(completar('3', HOJE)).toBe('3');
  });
});
