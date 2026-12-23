-- 0032 Sem redefinição de senha pelo par. Se alguém esquecer, a senha é trocada pelo painel do Supabase.
drop function if exists public.redefinir_senha_do_par(uuid, text);
