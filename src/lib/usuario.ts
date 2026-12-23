// Login por NOME DE USUÁRIO. O Supabase exige um e-mail, então o app monta um
// endereço interno "usuario@DOMINIO". Nenhum e-mail é enviado (confirmação desligada no Supabase).
// NÃO mude o domínio depois de criar usuários.
export const DOMINIO_INTERNO = 'pontoinicial.app';

/** Normaliza: minúsculas, sem acento e sem espaço. Retorna null se inválido. */
export function normalizarUsuario(txt: string): string | null {
  const u = txt.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(u) ? u : null;
}

export function emailInterno(usuario: string): string {
  return `${usuario}@${DOMINIO_INTERNO}`;
}

export function usuarioDoEmail(email: string | undefined | null): string {
  return (email ?? '').split('@')[0];
}
