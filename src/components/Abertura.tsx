// Tela de abertura: bola com a porcentagem e, no fim, "Aguarde" vira "Tudo pronto".
import { useEffect, useRef, useState } from 'react';
import { MANUTENCAO, SEM_INTERNET } from '../lib/foraDoAr';

const LETRAS = 'abcdefghijklmnopqrstuvwxyz';
const calmo = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Letra por letra de uma palavra virando outra; `fixa` = já chegou na letra final. */
export function letrasMorfar(de: string, para: string, t: number, sorteio: () => number = Math.random) {
  const n = Math.max(de.length, para.length);
  const out: { c: string; fixa: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const vez = 0.35 + (0.65 * (i + 1)) / n; // cada letra vira na sua vez
    if (t >= vez) out.push({ c: para[i] ?? '', fixa: true });
    else if (t >= vez - 0.35) out.push({ c: para[i] === ' ' || de[i] === ' ' ? ' ' : LETRAS[Math.floor(sorteio() * LETRAS.length)], fixa: false });
    else out.push({ c: de[i] ?? '', fixa: t === 0 });
  }
  while (out.length && !out[out.length - 1].c.trim()) out.pop();
  return out;
}
export const passoMorfar = (de: string, para: string, t: number, sorteio?: () => number) => letrasMorfar(de, para, t, sorteio).map((x) => x.c).join('');

const suave = (x: number) => 1 - Math.pow(1 - x, 3);

export function Abertura({ carregando, aoTerminar }: { carregando: boolean; aoTerminar: () => void }) {
  const [pct, setPct] = useState(0);
  const [letras, setLetras] = useState(() => letrasMorfar('Aguarde', 'Tudo pronto', 0));
  const [fase, setFase] = useState<'carregando' | 'pronto' | 'saindo'>('carregando');
  const [demorou, setDemorou] = useState(false);
  const fim = useRef(aoTerminar);
  fim.current = aoTerminar;
  const carregou = useRef(!carregando);
  carregou.current = !carregando;

  useEffect(() => { const d = setTimeout(() => setDemorou(true), 12000); return () => clearTimeout(d); }, []);

  // um só laço de animação: a bola anda macia até o alvo; no fim, "Pronto" e a palavra se transforma
  useEffect(() => {
    const reduzido = calmo();
    const inicio = performance.now();
    let mostrado = 0, antes = inicio, quando: number | null = null, quadro = 0, ultimaTroca = 0;
    const passo = (agora: number) => {
      const dt = Math.min(64, agora - antes); antes = agora;
      const alvo = carregou.current ? 100 : 92 * (1 - Math.exp(-(agora - inicio) / 1400));
      mostrado += (alvo - mostrado) * (1 - Math.exp(-dt / (carregou.current ? 45 : 160)));
      if (carregou.current && 100 - mostrado < 0.4) mostrado = 100;
      setPct(mostrado);
      if (mostrado === 100 && quando === null) {
        quando = agora; setFase('pronto');
        if (reduzido) { setLetras(letrasMorfar('Aguarde', 'Tudo pronto', 1)); }
      }
      if (quando !== null) {
        const t = agora - quando, dur = reduzido ? 0 : 420;
        if (!reduzido && t <= dur + 40 && agora - ultimaTroca > 45) { ultimaTroca = agora; setLetras(letrasMorfar('Aguarde', 'Tudo pronto', suave(Math.min(1, t / dur)))); }
        if (t > dur + 160) setFase('saindo');
        if (t > dur + 380) { fim.current(); return; }
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, []);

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

  const r = 52, volta = 2 * Math.PI * r;
  const pronto = fase !== 'carregando';
  return (
    <div className={`fixed inset-0 z-[200] bg-fundo grid place-items-center transition-[opacity,transform,filter] duration-200 ease-out ${fase === 'saindo' ? 'opacity-0 scale-[1.04] blur-[2px]' : 'opacity-100'}`} role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-5">
        <div className={`relative size-32 ${pronto ? 'abertura-estalo' : 'abertura-respira'}`}>
          <svg viewBox="0 0 120 120" className="size-full -rotate-90 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="abertura-cor" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--color-destaque)" />
                <stop offset="1" stopColor="var(--color-par)" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r={r} fill="none" strokeWidth="6" className="stroke-white/8" />
            <circle cx="60" cy="60" r={r} fill="none" strokeWidth="6" strokeLinecap="round" stroke="url(#abertura-cor)"
              className="abertura-brilho" strokeDasharray={volta} strokeDashoffset={volta * (1 - pct / 100)} />
          </svg>
          <span className={`absolute inset-0 grid place-items-center text-[1.7rem] font-bold tabular-nums transition-[opacity,transform] duration-300 ${pronto ? 'opacity-0 scale-75' : 'opacity-100'}`}>{Math.round(pct)}%</span>
          <span className={`absolute inset-0 grid place-items-center text-lg font-bold text-apoio transition-[opacity,transform] duration-300 delay-75 ${pronto ? 'opacity-100' : 'opacity-0 scale-110'}`}>Pronto</span>
        </div>
        <div className="text-center">
          <p className="text-lg font-semibold tracking-wide min-h-7" aria-label={pronto ? 'Tudo pronto' : 'Aguarde'}>
            {letras.map((x, i) => <span key={i} className={`transition-colors duration-200 ${x.fixa ? (pronto ? 'text-tinta' : 'text-suave') : 'text-destaque-forte opacity-70'}`}>{x.c === ' ' ? '\u00a0' : x.c}</span>)}
          </p>
          <p className={`text-sm text-suave transition-opacity duration-300 ${pronto ? 'opacity-0' : 'opacity-100'}`}>Só um momento</p>
        </div>
      </div>
    </div>
  );
}
