// Testa as migrations num Postgres local (PGlite) que imita o Supabase:
// roles anon/authenticated, schema auth com auth.uid(), extensions.pgcrypto e os
// SEM acesso automático às tabelas (como os projetos novos do Supabase): cada permissão precisa estar nas migrations.
// Uso: node scripts/testar-banco.mjs   (não toca em nenhum banco real)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions; create extension pgcrypto schema extensions;
  grant usage on schema extensions to anon, authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, instance_id uuid, aud text, role text, email text,
    raw_user_meta_data jsonb default '{}', encrypted_password text, updated_at timestamptz, created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);

let falhou = false;
for (const f of readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort()) {
  try {
    await db.exec('begin;' + readFileSync(join('supabase/migrations', f), 'utf8') + ';commit;');
    console.log(`migration ${f}: ok`);
  } catch (e) {
    console.log(`migration ${f}: ERRO ${e.message}`); process.exit(1);
  }
}
for (const f of readdirSync('supabase/tests').filter((x) => x.endsWith('.sql')).sort()) {
  try {
    await db.exec('begin;' + readFileSync(join('supabase/tests', f), 'utf8'));
    console.log(`teste ${f}: passou`);
  } catch (e) {
    falhou = true; console.log(`teste ${f}: ${e.message}`);
  } finally {
    await db.exec('rollback; reset role;').catch(() => {});
  }
}
process.exit(falhou ? 1 : 0);
