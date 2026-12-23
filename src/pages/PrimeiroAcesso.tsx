import { CampoData } from '../components/CampoData';
import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { isoLocal } from '../lib/datas';

const FREQ: [number, string][] = [[1, 'Todo dia'], [7, 'Toda semana'], [14, 'A cada 2 semanas'], [15, 'A cada 15 dias'], [30, 'Todo mês']];
const num = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : null);

/** Perguntas de começo: altura, peso inicial, meta e de quanto em quanto tempo pesar. */
export function PrimeiroAcesso() {
  const { eu, recarregar } = useSessao();
  const [altura, setAltura] = useState('');
  const [peso, setPeso] = useState('');
  const [meta, setMeta] = useState('');
  const [freq, setFreq] = useState(7);
  const [agua, setAgua] = useState('2000');
  const [nasc, setNasc] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: FormEvent, pular = false) {
    e.preventDefault(); setErro('');
    const a = num(altura), p = num(peso), m = num(meta), g = Number(agua);
    if (!pular) {
      if (a !== null && !(a >= 80 && a <= 250)) return setErro('Altura em centímetros, ex.: 172.');
      if (p !== null && !(p >= 20 && p <= 400)) return setErro('Peso em kg, ex.: 82,5.');
      if (m !== null && !(m >= 20 && m <= 400)) return setErro('Meta em kg, ex.: 76.');
    }
    setEnviando(true);
    const dados = pular ? { configurado: true } : { altura_cm: a, peso_inicial: p, peso_meta: m, frequencia_peso_dias: freq, meta_agua_ml: g >= 500 && g <= 10000 ? g : 2000, nascimento: nasc || null, configurado: true };
    const { error } = await supabase.from('profiles').update(dados).eq('id', eu!.id);
    if (!error && !pular && p !== null) await supabase.from('body_metrics').upsert({ dia: isoLocal(), peso_kg: p }, { onConflict: 'household_id,user_id,dia' });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    await recarregar();
  }

  return (
    <div className="min-h-dvh grid place-items-center p-4">
      <form onSubmit={(e) => salvar(e)} className="card w-full max-w-md space-y-4 p-7">
        <div>
          <p className="rotulo mb-1">Antes de começar</p>
          <h1 className="text-2xl">Oi, {eu?.nome}! Vamos registrar seu ponto inicial.</h1>
          <p className="text-sm text-suave mt-1">Assim dá para ver sua evolução ao longo do ano. Só vocês dois veem.</p>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          <label className="block"><span className="rotulo">Altura (cm)</span><input className="campo" inputMode="numeric" placeholder="172" value={altura} onChange={(e) => setAltura(e.target.value)} /></label>
          <label className="block"><span className="rotulo">Peso hoje (kg)</span><input className="campo" inputMode="decimal" placeholder="82,5" value={peso} onChange={(e) => setPeso(e.target.value)} /></label>
          <label className="block"><span className="rotulo">Meta de peso (kg)</span><input className="campo" inputMode="decimal" placeholder="76" value={meta} onChange={(e) => setMeta(e.target.value)} /></label>
          <label className="block col-span-full"><span className="rotulo">Data de nascimento (para lembrar seu aniversário)</span><CampoData valor={nasc} mudar={(v) => setNasc(v)} min="1900-01-01" /></label>
          <label className="block"><span className="rotulo">Água por dia (ml)</span><input className="campo" type="number" min={500} max={10000} step={100} value={agua} onChange={(e) => setAgua(e.target.value)} /></label>
        </div>
        <label className="block"><span className="rotulo">De quanto em quanto tempo quer atualizar o peso?</span>
          <div className="grid grid-cols-3 gap-2">
            {FREQ.map(([k, r]) => (
              <button type="button" key={k} onClick={() => setFreq(k)} className={`rounded-xl border px-2 py-2 text-xs ${freq === k ? 'border-destaque bg-destaque-suave text-tinta' : 'border-white/10 text-suave'}`}>{r}</button>
            ))}
          </div>
        </label>
        {erro && <p className="text-sm text-red-400">{erro}</p>}
        <button className="btn-primario w-full py-3" disabled={enviando}>{enviando ? 'Salvando…' : 'Começar'}</button>
        <button type="button" className="w-full text-sm text-suave" onClick={(e) => salvar(e as unknown as FormEvent, true)}>Responder depois (em Perfil)</button>
      </form>
    </div>
  );
}
