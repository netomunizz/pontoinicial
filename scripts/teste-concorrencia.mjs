// Teste de pagamentos SIMULTÂNEOS no Supabase real, com duas contas temporárias num casal de teste.
// Uso: node scripts/teste-concorrencia.mjs   (depois apague as contas zz.conc.*)
// Só usa a URL e a chave PÚBLICA (.env.local); nada de chave secreta.
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { config } from 'dotenv';

config({ path: '.env.local', quiet: true });
const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_KEY;
if (!url || !key) throw new Error('faltam VITE_SUPABASE_URL/KEY no .env.local');
if (url.includes('ieevqaovnavszxxmlavy')) throw new Error('esse é o projeto do deus-provera: recusado');

const senha = randomBytes(18).toString('base64url');
const cliente = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const A = cliente(), B = cliente();
const ok = (r, o) => { if (r.error) throw new Error(`${o}: ${r.error.message}`); return r.data; };
let falhas = 0;
const conferir = (cond, msg) => { console.log(`${cond ? 'OK   ' : 'FALHA'} ${msg}`); if (!cond) falhas++; };

const sufixo = Date.now().toString(36);
ok(await A.auth.signUp({ email: `zz.conc.a${sufixo}@pontoinicial.app`, password: senha, options: { data: { nome: 'Teste A' } } }), 'cadastro A');
ok(await B.auth.signUp({ email: `zz.conc.b${sufixo}@pontoinicial.app`, password: senha, options: { data: { nome: 'Teste B' } } }), 'cadastro B');
ok(await A.rpc('criar_household', { p_nome: 'zz-concorrencia' }), 'criar casal');
const cod = ok(await A.from('households').select('codigo_convite').single(), 'código').codigo_convite;
ok(await B.rpc('entrar_household', { p_codigo: cod }), 'B entra');

const contaA = ok(await A.from('accounts').insert({ nome: 'Conta A', tipo: 'corrente', saldo_inicial: '1000.00' }).select('id').single(), 'conta A').id;
const contaB = ok(await B.from('accounts').insert({ nome: 'Conta B', tipo: 'corrente', saldo_inicial: '1000.00' }).select('id').single(), 'conta B').id;
const conj = ok(await A.from('accounts').insert({ nome: 'Conjunta', tipo: 'corrente', saldo_inicial: '1000.00', compartilhada: true }).select('id').single(), 'conjunta').id;
const hoje = new Date().toISOString().slice(0, 10);
const criarContas = async (n, nome) => Promise.all(Array.from({ length: n }, (_, i) =>
  A.rpc('criar_conta_pagar', { p_descricao: `${nome} ${i + 1}`, p_valor: '10.00', p_vencimento: hoje, p_categoria: null, p_casal: true }).then((r) => ok(r, 'criar conta a pagar'))));
const saldo = async (id) => Number(ok(await A.from('saldos').select('saldo').eq('conta_id', id).single(), 'saldo').saldo);

// 1) contas DIFERENTES ao mesmo tempo, cada um da sua conta
const c1 = await criarContas(10, 'Diferente');
const r1 = await Promise.all(c1.map((id, i) => (i < 5 ? A : B).rpc('pagar_conta', { p_bill: id, p_conta: i < 5 ? contaA : contaB })));
conferir(r1.every((r) => !r.error), `10 contas diferentes pagas ao mesmo tempo (${r1.filter((r) => r.error).length} erros)`);
conferir(await saldo(contaA) === 950 && await saldo(contaB) === 950, 'cada conta descontou exatamente R$ 50');

// 2) a MESMA conta, os dois ao mesmo tempo: só um pagamento pode valer
const c2 = await criarContas(8, 'Mesma');
const r2 = await Promise.all(c2.flatMap((id) => [A.rpc('pagar_conta', { p_bill: id, p_conta: contaA }), B.rpc('pagar_conta', { p_bill: id, p_conta: contaB })]));
const vencedores = r2.filter((r) => !r.error).length;
conferir(vencedores === 8, `mesma conta paga pelos dois ao mesmo tempo: ${vencedores} pagamentos valeram (esperado 8, um por conta)`);
conferir(r2.filter((r) => r.error).every((r) => /já está paga/.test(r.error.message)), 'o segundo recebe "conta já está paga"');
conferir((await saldo(contaA)) + (await saldo(contaB)) === 1900 - 80, 'nenhum dinheiro descontado em dobro');

// 3) os dois pagando da CONTA CONJUNTA ao mesmo tempo
const c3 = await criarContas(10, 'Conjunta');
const r3 = await Promise.all(c3.map((id, i) => (i % 2 ? A : B).rpc('pagar_conta', { p_bill: id, p_conta: conj })));
conferir(r3.every((r) => !r.error), 'os dois pagando da conta do casal ao mesmo tempo');
conferir(await saldo(conj) === 900, 'conta do casal descontou exatamente R$ 100');

// 4) marcar como paga (sem conta) e desmarcar ao mesmo tempo, contas diferentes
const c4 = await criarContas(6, 'Marcar');
const r4 = await Promise.all(c4.map((id, i) => (i % 2 ? A : B).rpc('pagar_conta', { p_bill: id })));
conferir(r4.every((r) => !r.error), '6 contas marcadas como pagas ao mesmo tempo');
const pagas = ok(await A.from('bills').select('id, status, transacao_id').in('id', [...c1, ...c2, ...c3, ...c4]), 'conferir contas');
conferir(pagas.every((b) => b.status === 'paga'), `todas as ${pagas.length} contas terminaram pagas`);
const tx = ok(await A.from('transactions').select('id').eq('tipo', 'saida'), 'transações');
conferir(tx.length === 28, `exatamente 28 saídas registradas (achou ${tx.length})`);

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO CERTO: pagamentos simultâneos funcionam');
process.exit(falhas ? 1 : 0);
