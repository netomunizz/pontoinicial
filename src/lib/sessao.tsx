import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Perfil } from './tipos';
import { avisoForaDoAr } from './foraDoAr';

interface Estado {
  carregando: boolean;
  sessao: Session | null;
  householdId: string | null;
  membros: Perfil[];
  /** quem é administrador do espaço (household_members.papel = 'admin') */
  admins: string[];
  /** administrador está no modo teste (espaço separado, apagado ao sair) */
  modoTeste: boolean;
  /** datas do casal, configuradas no Perfil */
  casal: { juntos: string | null; casados: string | null };
  eu: Perfil | null;
  recarregar: () => Promise<void>;
}
const Ctx = createContext<Estado | null>(null);

interface Grupo { uid: string; householdId: string | null; casal: Estado['casal']; admins: string[]; modoTeste: boolean; membros: Perfil[] }
const VAZIO: Grupo = { uid: '', householdId: null, casal: { juntos: null, casados: null }, admins: [], modoTeste: false, membros: [] };
const GUARDADO = 'vida-grupo';
function guardado(uid: string): Grupo | null {
  try {
    const g = JSON.parse(localStorage.getItem(GUARDADO) ?? 'null') as Grupo | null;
    return g && g.uid === uid && g.householdId && Array.isArray(g.membros) ? g : null;
  } catch { return null; }
}

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [membros, setMembros] = useState<Perfil[]>([]);
  const [casal, setCasal] = useState<Estado['casal']>({ juntos: null, casados: null });
  const [admins, setAdmins] = useState<string[]>([]);
  const [modoTeste, setModoTeste] = useState(false);
  const [carregando, setCarregando] = useState(true);

  function aplicar(g: Grupo) {
    setHouseholdId(g.householdId); setCasal(g.casal); setAdmins(g.admins); setModoTeste(g.modoTeste); setMembros(g.membros);
  }

  async function carregarGrupo(s: Session | null) {
    if (!s) { aplicar(VAZIO); localStorage.removeItem(GUARDADO); return; }
    // tudo ao mesmo tempo (antes era um pedido depois do outro)
    const [m, pap, mt, ps] = await Promise.all([
      supabase.from('household_members').select('household_id').eq('user_id', s.user.id).maybeSingle(),
      supabase.from('household_members').select('user_id, papel'),
      supabase.rpc('modo_teste_ativo'),
      supabase.from('profiles').select('id, nome, meta_agua_ml, altura_cm, peso_inicial, peso_meta, frequencia_peso_dias, configurado, nascimento, meta_treinos_semana, meta_estudo_semana_min').order('criado_em'),
    ]);
    if (m.error || pap.error || ps.error) return; // sem rede: fica o que já estava
    const hid = m.data?.household_id ?? null;
    const h = hid ? (await supabase.from('households').select('juntos_desde, casados_desde').eq('id', hid).maybeSingle()).data : null;
    const g: Grupo = {
      uid: s.user.id, householdId: hid, casal: { juntos: h?.juntos_desde ?? null, casados: h?.casados_desde ?? null },
      admins: (pap.data ?? []).filter((x) => x.papel === 'admin').map((x) => x.user_id), modoTeste: mt.data === true, membros: ps.data ?? [],
    };
    aplicar(g);
    try { localStorage.setItem(GUARDADO, JSON.stringify(g)); } catch { /* sem espaço: segue */ }
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSessao(data.session);
      // abre na hora com o que ficou guardado neste aparelho e atualiza por trás
      const g = data.session ? guardado(data.session.user.id) : null;
      if (g) { aplicar(g); setCarregando(false); void carregarGrupo(data.session); return; }
      await carregarGrupo(data.session);
      setCarregando(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => {
      setSessao(s);
      if (ev !== 'SIGNED_IN' && ev !== 'SIGNED_OUT' && ev !== 'USER_UPDATED') return;
      // fora do callback para não travar o cliente de auth
      setTimeout(() => { void carregarGrupo(s); }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const eu = membros.find((p) => p.id === sessao?.user.id) ?? null;
  return (
    <Ctx.Provider value={{ carregando, sessao, householdId, membros, admins, modoTeste, casal, eu, recarregar: () => carregarGrupo(sessao) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSessao(): Estado {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSessao fora do provider');
  return c;
}

export function mensagemErro(e: unknown): string {
  const fora = avisoForaDoAr(e);
  if (fora) return fora;
  const m = (e as { message?: string })?.message ?? String(e);
  if (m.includes('Invalid login credentials')) return 'Usuário ou senha incorretos.';
  if (m.includes('User already registered')) return 'Esse usuário já existe. Escolha outro.';
  if (m.includes('Signups not allowed')) return 'Cadastro fechado. Fale com seu par.';
  if (m.includes('Email not confirmed')) return 'Conta ainda não liberada. Tente de novo em instantes.';
  if (m.includes('Password should be')) return 'A senha precisa ter pelo menos 8 caracteres.';
  return m;
}
