import { useState, type FormEvent } from 'react';
import { CalendarClock } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { avisarMudanca } from '../lib/eventos';
import { isoLocal, somarDias, ultimoDiaMes } from '../lib/datas';
import { brl, centavos, lerValorDigitado, paraDecimal } from '../lib/dinheiro';
import { mesCurto, valoresVencidos, type Categoria, type ValorVencido } from '../lib/categorias';

/** Até que mês o valor vale ("" = sempre). Guarda o último dia do mês. */
export function ValeAte({ valor, mudar }: { valor: string; mudar: (v: string) => void }) {
  const [a, m] = isoLocal().split('-').map(Number);
  const meses = Array.from({ length: 25 }, (_, i) => ultimoDiaMes(`${a + Math.floor((m - 1 + i) / 12)}-${String(((m - 1 + i) % 12) + 1).padStart(2, '0')}`));
  if (valor && !meses.includes(valor)) meses.unshift(valor);
  return (
    <label className="block"><span className="rotulo">Esse valor vale até</span>
      <select className="campo" value={valor} onChange={(e) => mudar(e.target.value)}>
        <option value="">Sempre</option>
        {meses.map((x) => <option key={x} value={x}>{mesCurto(x)}</option>)}
      </select>
      {valor && <span className="block text-xs text-suave mt-1">Depois de {mesCurto(valor)}, o app pergunta o novo valor.</span>}</label>
  );
}

const CHAVE = 'vida-valor-depois';
function adiados(): Record<string, string> { try { return JSON.parse(localStorage.getItem(CHAVE) ?? '{}'); } catch { return {}; } }

/** No Início: o prazo do valor acabou (seguro até junho), então pergunta o novo. */
export function NovoValor({ cats }: { cats: Categoria[] }) {
  const hoje = isoLocal();
  const [depois, setDepois] = useState(adiados);
  const itens = valoresVencidos(cats, hoje).filter((x) => !(depois[x.id] > hoje));
  if (!itens.length) return null;
  const adiar = (id: string) => {
    const n = { ...depois, [id]: somarDias(hoje, 3) }; setDepois(n);
    try { localStorage.setItem(CHAVE, JSON.stringify(n)); } catch { /* sem armazenamento: vale só agora */ }
  };
  return <>{itens.map((x) => <Pergunta key={x.id} x={x} adiar={() => adiar(x.id)} />)}</>;
}

function Pergunta({ x, adiar }: { x: ValorVencido; adiar: () => void }) {
  const [valor, setValor] = useState(''); const [ate, setAte] = useState('');
  const [erro, setErro] = useState(''); const [salvando, setSalvando] = useState(false);
  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const v = lerValorDigitado(valor);
    if (!v || v <= 0) return setErro('Valor inválido. Ex.: 180,00');
    setSalvando(true);
    const { data, error } = await supabase.from(x.tabela).update({ valor_fixo: paraDecimal(v), valor_ate: ate || null }).eq('id', x.id).select('id');
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    if (!data?.length) return setErro('Nada foi alterado. Atualize a tela e tente de novo.');
    avisarMudanca();
  }
  return (
    <form onSubmit={salvar} className="card space-y-3">
      <div className="flex items-start gap-3">
        <CalendarClock size={20} className="mt-0.5 shrink-0 text-destaque-forte" aria-hidden="true" />
        <div className="min-w-0"><h2 className="font-bold text-lg leading-snug break-words">Qual o novo valor de {x.nome}?</h2>
          <p className="text-sm text-suave">Era {brl(centavos(x.valor))} até {mesCurto(x.ate)}.</p></div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <label className="block"><span className="rotulo">Novo valor</span><input className="campo tabular-nums" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} required /></label>
        <ValeAte valor={ate} mudar={setAte} />
      </div>
      {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <div className="flex flex-wrap gap-2"><button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar valor'}</button>
        <button type="button" className="btn-claro" onClick={adiar}>Ainda não sei</button></div>
    </form>
  );
}
