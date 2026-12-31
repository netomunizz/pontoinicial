import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSessao } from '../lib/sessao';
import { supabase } from '../lib/supabase';
import { BookOpen, BriefcaseBusiness, CalendarCheck, ChartColumn, ClipboardList, FlaskConical, HeartPulse, House, LayoutGrid, LogOut, UserRound, Wallet } from 'lucide-react';
import { IconeIA, IconeMetas } from './Icones';
import { useAoVoltar } from '../lib/eventos';
import { Marca } from './Marca';
import { Protecao } from './Protecao';

const Assistente = lazy(() => import('./Assistente').then((m) => ({ default: m.Assistente })));

const INICIO = { to: '/', rotulo: 'Início', Icone: House };
const FINANCAS = { to: '/financeiro', rotulo: 'Finanças', Icone: Wallet };
const SAUDE = { to: '/saude', rotulo: 'Saúde', Icone: HeartPulse };
const CHECKIN = { to: '/hoje', rotulo: 'Check-in', Icone: CalendarCheck };
const ESTUDOS = { to: '/estudos', rotulo: 'Estudos', Icone: BookOpen };
const METAS = { to: '/metas', rotulo: 'Metas', Icone: IconeMetas };
const EMPREENDER = { to: '/empreender', rotulo: 'Empreender', Icone: BriefcaseBusiness };
const RELATORIOS = { to: '/relatorios', rotulo: 'Relatórios', Icone: ChartColumn };
const CADASTROS = { to: '/cadastros', rotulo: 'Cadastros', Icone: ClipboardList };
const PERFIL = { to: '/perfil', rotulo: 'Perfil', Icone: UserRound };

// computador: tudo à vista, em três grupos. celular: 4 telas do dia a dia, o resto em "Mais"
const GRUPOS = [[INICIO, CHECKIN, FINANCAS, SAUDE, ESTUDOS], [RELATORIOS, METAS, EMPREENDER], [CADASTROS, PERFIL]];
const MAIS = [CHECKIN, ESTUDOS, EMPREENDER, METAS, RELATORIOS, CADASTROS, PERFIL];

function sair() {
  window.location.hash = '#/';
  void supabase.auth.signOut();
}

export function Layout() {
  useAoVoltar();
  const [assistente, setAssistente] = useState(false);
  const [mais, setMais] = useState(false);
  const { modoTeste } = useSessao();
  const { pathname } = useLocation();
  const fechar = useCallback(() => setAssistente(false), []);
  useEffect(() => {
    const abrir = () => setAssistente(true);
    window.addEventListener('vida:assistente', abrir);
    return () => window.removeEventListener('vida:assistente', abrir);
  }, []);
  // completa as contas de todo mês (categorias e fornecedores) até 12 meses à frente
  useEffect(() => { void supabase.rpc('renovar_cobrancas').then(() => undefined); }, []);
  useEffect(() => { setMais(false); window.scrollTo(0, 0); }, [pathname]);
  const emMais = MAIS.some((x) => x.to === pathname);

  return (
    <div className="min-h-dvh md:flex">
      <aside className="hidden md:flex md:w-60 shrink-0 flex-col gap-1 p-4 sticky top-0 h-dvh overflow-y-auto border-r border-white/8">
        <div className="flex items-center gap-2.5 px-3 py-4 mb-2">
          <Marca className="h-10 w-auto" />
          <span className="font-titulo font-extrabold text-xl tracking-tight leading-none">Ponto Inicial</span>
        </div>
        {GRUPOS.map((g, i) => (
          <div key={i} className={`flex flex-col gap-0.5 ${i ? 'mt-3 pt-3 border-t border-white/8' : ''}`}>
            {g.map(({ to, rotulo, Icone }) => (
              <NavLink key={to} to={to} end className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${isActive ? 'bg-destaque-suave text-destaque-forte font-semibold' : 'text-suave hover:bg-white/6 hover:text-tinta'}`}>
                <Icone size={19} /> {rotulo}
              </NavLink>
            ))}
          </div>
        ))}
        <button onClick={sair} className="mt-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-suave transition-colors hover:bg-white/6 hover:text-tinta">
          <LogOut size={19} /> Sair
        </button>
        <button onClick={() => setAssistente(true)} className="btn-primario mt-auto w-full py-3"><IconeIA size={19} suave="#ffffff" /> Assistente IA</button>
      </aside>

      <main className="flex-1 min-w-0 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:p-8 max-w-5xl w-full mx-auto">
        {modoTeste && (
          <NavLink to="/cadastros?aba=teste" className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-2.5 text-sm text-amber-200">
            <FlaskConical size={16} className="shrink-0" /><span><b>Modo teste</b> · nada aqui é real e tudo será apagado ao sair. Toque para sair.</span>
          </NavLink>
        )}
        <div key={pathname} className="entrar"><Protecao><Suspense fallback={<p className="text-suave p-4">Carregando…</p>}><Outlet /></Suspense></Protecao></div>
      </main>

      <nav aria-label="Principal" className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-cartao border-t border-white/8 grid grid-cols-5 items-end px-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]">
        <ItemNav {...INICIO} />
        <ItemNav {...FINANCAS} />
        <button onClick={() => setAssistente(true)} aria-label="Assistente" className="flex flex-col items-center gap-1 pb-1.5 text-[11px] text-suave">
          <span className="grid place-items-center size-14 -mt-5 rounded-full bg-destaque text-sobre ring-[5px] ring-fundo transition active:scale-95"><IconeIA size={27} suave="#ffffff" /></span>
          <span className="whitespace-nowrap">Assistente<span className="hidden min-[380px]:inline"> IA</span></span>
        </button>
        <ItemNav {...SAUDE} />
        <button onClick={() => setMais(true)} aria-expanded={mais} className={`flex flex-col items-center gap-1 pt-2.5 pb-1.5 text-[11px] ${emMais ? 'text-destaque-forte font-semibold' : 'text-suave'}`}>
          <LayoutGrid size={22} /> Mais
        </button>
      </nav>

      {mais && <FolhaMais fechar={() => setMais(false)} />}
      {assistente && <Suspense fallback={null}><Assistente fechar={fechar} /></Suspense>}
    </div>
  );
}

type Item = typeof INICIO | typeof METAS;

function ItemNav({ to, rotulo, Icone }: Item) {
  return (
    <NavLink to={to} end className={({ isActive }) => `flex flex-col items-center gap-1 pt-2.5 pb-1.5 text-[11px] ${isActive ? 'text-destaque-forte font-semibold' : 'text-suave'}`}>
      <Icone size={22} /> {rotulo}
    </NavLink>
  );
}

function FolhaMais({ fechar }: { fechar: () => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caixa.current?.querySelector('a')?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); antes?.focus({ preventScroll: true }); };
  }, [fechar]);
  return (
    <div className="md:hidden fixed inset-0 z-40 flex items-end" role="dialog" aria-modal="true" aria-label="Mais telas">
      <button className="veu absolute inset-0 bg-[#050811]/60" aria-label="Fechar" onClick={fechar} />
      <div ref={caixa} className="folha relative w-full rounded-t-[1.75rem] bg-cartao border-t border-white/10 px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-3 gap-2">
          {MAIS.map(({ to, rotulo, Icone }) => (
            <NavLink key={to} to={to} end onClick={fechar} className={({ isActive }) =>
              `flex flex-col items-center gap-2 rounded-2xl py-4 text-sm font-medium transition-colors ${isActive ? 'bg-destaque-suave text-destaque-forte' : 'active:bg-white/8'}`}>
              <Icone size={25} /> {rotulo}
            </NavLink>
          ))}
          <button onClick={sair} className="flex flex-col items-center gap-2 rounded-2xl py-4 text-sm font-medium text-suave active:bg-white/8">
            <LogOut size={25} /> Sair
          </button>
        </div>
        <button className="btn-claro w-full mt-3" onClick={fechar}>Fechar</button>
      </div>
    </div>
  );
}
