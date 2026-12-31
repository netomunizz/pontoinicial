// Tela de abertura: bola com a porcentagem e, no fim, "Aguarde" vira "Tudo pronto".
import { useEffect, useRef, useState } from 'react';
import { MANUTENCAO, SEM_INTERNET } from '../lib/foraDoAr';

const LETRAS = 'abcdefghijklmnopqrstuvwxyz';
const calmo = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Troca as letras de uma palavra para outra, uma a uma, com letras soltas no meio. */
export function passoMorfar(de: string, para: string, t: number, sorteio: () => number = Math.random) {
  const n = Math.max(de.length, para.length);
  let s = '';
  for (let i = 0; i < n; i++) {
    const vez = 0.35 + (0.65 * (i + 1)) / n; // cada letra vira na sua vez
    if (t >= vez) s += para[i] ?? '';
    else if (t >= vez - 0.35) s += para[i] === ' ' || de[i] === ' ' ? ' ' : LETRAS[Math.floor(sorteio() * LETRAS.length)];
    else s += de[i] ?? '';
  }
  return s.replace(/\s+$/, '');
}

export function Abertura({ carregando, aoTerminar }: { carregando: boolean; aoTerminar: () => void }) {
  const [pct, setPct] = useState(0);
  const [palavra, setPalavra] = useState('Aguarde');
  const [fase, setFase] = useState<'carregando' | 'pronto' | 'saindo'>('carregando');
  const [demorou, setDemorou] = useState(false);
  const fim = useRef(aoTerminar);
  fim.current = aoTerminar;

  // enquanto espera, sobe devagar até 92%
  useEffect(() => {
    if (!carregando) return;
    const t = setInterval(() => setPct((p) => p + (92 - p) * 0.07), 90);
    const d = setTimeout(() => setDemorou(true), 12000);
    return () => { clearInterval(t); clearTimeout(d); };
  }, [carregando]);

  // carregou: vai a 100%, "Pronto", e a palavra se transforma
  useEffect(() => {
    if (carregando) return;
    if (calmo()) { setPct(100); setPalavra('Tudo pronto'); const t = setTimeout(() => fim.current(), 250); return () => clearTimeout(t); }
    let cancelado = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const ir = setInterval(() => setPct((p) => { const n = Math.min(100, p + 9); if (n >= 100) clearInterval(ir); return n; }), 25);
    timers.push(setTimeout(() => {
      if (cancelado) return;
      setFase('pronto');
      const inicio = performance.now(), dur = 650;
      const morfar = setInterval(() => {
        const t = Math.min(1, (performance.now() - inicio) / dur);
        setPalavra(passoMorfar('Aguarde', 'Tudo pronto', t));
        if (t >= 1) clearInterval(morfar);
      }, 40);
      timers.push(morfar as unknown as ReturnType<typeof setTimeout>);
      timers.push(setTimeout(() => setFase('saindo'), dur + 350));
      timers.push(setTimeout(() => fim.current(), dur + 650));
    }, 320));
    return () => { cancelado = true; clearInterval(ir); timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); };
  }, [carregando]);

  if (demorou && carregando) {
    return (
      <div className="min-h-dvh grid place-items-center text-suave">
        <div className="max-w-xs text-center space-y-4 p-6">
          <p role="alert">{navigator.onLine ? MANUTENCAO : SEM_INTERNET}</p>
          <button className="btn-primario w-full" onClick={() => window.location.reload()}>Tentar de novo</button>
        </div>
      </div>
    );
  }

  const r = 52, volta = 2 * Math.PI * r, n = Math.round(pct);
  const pronto = fase !== 'carregando';
  return (
    <div className={`min-h-dvh grid place-items-center transition-opacity duration-300 ${fase === 'saindo' ? 'opacity-0' : 'opacity-100'}`} role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-5">
        <div className="relative size-36">
          <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="60" cy="60" r={r} fill="none" strokeWidth="7" className="stroke-white/10" />
            <circle cx="60" cy="60" r={r} fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-destaque transition-[stroke-dashoffset] duration-150"
              strokeDasharray={volta} strokeDashoffset={volta * (1 - pct / 100)} />
          </svg>
          <span className={`absolute inset-0 grid place-items-center font-bold tabular-nums ${pronto ? 'text-xl text-apoio' : 'text-3xl'}`}>
            {pronto ? 'Pronto' : `${n}%`}
          </span>
        </div>
        <div className="text-center">
          <p className={`text-lg font-semibold tracking-wide min-h-7 ${pronto ? 'text-tinta' : 'text-suave'}`} aria-label={pronto ? 'Tudo pronto' : 'Aguarde'}>{palavra}</p>
          <p className={`text-sm text-suave transition-opacity ${pronto ? 'opacity-0' : 'opacity-100'}`}>Só um momento</p>
        </div>
      </div>
    </div>
  );
}
