export type Dieta = 'seguiu' | 'parcial' | 'livre' | 'nao';
export interface Perfil {
  id: string; nome: string; meta_agua_ml: number;
  altura_cm?: number | null; peso_inicial?: number | string | null; peso_meta?: number | string | null;
  frequencia_peso_dias?: number; configurado?: boolean; nascimento?: string | null;
  meta_treinos_semana?: number; meta_estudo_semana_min?: number;
}
export interface Checkin {
  id: string; user_id: string; dia: string;
  treino: boolean | null; cardio: boolean | null; dieta: Dieta | null;
  treino_tipo?: string | null;
  treino_kcal?: number | null;
  treino_min?: number | null;
  /** academia fechada: não treinou, mas não foi descanso */
  feriado?: boolean;
  dieta_kcal?: number | null;
  ficha?: string | null; cardio_tipo?: string | null;
  cardios?: Cardio[];
  sono_horas: number | null; estudo_min: number | null; peso_kg: number | null; observacao: string | null;
}
export interface Agua { id: string; user_id: string; dia: string; ml: number; criado_em: string }

export interface Cardio { tipo: string; minutos: number | null; kcal?: number | null }
