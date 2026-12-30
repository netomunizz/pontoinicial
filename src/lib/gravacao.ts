// Edição/exclusão de UM item (filtro id=eq.) que não alterou nada vira erro visível.
// Sem isto, o banco (RLS) recusa em silêncio e a tela dizia "salvo" sem ter salvo.
export const NADA_ALTERADO = 'Nada foi alterado: esse item não existe mais ou não é seu. Atualize a tela e tente de novo.';

const umItem = (url: string) => url.includes('/rest/v1/') && /[?&]id=eq\./.test(url);

export function fetchSeguro(base: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    const metodo = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (metodo === 'GET') return base(input, { ...init, cache: 'no-store' }); // iPhone às vezes devolvia a lista antiga
    if ((metodo !== 'PATCH' && metodo !== 'DELETE') || !umItem(url)) return base(input, init);
    const h = new Headers(init?.headers);
    const prefer = h.get('Prefer') ?? '';
    const pediuLinhas = prefer.includes('return=representation');
    if (!pediuLinhas) h.set('Prefer', [prefer.replace(/return=\w+/, '').replace(/^,|,$/g, ''), 'return=representation'].filter(Boolean).join(','));
    const r = await base(input, { ...init, headers: h });
    if (!r.ok) return r;
    const corpo = await r.text();
    if (corpo.trim() === '[]') {
      return new Response(JSON.stringify({ code: 'PI404', message: NADA_ALTERADO, details: null, hint: null }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
    const cab = new Headers(r.headers); cab.delete('content-length'); cab.delete('content-encoding');
    return pediuLinhas ? new Response(corpo, { status: r.status, headers: cab }) : new Response(null, { status: 204, headers: cab });
  };
}
