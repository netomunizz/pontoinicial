export function Numero({ titulo, valor, tom }: { titulo: string; valor: string; tom?: 'bom' | 'ruim' }) {
  return (
    <div className="rounded-2xl bg-black/25 border border-white/8 p-2 sm:p-3 min-w-0">
      <p className="text-xs text-suave">{titulo}</p>
      <p className={`text-[13px] sm:text-xl font-bold tabular-nums break-words ${tom === 'ruim' ? 'text-red-400' : ''}`}>{valor}</p>
    </div>
  );
}
