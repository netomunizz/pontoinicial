// Nome que se edita no lugar: toque no lápis, escreva, salve.
import { useState, type ReactNode } from 'react';
import { Check, Pencil, X } from 'lucide-react';

export function NomeEditavel({ nome, max = 60, salvar, pode = true, children }: { nome: string; max?: number; salvar: (n: string) => Promise<unknown>; pode?: boolean; children?: ReactNode }) {
  const [ed, setEd] = useState(false); const [n, setN] = useState(nome);
  if (!ed) return <>
    {children ?? <span className="flex-1 min-w-0 break-words">{nome}</span>}
    {pode && <button type="button" className="p-1.5 text-suave hover:text-tinta" aria-label={`Editar ${nome}`} onClick={() => { setN(nome); setEd(true); }}><Pencil size={14} /></button>}
  </>;
  return (
    <form className="flex flex-1 min-w-0 gap-1" onSubmit={async (e) => { e.preventDefault(); if (!n.trim()) return; await salvar(n.trim()); setEd(false); }}>
      <input className="campo min-w-0 flex-1 py-1.5 text-sm" value={n} onChange={(e) => setN(e.target.value)} maxLength={max} required autoFocus aria-label="Nome" />
      <button className="p-1.5 text-emerald-400" aria-label="Salvar"><Check size={16} /></button>
      <button type="button" className="p-1.5 text-suave" aria-label="Cancelar" onClick={() => setEd(false)}><X size={16} /></button>
    </form>
  );
}
