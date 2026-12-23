// Datas digitadas só com números: 22122026 vira 22/12/2026. Por dentro continua AAAA-MM-DD.
export const paraBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** Coloca as barras enquanto a pessoa digita. */
export function mascara(txt: string): string {
  const n = txt.replace(/\D/g, '').slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/');
}

/** "22/12/2026" -> "2026-12-22"; vazio se estiver incompleta, não existir (31/02) ou sair dos limites. */
export function lerBr(txt: string, min?: string, max?: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt);
  if (!m) return '';
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a < 1900 || mes < 1 || mes > 12 || d < 1 || d > new Date(a, mes, 0).getDate()) return '';
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return (min && iso < min) || (max && iso > max) ? '' : iso;
}

/** Ao sair do campo: "221226" vira 22/12/2026 e "2212" usa o ano atual (menos em nascimento, onde o ano importa). */
export function completar(txt: string, hoje: string, min?: string, max?: string): string {
  const n = txt.replace(/\D/g, ''), base = n.slice(0, 4);
  if (n.length === 6) {
    const atual = lerBr(mascara(`${base}20${n.slice(4)}`), min, max);
    return paraBr(atual || lerBr(mascara(`${base}19${n.slice(4)}`), min, max)) || txt;
  }
  if (n.length === 4 && !min?.startsWith('19')) return paraBr(lerBr(mascara(base + hoje.slice(0, 4)), min, max)) || txt;
  return txt;
}
