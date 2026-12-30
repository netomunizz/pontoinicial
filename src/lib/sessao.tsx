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

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [membros, setMembros] = useState<Perfil[]>([]);
  const [casal, setCasal] = useState<Estado['casal']>({ juntos: null, casados: null });
  const [admins, setAdmins] = useState<string[]>([]);
  const [modoTeste, setModoTeste] = useState(false);
  const [carregando, setCarregando] = useState(true);

  async function carregarGrupo(s: Session | null) {
    if (!s) { setHouseholdId(null); setMembros([]); setAdmins([]); setModoTeste(false); return; }
    const { data: m } = await supabase.from('household_members').select('household_id').eq('user_id', s.user.id).maybeSingle();
    setHouseholdId(m?.household_id ?? null);
    if (m?.household_id) {
      const { data: h } = await supabase.from('households').select('juntos_desde, casados_desde').eq('id', m.household_id).maybeSingle();
      setCasal({ juntos: h?.juntos_desde ?? null, casados: h?.casados_desde ?? null });
    }
    const { data: pap } = await supabase.from('household_members').select('user_id, papel');
    setAdmins((pap ?? []).filter((x) => x.papel === 'admin').map((x) => x.user_id));
    const { data: mt } = await supabase.rpc('modo_teste_ativo');
    setModoTeste(mt === true);
    const { data: ps } = await supabase.from('profiles').select('id, nome, meta_agua_ml, altura_cm, peso_inicial, peso_meta, frequencia_peso_dias, configurado, nascimento, meta_treinos_semana, meta_estudo_semana_min').order('criado_em');
    setMembros(ps ?? []);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSessao(data.session);
      await carregarGrupo(data.session);
      setCarregando(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, s) => {
      setSessao(s);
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
