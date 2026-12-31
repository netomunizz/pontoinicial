// Datas das metas: o histórico (audit_logs) vira uma linha do tempo por meta.
import { contarMeses, marcado } from './metas';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

type Linha = Record<string, unknown> | null;
export interface Registro { registro_id: string; acao: 'INSERT' | 'UPDATE' | 'DELETE'; antes: Linha; depois: Linha; em: string }
export interface Fato { em: string; texto: string; tipo: 'criada' | 'marcou' | 'desmarcou' | 'avancou' | 'voltou' | 'concluida' | 'outro' | 'apagada' }
export interface MetaDatas { id: string; titulo: string; ano: number; tipo: 'avulsa' | 'mensal'; alvo: number; feito: number; unidade: string; apagada: boolean; fatos: Fato[] }

const num = (v: unknown) => Number(v ?? 0);
const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** O que mudou de uma versão da meta para a outra. */
export function fatosDaMudanca(r: Registro): Fato[] {
  const a = r.antes ?? {}, d = r.depois ?? {}, em = r.em;
  if (r.acao === 'INSERT') return [{ em, tipo: 'criada', texto: 'Meta criada' }];
  if (r.acao === 'DELETE') return [{ em, tipo: 'apagada', texto: 'Meta apagada' }];
  const f: Fato[] = [];
  const mensal = (d.tipo ?? a.tipo) === 'mensal';
  if (num(a.meses) !== num(d.meses)) {
    for (let i = 0; i < 12; i++) {
      const antes = marcado(num(a.meses), i), agora = marcado(num(d.meses), i);
      if (!antes && agora) f.push({ em, tipo: 'marcou', texto: `Marcou ${MESES[i]}` });
      if (antes && !agora) f.push({ em, tipo: 'desmarcou', texto: `Desmarcou ${MESES[i]}` });
    }
  }
  if (!mensal && num(a.atual) !== num(d.atual)) {
    const u = d.unidade ? ` ${d.unidade}` : '';
    f.push(num(d.atual) > num(a.atual)
      ? { em, tipo: 'avancou', texto: `Avançou de ${fmt(num(a.atual))} para ${fmt(num(d.atual))}${u}` }
      : { em, tipo: 'voltou', texto: `Voltou de ${fmt(num(a.atual))} para ${fmt(num(d.atual))}${u}` });
  }
  if (!a.concluida_em && d.concluida_em) f.push({ em, tipo: 'concluida', texto: 'Meta batida' });
  if (a.concluida_em && !d.concluida_em) f.push({ em, tipo: 'outro', texto: 'Deixou de estar batida' });
  if (!a.encerrada_em && d.encerrada_em) f.push({ em, tipo: 'outro', texto: 'Ano encerrado' });
  if (a.encerrada_em && !d.encerrada_em) f.push({ em, tipo: 'outro', texto: 'Ano reaberto' });
  if (a.titulo !== d.titulo && a.titulo && d.titulo) f.push({ em, tipo: 'outro', texto: `Nome trocado para "${d.titulo}"` });
  if (num(a.alvo) !== num(d.alvo)) f.push({ em, tipo: 'outro', texto: `Alvo mudou de ${fmt(num(a.alvo))} para ${fmt(num(d.alvo))}` });
  if ((a.prazo ?? null) !== (d.prazo ?? null)) {
    const p = d.prazo ? String(d.prazo) : '';
    f.push({ em, tipo: 'outro', texto: p ? `Prazo para ${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)}` : 'Prazo tirado' });
  }
  return f;
}

/** Junta o histórico por meta (mais recente por último dentro de cada uma). */
export function datasDasMetas(regs: Registro[], anoDe: (em: string) => number): MetaDatas[] {
  const por = new Map<string, Registro[]>();
  for (const r of [...regs].sort((x, y) => x.em.localeCompare(y.em))) {
    const l = por.get(r.registro_id) ?? [];
    l.push(r); por.set(r.registro_id, l);
  }
  const out: MetaDatas[] = [];
  for (const [id, rs] of por) {
    const ultima = rs[rs.length - 1];
    const m = (ultima.depois ?? ultima.antes ?? {}) as Record<string, unknown>;
    const tipo = m.tipo === 'mensal' ? 'mensal' : 'avulsa';
    out.push({
      id, titulo: String(m.titulo ?? 'Meta'), tipo,
      ano: m.ano ? num(m.ano) : anoDe(String(m.criado_em ?? rs[0].em)),
      alvo: num(m.alvo), feito: tipo === 'mensal' ? contarMeses(num(m.meses)) : num(m.atual),
      unidade: String(m.unidade ?? ''), apagada: ultima.acao === 'DELETE',
      fatos: rs.flatMap(fatosDaMudanca),
    });
  }
  return out.sort((x, y) => Number(x.apagada) - Number(y.apagada) || x.titulo.localeCompare(y.titulo, 'pt-BR'));
}
