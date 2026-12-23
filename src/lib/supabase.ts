import { createClient } from '@supabase/supabase-js';
import { fetchSeguro } from './gravacao';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

export const configurado = Boolean(url && key);
if (key?.startsWith('sb_secret_')) throw new Error('Chave secret no front: proibido. Use a publishable.');

export const supabase = createClient(url ?? 'http://invalido.local', key ?? 'x', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'vida-auth', flowType: 'pkce' },
  global: { fetch: fetchSeguro() },
});
