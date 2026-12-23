// Dinheiro no front sempre em CENTAVOS inteiros (nunca soma float). O banco usa NUMERIC(14,2).
export type Centavos = number;

export function centavos(v: number | string | null | undefined): Centavos {
  if (v === null || v === undefined || v === '') return 0;
  const s = String(v).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error(`valor monetário inválido: ${s}`);
  const neg = s.startsWith('-');
  const [i, d = ''] = s.replace('-', '').split('.');
  const c = Number(i) * 100 + Number((d + '00').slice(0, 2));
  return neg ? -c : c;
}

/** "1.234,56" / "1234,5" / "10" → centavos; null se inválido. */
export function lerValorDigitado(txt: string): Centavos | null {
  const s = txt.trim().replace(/^R\$\s*/, '').replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return centavos(s);
}

/** Centavos → string decimal para enviar ao banco ("12.30"). */
export function paraDecimal(c: Centavos): string {
  const neg = c < 0; const a = Math.abs(c);
  return `${neg ? '-' : ''}${Math.trunc(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function brl(c: Centavos): string { return fmt.format(c / 100); }
