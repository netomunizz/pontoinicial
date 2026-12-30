import { describe, expect, it } from 'vitest';
import { fetchSeguro, NADA_ALTERADO } from './gravacao';

const falso = (corpo: string, status = 200) => {
  const chamadas: { url: string; prefer: string | null }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    chamadas.push({ url: String(input), prefer: new Headers(init?.headers).get('Prefer') });
    return new Response(corpo, { status });
  }) as typeof fetch;
  return { f, chamadas };
};

describe('fetchSeguro', () => {
  it('edição de 1 item que não alterou nada vira erro', async () => {
    const { f, chamadas } = falso('[]');
    const r = await fetchSeguro(f)('https://x.supabase.co/rest/v1/metas?id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' } });
    expect(r.status).toBe(404);
    expect((await r.json()).message).toBe(NADA_ALTERADO);
    expect(chamadas[0].prefer).toBe('return=representation');
  });
  it('edição que alterou devolve sucesso sem corpo quando não pediram linhas', async () => {
    const { f } = falso('[{"id":"1"}]');
    const r = await fetchSeguro(f)('https://x.supabase.co/rest/v1/metas?id=eq.1', { method: 'DELETE' });
    expect(r.status).toBe(204);
  });
  it('quando pediram as linhas, devolve as linhas', async () => {
    const { f } = falso('[{"id":"1"}]');
    const r = await fetchSeguro(f)('https://x.supabase.co/rest/v1/metas?id=eq.1&select=id', { method: 'PATCH', headers: { Prefer: 'return=representation' } });
    expect(await r.json()).toEqual([{ id: '1' }]);
  });
  it('não mexe em leitura, upsert nem exclusão por outros filtros', async () => {
    for (const [url, method] of [['https://x.supabase.co/rest/v1/metas?id=eq.1', 'GET'], ['https://x.supabase.co/rest/v1/metas', 'POST'], ['https://x.supabase.co/rest/v1/daily_checkins?user_id=eq.1&dia=eq.2027-01-01', 'DELETE']]) {
      const { f, chamadas } = falso('[]');
      const r = await fetchSeguro(f)(url, { method });
      expect(r.status).toBe(200);
      expect(chamadas[0].prefer).toBeNull();
    }
  });
});

describe('leitura sem cache', () => {
  it('GET sempre vai à rede (no-store)', async () => {
    let visto: RequestInit | undefined;
    const f = fetchSeguro(async (_i, init) => { visto = init; return new Response('[]'); });
    await f('https://x.supabase.co/rest/v1/contas?select=*');
    expect(visto?.cache).toBe('no-store');
  });
});
