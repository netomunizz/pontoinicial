// "almocei 35, uber 20 e mercado 150 no nubank" -> três frases, uma por gasto.
import { normalizar } from './assistente';

const QUANDO = /\b(hoje|anteontem|ontem)\b/i;
const limpo = (s: string) => normalizar(s).replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ').replace(/\bdia \d{1,2}\b/g, ' ').replace(/\b\d{1,2}\s*(x|vezes|parcelas)\b/g, ' ');
const temValor = (s: string) => /\d/.test(limpo(s));
const temNome = (s: string) => limpo(s).replace(/\b(reais|real|conto|contos|no|na|de|do|da|em|com|foi|mais|hoje|ontem|anteontem)\b|r\$/g, ' ').match(/[a-z]{3,}/) !== null;

/** Só separa quando TODO pedaço tem um valor e um nome; na dúvida devolve a frase inteira. */
export function separarLancamentos(texto: string, contas: string[] = []): string[] {
  const inteira = [texto.trim()];
  const pedacos = texto.split(/\s*[;\n]\s*|\s*,(?!\d)\s*|\s+e\s+/i).map((x) => x.trim().replace(/^e\s+/i, '').replace(/[.]$/, '')).filter(Boolean);
  if (pedacos.length < 2 || pedacos.length > 8 || !pedacos.every((p) => temValor(p) && temNome(p))) return inteira;

  // o jeito de pagar dito no fim vale para todos ("... no nubank", "... no débito")
  const nomes = ['credito', 'debito', 'pix', 'cartao', 'dinheiro', ...contas.map((c) => normalizar(c).trim()).filter(Boolean)].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const forma = new RegExp(`\\s((?:no|na|pelo|pela|com o|com a|em|via)\\s+(?:cartao\\s+)?(?:${nomes.join('|')})\\b.*)$`);
  const pagou = (p: string) => forma.exec(normalizar(p));
  const ultimo = pedacos[pedacos.length - 1], m = pagou(ultimo);
  const cauda = m && normalizar(ultimo).length === ultimo.length ? ultimo.slice(m.index).trim() : m ? m[1] : null;
  const dias = pedacos.filter((p) => QUANDO.test(p));
  const quando = dias.length === 1 ? QUANDO.exec(dias[0])![1] : null;
  return pedacos.map((p) => {
    let s = p;
    if (cauda && !pagou(p)) s += ` ${cauda}`;
    if (quando && !QUANDO.test(s)) s += ` ${quando}`;
    return s;
  });
}
