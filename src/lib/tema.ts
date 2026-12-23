// Aparência: escuro (padrão), claro ou automático (segue o celular). Fica guardada só neste aparelho.
export type Tema = 'escuro' | 'claro' | 'auto';
const CHAVE = 'vida-tema';
const sistema = () => window.matchMedia('(prefers-color-scheme: light)');

export function temaAtual(): Tema {
  try { const t = localStorage.getItem(CHAVE); return t === 'claro' || t === 'auto' ? t : 'escuro'; } catch { return 'escuro'; }
}
function aplicar(t: Tema) {
  const claro = t === 'claro' || (t === 'auto' && sistema().matches);
  document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', claro ? '#eef1f9' : '#0a0f1f');
}
export function mudarTema(t: Tema) {
  try { localStorage.setItem(CHAVE, t); } catch { /* sem armazenamento: vale só agora */ }
  aplicar(t);
}
export function iniciarTema() {
  aplicar(temaAtual());
  sistema().addEventListener('change', () => aplicar(temaAtual()));
}
