// Aplica supabase/migrations/*.sql pendentes (cada uma numa transação) e roda
// supabase/tests/*.sql numa transação desfeita no fim. Uso: node scripts/migrar.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ path: '.env.local', quiet: true });
const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error('Preencha SUPABASE_DB_URL no .env.local');
// trava: nunca mexer no banco do deus-provera
if (url.includes('ieevqaovnavszxxmlavy')) throw new Error('Esse é o banco do deus-provera. Abortado.');

const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await db.connect();
await db.query(`create schema if not exists privado;
  create table if not exists privado.migracoes (nome text primary key, em timestamptz not null default now());`);
const feitas = new Set((await db.query('select nome from privado.migracoes')).rows.map((r) => r.nome));

const dir = 'supabase/migrations';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  if (feitas.has(f)) continue;
  process.stdout.write(`aplicando ${f}... `);
  try {
    await db.query('begin');
    await db.query(readFileSync(join(dir, f), 'utf8'));
    await db.query('insert into privado.migracoes (nome) values ($1)', [f]);
    await db.query('commit');
    console.log('ok');
  } catch (e) {
    await db.query('rollback');
    console.log('ERRO (nada foi gravado)');
    throw e;
  }
}

const tdir = 'supabase/tests';
let falhou = false;
for (const f of readdirSync(tdir).filter((x) => x.endsWith('.sql')).sort()) {
  try {
    await db.query('begin');
    await db.query(readFileSync(join(tdir, f), 'utf8'));
    console.log(`teste ${f}: passou`);
  } catch (e) {
    falhou = true;
    console.log(`teste ${f}: ${e.message}`);
  } finally {
    await db.query('rollback');
  }
}
await db.end();
process.exit(falhou ? 1 : 0);
