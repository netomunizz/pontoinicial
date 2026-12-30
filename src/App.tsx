import { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { MANUTENCAO, SEM_INTERNET } from './lib/foraDoAr';
import { useSessao } from './lib/sessao';
import { configurado } from './lib/supabase';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Grupo } from './pages/Grupo';
import { Hoje } from './pages/Hoje';
import { Painel } from './pages/Painel';
import { Cadastros } from './pages/Cadastros';
import { Perfil } from './pages/Perfil';
import { Financeiro } from './pages/Financeiro';
import { Estudos } from './pages/Estudos';
import { Saude } from './pages/Saude';
import { Relatorios } from './pages/Relatorios';
import { Metas } from './pages/Metas';
import { Empreender } from './pages/Empreender';
import { PrimeiroAcesso } from './pages/PrimeiroAcesso';
import { NaoEncontrada } from './pages/NaoEncontrada';

export function App() {
  const { carregando, sessao, householdId, eu } = useSessao();
  if (!configurado) return <Centro>Configuração do banco ausente.</Centro>;
  if (carregando) return <Carregando />;
  if (!sessao) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (!householdId) return <Grupo />;
  if (eu && !eu.configurado) return <PrimeiroAcesso />;
  return (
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
  );
}

// se o servidor não responde, não fica só "Carregando…" para sempre
function Carregando() {
  const [demorou, setDemorou] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDemorou(true), 12000); return () => clearTimeout(t); }, []);
  if (!demorou) return <Centro>Carregando…</Centro>;
  return (
    <Centro>
      <div className="max-w-xs text-center space-y-4 p-6">
        <p role="alert">{navigator.onLine ? MANUTENCAO : SEM_INTERNET}</p>
        <button className="btn-primario w-full" onClick={() => window.location.reload()}>Tentar de novo</button>
      </div>
    </Centro>
  );
}

function Centro({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh grid place-items-center text-suave">{children}</div>;
}
