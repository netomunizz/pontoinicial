import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useSessao } from './lib/sessao';
import { configurado } from './lib/supabase';
import { Layout } from './components/Layout';
import { Abertura } from './components/Abertura';
import { Login } from './pages/Login';
import { Grupo } from './pages/Grupo';
import { Painel } from './pages/Painel';
import { PrimeiroAcesso } from './pages/PrimeiroAcesso';
import { NaoEncontrada } from './pages/NaoEncontrada';

// o Início vem junto; as outras telas chegam depois, sem atrasar a abertura
const telas = {
  Hoje: () => import('./pages/Hoje'),
  Cadastros: () => import('./pages/Cadastros'),
  Perfil: () => import('./pages/Perfil'),
  Financeiro: () => import('./pages/Financeiro'),
  Estudos: () => import('./pages/Estudos'),
  Saude: () => import('./pages/Saude'),
  Relatorios: () => import('./pages/Relatorios'),
  Metas: () => import('./pages/Metas'),
  Empreender: () => import('./pages/Empreender'),
};
const Hoje = lazy(() => telas.Hoje().then((m) => ({ default: m.Hoje })));
const Cadastros = lazy(() => telas.Cadastros().then((m) => ({ default: m.Cadastros })));
const Perfil = lazy(() => telas.Perfil().then((m) => ({ default: m.Perfil })));
const Financeiro = lazy(() => telas.Financeiro().then((m) => ({ default: m.Financeiro })));
const Estudos = lazy(() => telas.Estudos().then((m) => ({ default: m.Estudos })));
const Saude = lazy(() => telas.Saude().then((m) => ({ default: m.Saude })));
const Relatorios = lazy(() => telas.Relatorios().then((m) => ({ default: m.Relatorios })));
const Metas = lazy(() => telas.Metas().then((m) => ({ default: m.Metas })));
const Empreender = lazy(() => telas.Empreender().then((m) => ({ default: m.Empreender })));

export function App() {
  const { carregando, sessao, householdId, eu } = useSessao();
  const [abriu, setAbriu] = useState(false);
  if (!configurado) return <Centro>Configuração do banco ausente.</Centro>;
  const abertura = abriu ? null : <Abertura carregando={carregando} aoTerminar={() => setAbriu(true)} />;
  // a tela de baixo já vai montando (e buscando os dados) enquanto a abertura termina
  if (carregando) return abertura;
  return <>{abertura}<Telas logado={!!sessao} casa={!!householdId} configurou={!eu || !!eu.configurado} /></>;
}

function Telas({ logado, casa, configurou }: { logado: boolean; casa: boolean; configurou: boolean }) {
  // depois que o Início abriu, baixa as outras telas por trás para a troca ser na hora
  useEffect(() => {
    if (!logado || !casa) return;
    const t = setTimeout(() => { for (const f of Object.values(telas)) void f().catch(() => undefined); }, 2500);
    return () => clearTimeout(t);
  }, [logado, casa]);
  if (!logado) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (!casa) return <Grupo />;
  if (!configurou) return <PrimeiroAcesso />;
  return (
    <Suspense fallback={<Centro>Carregando…</Centro>}>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Painel />} />
        <Route path="/relatorios" element={<Relatorios />} />
        <Route path="/hoje" element={<Hoje />} />
        <Route path="/cadastros" element={<Cadastros />} />
        <Route path="/financeiro" element={<Financeiro />} />
        <Route path="/saude" element={<Saude />} />
        <Route path="/estudos" element={<Estudos />} />
        <Route path="/metas" element={<Metas />} />
        <Route path="/empreender" element={<Empreender />} />
        <Route path="/perfil" element={<Perfil />} />
        <Route path="*" element={<NaoEncontrada />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

function Centro({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh grid place-items-center text-suave">{children}</div>;
}
