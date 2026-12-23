import { Lock, Users } from 'lucide-react';

/** Etiqueta que deixa claro de quem é: "Do casal" ou "Só meu" / "Só da Ana". */
export function Dono({ casal, userId, uid, nomeDe }: { casal?: boolean; userId: string | null; uid: string; nomeDe: (id: string) => string }) {
  if (casal || userId === null) return <span className="chip bg-apoio/12 text-apoio"><Users size={11} /> Do casal</span>;
  return <span className="chip bg-white/6 text-suave"><Lock size={10} /> {userId === uid ? 'Só meu' : `Só de ${nomeDe(userId)}`}</span>;
}

/** Escolha "Só meu" x "Do casal" para cadastros. */
export function ParaQuem({ casal, mudar, dicaMeu, dicaCasal }: { casal: boolean; mudar: (v: boolean) => void; dicaMeu?: string; dicaCasal?: string }) {
  return (
    <div>
      <span className="rotulo">De quem é?</span>
      <div className="grid grid-cols-2 gap-2">
        {([[false, 'Só meu', Lock, dicaMeu ?? 'Só eu lanço. Meu par só vê.'], [true, 'Do casal', Users, dicaCasal ?? 'Nós dois lançamos e vemos.']] as const).map(([v, r, Icone, d]) => (
          <button type="button" key={r} onClick={() => mudar(v)}
            className={`rounded-2xl border p-3 text-left transition ${casal === v ? 'border-destaque bg-destaque-suave' : 'border-white/10 bg-black/20 hover:border-white/25'}`}>
            <span className="flex items-center gap-1.5 font-semibold text-sm"><Icone size={14} /> {r}</span>
            <span className="block text-xs text-suave mt-0.5">{d}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Abas em pílula. */
export function Abas<T extends string>({ itens, atual, mudar }: { itens: readonly (readonly [T, string])[]; atual: T; mudar: (k: T) => void }) {
  return (
    <nav className="flex gap-1 overflow-x-auto rounded-full bg-black/40 border border-white/10 p-1 w-fit max-w-full">
      {itens.map(([k, r]) => (
        <button type="button" key={k} onClick={() => mudar(k)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition ${atual === k ? 'bg-destaque text-sobre shadow-[0_4px_14px_-6px_rgb(61_123_255/0.9)]' : 'text-suave hover:text-tinta'}`}>{r}</button>
      ))}
    </nav>
  );
}

/** Círculo de marcar (pago / feito / estudado). */
export function Marcar({ feito, onClick, rotulo, disabled, escolha = false }: { feito: boolean; onClick: () => void; rotulo: string; disabled?: boolean; /** escolher (azul), em vez de concluir (verde) */ escolha?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={feito} aria-label={rotulo} title={rotulo} onClick={onClick} disabled={disabled}
      className={`grid place-items-center size-7 shrink-0 rounded-full border-2 transition active:scale-90 disabled:opacity-40 ${feito ? (escolha ? 'border-destaque bg-destaque text-sobre' : 'border-emerald-400 bg-emerald-400 text-fundo') : 'border-white/25 hover:border-destaque'}`}>
      {feito && <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>}
    </button>
  );
}

export const dataCurta = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');
