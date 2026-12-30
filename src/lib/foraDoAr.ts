// Quando o servidor não responde, a tela mostra um aviso claro em vez de "Load failed".
export const MANUTENCAO = 'O servidor está em manutenção. Tente de novo em alguns minutos.';
export const SEM_INTERNET = 'Sem internet no aparelho. Confira a conexão e tente de novo.';

const REDE = /load failed|failed to fetch|networkerror|network request failed|fetch failed|err_connection|err_timed_out/i;

export function servidorFora(e: unknown): boolean {
  const x = e as { message?: unknown; status?: unknown; name?: unknown } | null;
  const m = typeof x?.message === 'string' ? x.message : String(e ?? '');
  const st = typeof x?.status === 'number' ? x.status : 0;
  if (st >= 500 && st <= 599) return true;
  if (x?.name === 'AuthRetryableFetchError') return true;
  return REDE.test(m);
}

export function avisoForaDoAr(e: unknown, online = typeof navigator === 'undefined' ? true : navigator.onLine): string | null {
  if (!servidorFora(e)) return null;
  return online ? MANUTENCAO : SEM_INTERNET;
}
