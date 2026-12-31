import { CalendarCheck, ChartPie, FileText, HandCoins, ListChecks, TrendingUp } from 'lucide-react';
import { IconeTreino } from './Icones';

export type TipoRelatorio = 'exercicios' | 'evolucao' | 'gastos' | 'ganhos' | 'resumo' | 'detalhado' | 'metas';
export const MENU: { id: TipoRelatorio; titulo: string; dica: string; I: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'exercicios', titulo: 'Exercícios', dica: 'Horas de cardio, treinos, calorias e peso entre duas datas', I: IconeTreino },
  { id: 'evolucao', titulo: 'Evolução', dica: 'Semana a semana ou mês a mês, para ver se está melhorando', I: TrendingUp },
  { id: 'gastos', titulo: 'Onde mais gastamos', dica: 'As áreas e as compras que mais pesaram', I: ChartPie },
  { id: 'ganhos', titulo: 'Quanto ganhamos', dica: 'O dinheiro que entrou, por categoria e por pessoa', I: HandCoins },
  { id: 'resumo', titulo: 'Resumo geral', dica: 'Dinheiro, rotina e estudos numa página', I: FileText },
  { id: 'metas', titulo: 'Datas das metas', dica: 'Quando cada meta foi criada, marcada e batida', I: CalendarCheck },
  { id: 'detalhado', titulo: 'Item por item', dica: 'A lista completa de gastos, entradas e pagamentos', I: ListChecks },
];
/** Estes começam nos últimos dias; os de dinheiro, no mês. */
export const SAUDE: readonly TipoRelatorio[] = ['exercicios', 'evolucao'];
