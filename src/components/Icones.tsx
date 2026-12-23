// Ícones próprios do app (traço arredondado + preenchimento apoio suave), no estilo da logo.
// Mesma forma de uso dos ícones do lucide: <IconeTreino size={18} className="text-apoio" />
import type { ReactNode } from 'react';

interface Props { size?: number; className?: string; suave?: string }
type Icone = (p: Props) => ReactNode;

const T = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function base(desenho: (s: { fill: string; fillOpacity: number }) => ReactNode): Icone {
  return function Icone({ size = 24, className = '', suave = 'var(--color-apoio)' }: Props) {
    return <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">{desenho({ fill: suave, fillOpacity: 0.22 })}</svg>;
  };
}

const MONTANHA = 'M3 20 L10 8 L13.5 13.5 L16 10.5 L21 20 Z';
export const IconeMetas = base((s) => <><path d={MONTANHA} {...s} /><path d={`${MONTANHA} M10 8 V3 L14.5 4.6 L10 6.2`} {...T} /></>);

export const IconeTreino = base((s) => <>
  <rect x="5" y="6" width="3.2" height="12" rx="1.2" {...s} /><rect x="15.8" y="6" width="3.2" height="12" rx="1.2" {...s} />
  <path d="M8.2 12 H15.8 M2.5 9.5 V14.5 M21.5 9.5 V14.5" {...T} />
  <rect x="5" y="6" width="3.2" height="12" rx="1.2" {...T} /><rect x="15.8" y="6" width="3.2" height="12" rx="1.2" {...T} />
</>);

export const IconePeso = base((s) => <>
  <rect x="3.5" y="3.5" width="17" height="17" rx="5" {...s} /><rect x="3.5" y="3.5" width="17" height="17" rx="5" {...T} />
  <path d="M8 10 A4.6 4.6 0 0 1 16 10 M12 10.5 L14 7.8" {...T} />
</>);

/** Alimentação: prato com garfo e faca */
export const IconePrato = base((s) => <>
  <circle cx="12" cy="12" r="5.4" {...s} /><circle cx="12" cy="12" r="5.4" {...T} /><circle cx="12" cy="12" r="2.6" {...T} />
  <path d="M2.6 3.5 V7.6 C2.6 8.7 3.3 9.4 4 9.4 C4.7 9.4 5.4 8.7 5.4 7.6 V3.5 M4 3.5 V20.5" {...T} />
  <path d="M21.4 3.5 C20 4.8 19.4 7 19.4 10 H21.4 V20.5" {...T} />
</>);

const CORACAO = 'M12 20 C5 15.6 3 12 3 8.9 C3 6.3 5 4.5 7.4 4.5 C9.3 4.5 10.9 5.6 12 7.2 C13.1 5.6 14.7 4.5 16.6 4.5 C19 4.5 21 6.3 21 8.9 C21 12 19 15.6 12 20 Z';
export const IconeCardio = base((s) => <><path d={CORACAO} {...s} /><path d={CORACAO} {...T} /><path d="M6.5 12 H9 L10.5 9.4 L13 14.6 L14.5 12 H17.5" {...T} /></>);

const BALAO = 'M4 7 C4 5.3 5.3 4 7 4 H17 C18.7 4 20 5.3 20 7 V14 C20 15.7 18.7 17 17 17 H10.5 L6.5 20 V17 C5.1 17 4 15.9 4 14.5 Z';
/** Assistente (lançar por mensagem): balão de conversa com brilho */
export const IconeIA = base((s) => <>
  <path d={BALAO} {...s} /><path d={BALAO} {...T} />
  <path d="M12 7.3 L12.9 9.6 L15.2 10.5 L12.9 11.4 L12 13.7 L11.1 11.4 L8.8 10.5 L11.1 9.6 Z" fill="currentColor" />
</>);
