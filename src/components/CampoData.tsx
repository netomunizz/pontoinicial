import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { isoLocal } from '../lib/datas';
import { completar, lerBr, mascara, paraBr } from '../lib/dataBr';

/** Data só com números (dd/mm/aaaa). O campo nativo do iPhone escreve por extenso e vaza do card; aqui ele fica só no botão do calendário. */
export function CampoData({ valor, mudar, min, max, required, className = '', rotulo }: {
  valor: string; mudar: (iso: string) => void; min?: string; max?: string; required?: boolean; className?: string; rotulo?: string;
}) {
  const [txt, setTxt] = useState(paraBr(valor));
  const campo = useRef<HTMLInputElement>(null);
  // mudou por fora (seta do dia, limpar formulário): acompanha; enquanto digita, não mexe
  useEffect(() => { setTxt((t) => (lerBr(t, min, max) === valor ? t : paraBr(valor))); }, [valor, min, max]);
  useEffect(() => { campo.current?.setCustomValidity(txt && !lerBr(txt, min, max) ? 'Digite uma data válida, como 22/12/2026.' : ''); }, [txt, min, max]);

  function digitar(novo: string) {
    setTxt(novo);
    const iso = lerBr(novo, min, max);
    if (iso !== valor) mudar(iso);
  }
  return (
    <span className={`relative block min-w-0 ${className}`}>
      <input ref={campo} className="campo pl-3 pr-9 tabular-nums" type="text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" maxLength={10}
        value={txt} required={required} aria-label={rotulo} onFocus={(e) => e.target.select()} onChange={(e) => digitar(mascara(e.target.value))}
        onBlur={() => { const c = completar(txt, isoLocal(), min, max); if (c !== txt) digitar(c); else if (valor && !lerBr(txt, min, max)) setTxt(paraBr(valor)); }} />
      <span className="absolute inset-y-0 right-0 w-9 grid place-items-center overflow-hidden rounded-r-xl text-suave">
        <CalendarDays size={17} aria-hidden="true" />
        <input type="date" tabIndex={-1} aria-label="Abrir calendário" className="absolute inset-0 size-full opacity-0 cursor-pointer" value={valor} min={min} max={max}
          onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* o próprio toque abre */ } }} onChange={(e) => e.target.value && digitar(paraBr(e.target.value))} />
      </span>
    </span>
  );
}
