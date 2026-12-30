import { useEffect } from 'react';

// Avisos simples entre telas (sem biblioteca): "dados mudaram" e "abrir o assistente".
export const avisarMudanca = () => window.dispatchEvent(new Event('vida:dados'));
export const abrirAssistente = () => window.dispatchEvent(new Event('vida:assistente'));

export function useAoMudar(fn: () => void) {
  useEffect(() => {
    const f = () => fn();
    window.addEventListener('vida:dados', f);
    return () => window.removeEventListener('vida:dados', f);
  }, [fn]);
}

// app voltou do fundo depois de um tempo (celular): as telas recarregam
export function useAoVoltar(minimoMs = 30000) {
  useEffect(() => {
    let saiu = 0;
    const f = () => { if (document.hidden) saiu = Date.now(); else if (saiu && Date.now() - saiu >= minimoMs) { saiu = 0; avisarMudanca(); } };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [minimoMs]);
}

export const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "2027-02-01" -> "fevereiro/2027" */
export const mesAno = (iso: string) => `${NOMES_MES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`;
