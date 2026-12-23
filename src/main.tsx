import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './index.css';
import { App } from './App';
import { SessaoProvider } from './lib/sessao';
import { iniciarTema } from './lib/tema';

// dentro de um iframe de outro site o app não abre (evita que alguém esconda a tela atrás de outra página)
const emQuadro = (() => { try { return window.top !== window.self; } catch { return true; } })();
if (emQuadro) {
  try { window.top!.location.href = window.location.href; } catch { /* bloqueado pelo outro site */ }
  throw new Error('aberto dentro de um iframe');
}

iniciarTema();

// abrir o app (ou entrar de novo) começa sempre no Início; só recarregar a página fica onde estava
if ((performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate') window.history.replaceState(null, '', '#/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <SessaoProvider>
        <App />
      </SessaoProvider>
    </HashRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL });
}
