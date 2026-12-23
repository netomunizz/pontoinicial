import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { supabase } from '../lib/supabase';
import { buscarContas } from '../lib/buscarContas';
import { comContas } from '../lib/custo';
import type { Lancamento } from '../lib/financas';
import { diasEntre, inicioSemana, isoLocal, somarDias, ultimoDiaMes } from '../lib/datas';
import { brl, centavos } from '../lib/dinheiro';
import { NOMES_MES } from '../lib/eventos';
import { useAoMudar } from '../lib/eventos';

// Paleta categórica validada para o fundo escuro do app (ordem fixa, nunca ciclada)
const COR = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'];
const OUTROS = '#5b6785';
const EIXO = { stroke: 'color-mix(in srgb, var(--color-white) calc(0.12 * 100%), transparent)', tick: { fill: 'var(--color-suave)', fontSize: 11 }, tickLine: false };
const GRADE = <CartesianGrid vertical={false} stroke="color-mix(in srgb, var(--color-white) calc(0.06 * 100%), transparent)" />;
const DICA = {
  contentStyle: { background: 'var(--color-cartao)', border: '1px solid color-mix(in srgb, var(--color-white) calc(0.12 * 100%), transparent)', borderRadius: 12, fontSize: 12, color: 'var(--color-tinta)' },
  labelStyle: { color: 'var(--color-suave)' }, itemStyle: { color: 'var(--color-tinta)' }, cursor: { fill: 'color-mix(in srgb, var(--color-white) calc(0.04 * 100%), transparent)' },
};
const compacto = (c: number) => (Math.abs(c) >= 100000 ? `${(c / 100000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : (c / 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 }));
const mesCurto = (ym: string) => NOMES_MES[Number(ym.slice(5, 7)) - 1].slice(0, 3);
const diaCurto = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

interface Pessoa { id: string; nome: string; meta_agua_ml: number; peso_meta?: number | string | null }

export function Graficos({ pessoas }: { pessoas: Pessoa[] }) {
  const hoje = isoLocal();
  const mesAtual = hoje.slice(0, 7);
  const meses = useMemo(() => {
    const out: string[] = []; const [a, m] = mesAtual.split('-').map(Number);
    for (let i = 5; i >= 0; i--) { const t = a * 12 + (m - 1) - i; out.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`); }
    return out;
  }, [mesAtual]);
  const [d, setD] = useState<{
    tx: { user_id: string; tipo: string; valor: number | string; dia: string; categoria_id: string | null; estornado_em: string | null }[];
    parc: { valor: string; competencia: string; card_purchases: { user_id: string; categoria_id: string | null; estornado_em: string | null } | null }[];
    cats: { id: string; nome: string; pai_id: string | null }[];
    pesos: { user_id: string; dia: string; peso_kg: string }[];
    agua: { user_id: string; dia: string; ml: number }[];
    estudo: { user_id: string; dia: string; minutos: number | null }[];
    treinos: { user_id: string; dia: string; concluido: boolean }[];
  } | null>(null);

  const carregar = useCallback(async () => {
    const ini = `${meses[0]}-01`;
    const [tx, parc, cats, pesos, agua, estudo, treinos, pp, ct] = await Promise.all([
      supabase.from('transactions').select('id,user_id,conta_id,tipo,valor,dia,categoria_id,estornado_em').gte('dia', ini),
      supabase.from('installments').select('valor,competencia,card_purchases(user_id,categoria_id,estornado_em)').gte('competencia', ini).lte('competencia', `${mesAtual}-01`),
      supabase.from('categories').select('id,nome,pai_id'),
      supabase.from('body_metrics').select('user_id,dia,peso_kg').gte('dia', somarDias(hoje, -180)).order('dia'),
      supabase.from('water_logs').select('user_id,dia,ml').gte('dia', somarDias(hoje, -13)),
      supabase.from('study_sessions').select('user_id,dia,minutos').gte('dia', somarDias(hoje, -13)),
      supabase.from('workout_sessions').select('user_id,dia,concluido').gte('dia', somarDias(inicioSemana(hoje), -49)),
      supabase.from('pessoas').select('conta_id'),
      buscarContas(ini, ultimoDiaMes(mesAtual)),
    ]);
    const idsP = new Set((pp.data ?? []).map((x) => x.conta_id));
    // Pix para pessoa vira uma saída "Pix para pessoas" no gráfico
    const txs = comContas((tx.data ?? []) as Lancamento[], ct.contas, ct.ligadas).map((t) => (t.tipo === 'transferencia' && idsP.has(t.conta_id) && Number(t.valor) > 0 ? { ...t, tipo: 'saida', valor: -Number(t.valor), categoria_id: 'pix' } : t));
    setD({ tx: txs, parc: (parc.data ?? []) as unknown as NonNullable<typeof d>['parc'], cats: cats.data ?? [], pesos: pesos.data ?? [], agua: agua.data ?? [], estudo: estudo.data ?? [], treinos: treinos.data ?? [] });
  }, [meses, mesAtual, hoje]);
  useEffect(() => { void carregar(); }, [carregar]);
  useAoMudar(carregar);

  const ids = useMemo(() => new Set(pessoas.map((p) => p.id)), [pessoas]);

  const g = useMemo(() => {
    if (!d) return null;
    // dinheiro por mês
    const porMes = meses.map((ym) => ({ ym, mes: mesCurto(ym), Entrou: 0, Saiu: 0 }));
    const catMes = new Map<string, number>();
    // dinheiro é do casal: soma tudo; categorias somadas pelo grupo (Moradia, Transporte…)
    const nomeCat = (id: string | null) => {
      if (id === 'pix') return 'Pix para pessoas';
      const c = d.cats.find((x) => x.id === id);
      return (c?.pai_id ? d.cats.find((x) => x.id === c.pai_id)?.nome : c?.nome) ?? 'Sem categoria';
    };
    for (const t of d.tx) {
      if (t.estornado_em || !['entrada', 'saida'].includes(t.tipo)) continue;
      const row = porMes.find((r) => r.ym === t.dia.slice(0, 7)); if (!row) continue;
      const v = centavos(t.valor);
      if (v > 0) row.Entrou += v; else row.Saiu += -v;
      if (v < 0 && row.ym === mesAtual) catMes.set(nomeCat(t.categoria_id), (catMes.get(nomeCat(t.categoria_id)) ?? 0) - v);
    }
    for (const p of d.parc) {
      const c = p.card_purchases; if (!c || c.estornado_em) continue;
      const row = porMes.find((r) => r.ym === p.competencia.slice(0, 7)); if (!row) continue;
      row.Saiu += centavos(p.valor);
      if (row.ym === mesAtual) catMes.set(nomeCat(c.categoria_id), (catMes.get(nomeCat(c.categoria_id)) ?? 0) + centavos(p.valor));
    }
    const ordenadas = [...catMes.entries()].sort((a, b) => b[1] - a[1]);
    const topo = ordenadas.slice(0, 5).map(([nome, valor], i) => ({ nome, valor, cor: COR[i] }));
    const resto = ordenadas.slice(5).reduce((s, [, v]) => s + v, 0);
    const fatias = resto > 0 ? [...topo, { nome: 'Outros', valor: resto, cor: OUTROS }] : topo;
    const totalCat = fatias.reduce((s, x) => s + x.valor, 0);

    // peso: uma linha por pessoa
    const diasPeso = [...new Set(d.pesos.filter((p) => ids.has(p.user_id)).map((p) => p.dia))].sort();
    const pesoSerie = diasPeso.map((dia) => {
      const r: Record<string, string | number | null> = { dia: diaCurto(dia) };
      for (const p of pessoas) { const x = d.pesos.find((y) => y.user_id === p.id && y.dia === dia); r[p.nome] = x ? Number(x.peso_kg) : null; }
      return r;
    });

    // água e estudo: últimos 14 dias
    const dias14 = diasEntre(somarDias(hoje, -13), hoje);
    const aguaSerie = dias14.map((dia) => ({ dia: diaCurto(dia), Litros: d.agua.filter((a) => a.dia === dia && ids.has(a.user_id)).reduce((s, a) => s + a.ml, 0) / 1000 }));
    const estudoSerie = dias14.map((dia) => ({ dia: diaCurto(dia), Minutos: d.estudo.filter((a) => a.dia === dia && ids.has(a.user_id)).reduce((s, a) => s + (a.minutos ?? 0), 0) }));
    // treinos: 8 semanas
    const semanas = Array.from({ length: 8 }, (_, i) => somarDias(inicioSemana(hoje), -7 * (7 - i)));
    const treinoSerie = semanas.map((s) => ({ semana: diaCurto(s), Treinos: d.treinos.filter((t) => t.concluido && ids.has(t.user_id) && t.dia >= s && t.dia <= somarDias(s, 6)).length }));

    return { porMes, fatias, totalCat, pesoSerie, aguaSerie, estudoSerie, treinoSerie };
  }, [d, ids, meses, mesAtual, hoje, pessoas]);

  if (!g) return <div className="card text-suave">Carregando gráficos…</div>;
  const metaPeso = pessoas.length === 1 && pessoas[0].peso_meta ? Number(pessoas[0].peso_meta) : null;
  const temDinheiro = g.porMes.some((m) => m.Entrou || m.Saiu);

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Quadro titulo="Entrou e saiu por mês (casal)" sub="Últimos 6 meses · compras no cartão contam no mês da fatura" largo>
        {!temDinheiro ? <Vazio>Sem lançamentos nos últimos meses.</Vazio> : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={g.porMes} barGap={2} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
              {GRADE}
              <XAxis dataKey="mes" {...EIXO} />
              <YAxis {...EIXO} tickFormatter={compacto} width={52} />
              <Tooltip {...DICA} formatter={(v) => brl(Number(v))} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--color-suave)' }} />
              <Bar dataKey="Entrou" fill={COR[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Saiu" fill={COR[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Quadro>

      <Quadro titulo={`Gastos do casal em ${NOMES_MES[Number(mesAtual.slice(5)) - 1]} por grupo`} sub={g.totalCat ? `Total ${brl(g.totalCat)}` : undefined}>
        {g.fatias.length === 0 ? <Vazio>Nenhum gasto neste mês.</Vazio> : (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-[9.5rem_1fr] items-center gap-3">
            <ResponsiveContainer width="100%" height={152}>
              <PieChart>
                <Tooltip {...DICA} formatter={(v) => brl(Number(v))} />
                <Pie data={g.fatias} dataKey="valor" nameKey="nome" innerRadius={44} outerRadius={70} paddingAngle={2} stroke="var(--color-cartao)" strokeWidth={2}>
                  {g.fatias.map((f) => <Cell key={f.nome} fill={f.cor} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <ul className="space-y-1.5 text-sm min-w-0">
              {g.fatias.map((f) => (
                <li key={f.nome} className="flex items-center gap-2 min-w-0">
                  <span className="size-2.5 rounded-full shrink-0" style={{ background: f.cor }} />
                  <span className="truncate flex-1">{f.nome}</span>
                  <span className="tabular-nums text-suave text-xs">{Math.round((f.valor / g.totalCat) * 100)}%</span>
                  <span className="tabular-nums w-20 text-right">{brl(f.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Quadro>

      <Quadro titulo="Peso (kg)" sub={metaPeso ? `Linha tracejada: meta de ${metaPeso.toLocaleString('pt-BR')} kg` : 'Últimos 6 meses'}>
        {g.pesoSerie.length < 2 ? <Vazio>Registre o peso em Saúde para ver a evolução.</Vazio> : (
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={g.pesoSerie} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              {GRADE}
              <XAxis dataKey="dia" {...EIXO} minTickGap={18} />
              <YAxis {...EIXO} domain={['dataMin - 2', 'dataMax + 2']} tickFormatter={(v) => Number(v).toFixed(0)} width={44} />
              <Tooltip {...DICA} formatter={(v) => `${Number(v).toLocaleString('pt-BR')} kg`} cursor={{ stroke: 'color-mix(in srgb, var(--color-white) calc(0.2 * 100%), transparent)' }} />
              {pessoas.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--color-suave)' }} />}
              {metaPeso && <ReferenceLine y={metaPeso} stroke="var(--color-suave)" strokeDasharray="4 4" />}
              {pessoas.map((p, i) => <Line key={p.id} type="monotone" dataKey={p.nome} stroke={COR[i * 2]} strokeWidth={2} dot={{ r: 4, fill: COR[i * 2], strokeWidth: 2, stroke: 'var(--color-cartao)' }} connectNulls />)}
            </LineChart>
          </ResponsiveContainer>
        )}
      </Quadro>

    </div>
  );
}

function Quadro({ titulo, sub, largo, children }: { titulo: string; sub?: string; largo?: boolean; children: ReactNode }) {
  return (
    <section className={`card ${largo ? 'lg:col-span-2' : ''}`}>
      <h2 className="font-bold text-lg">{titulo}</h2>
      {sub && <p className="text-xs text-suave mb-3">{sub}</p>}
      {!sub && <div className="mb-3" />}
      {children}
    </section>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="text-sm text-suave py-10 text-center">{children}</p>;
}
