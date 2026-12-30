// Fatura paga depois do vencimento: pergunta quanto foi pago e separa os juros.
import { brl, lerValorDigitado, type Centavos } from './dinheiro';

export type Juros = { ok: true; juros: Centavos } | { ok: false; erro: string };

/** Lê o que foi pago (texto) contra o que faltava da fatura. Vazio = só a fatura. */
export function separarJuros(texto: string, fatura: Centavos): Juros {
  if (!texto.trim()) return { ok: true, juros: 0 };
  const pago = lerValorDigitado(texto);
  if (pago === null || pago <= 0) return { ok: false, erro: 'Não entendi o valor. Digite só o número, por exemplo 215,40.' };
  if (pago < fatura) return { ok: false, erro: `O valor pago é menor que a fatura (${brl(fatura)}). Para pagar só uma parte, use o Cartões.` };
  if (pago > fatura * 3 + 100000) return { ok: false, erro: 'Esse valor parece alto demais. Confira e digite de novo.' };
  return { ok: true, juros: pago - fatura };
}

export const venceu = (vencimento: string, hoje: string) => hoje > vencimento;

/** Pergunta na tela. null = desistiu; 0 = sem juros. */
export function perguntarJuros(fatura: Centavos, vencimento: string, hoje: string): Centavos | null {
  if (!venceu(vencimento, hoje)) return 0;
  const dia = `${vencimento.slice(8, 10)}/${vencimento.slice(5, 7)}`;
  let msg = `Esta fatura venceu em ${dia}. Houve juros?\n\nDigite quanto você pagou no total (a fatura é ${brl(fatura)}).\nSe pagou só a fatura, deixe em branco.`;
  for (;;) {
    const r = window.prompt(msg, '');
    if (r === null) return null;
    const j = separarJuros(r, fatura);
    if (!j.ok) { msg = `${j.erro}\n\nQuanto você pagou no total? (fatura ${brl(fatura)})`; continue; }
    if (!j.juros) return 0;
    return window.confirm(`Juros: ${brl(j.juros)}.\n\nVai sair ${brl(fatura + j.juros)} da conta: ${brl(fatura)} da fatura + ${brl(j.juros)} de juros (fica como gasto "Juros"). Confirmar?`) ? j.juros : null;
  }
}

export const textoJuros = (juros: Centavos) => (juros ? ` + ${brl(juros)} de juros` : '');
