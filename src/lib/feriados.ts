import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/** Os feriados são lembretes do casal, com o nome começando por "Feriado". */
export function feriadoDaAgenda(itens: { titulo: string; dia: string; repete_anual: boolean }[], dia: string): string | null {
  const a = itens.find((x) => /^feriado/i.test(x.titulo) && (x.repete_anual ? x.dia.slice(5) === dia.slice(5) : x.dia === dia));
  return a ? a.titulo.replace(/^feriado\s*[:–-]?\s*/i, '') || 'Feriado' : null;
}

export function useFeriado(dia: string): string | null {
  const [itens, setItens] = useState<{ titulo: string; dia: string; repete_anual: boolean }[]>([]);
  useEffect(() => { void supabase.from('agenda').select('titulo,dia,repete_anual').ilike('titulo', 'feriado%').then(({ data }) => setItens(data ?? [])); }, []);
  return feriadoDaAgenda(itens, dia);
}
