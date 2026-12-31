import { CampoData } from '../components/CampoData';
import { useEffect, useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';
import { usuarioDoEmail } from '../lib/usuario';
import { mudarTema, temaAtual, type Tema } from '../lib/tema';
import { Abas } from '../components/ui';

export function Perfil() {
  const { eu, membros, admins, householdId, recarregar, sessao, casal } = useSessao();
  const [juntos, setJuntos] = useState(casal.juntos ?? '');
  const [casados, setCasados] = useState(casal.casados ?? '');
  const [tema, setTema] = useState<Tema>(temaAtual);
  const [nome, setNome] = useState(eu?.nome ?? '');
  const [meta, setMeta] = useState(String(eu?.meta_agua_ml ?? 2000));
  const [nasc, setNasc] = useState(eu?.nascimento ?? '');
  const [treinos, setTreinos] = useState(String(eu?.meta_treinos_semana ?? 4));
  const [estudoH, setEstudoH] = useState(String((eu?.meta_estudo_semana_min ?? 300) / 60).replace('.', ','));
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null);

  useEffect(() => {
    supabase.from('households').select('codigo_convite').eq('id', householdId!).single()
      .then(({ data }) => setCodigo(data?.codigo_convite ?? null));
  }, [householdId]);

  async function salvarPerfil(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const m = Number(meta);
    if (!Number.isInteger(m) || m < 500 || m > 8000) return setMsg({ tipo: 'erro', texto: 'Meta de água entre 500 e 8000 ml.' });
    const t = Number(treinos), h = Number(estudoH.replace(',', '.'));
    if (!Number.isInteger(t) || t < 0 || t > 14) return setMsg({ tipo: 'erro', texto: 'Treinos por semana: de 0 a 14.' });
    if (!(h >= 0 && h <= 168)) return setMsg({ tipo: 'erro', texto: 'Horas de estudo por semana: de 0 a 168.' });
    const { error } = await supabase.from('profiles').update({ nome: nome.trim(), meta_agua_ml: m, nascimento: nasc || null, meta_treinos_semana: t, meta_estudo_semana_min: Math.round(h * 60) }).eq('id', sessao!.user.id);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await recarregar();
    setMsg({ tipo: 'ok', texto: m !== eu?.meta_agua_ml ? 'Perfil salvo. A nova meta de água vale de hoje em diante; os dias anteriores continuam com a antiga.' : 'Perfil salvo.' });
  }

  async function salvarDatas(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.rpc('salvar_datas_casal', { p_juntos: juntos || null, p_casados: casados || null });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await recarregar();
    setMsg({ tipo: 'ok', texto: 'Datas do casal salvas.' });
  }

  async function trocarSenha(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    if (senha.length < 8) return setMsg({ tipo: 'erro', texto: 'A senha precisa ter pelo menos 8 caracteres.' });
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setSenha(''); setMsg({ tipo: 'ok', texto: 'Senha alterada.' });
  }

  return (
    <div className="space-y-4 max-w-xl">
      <h1 className="text-3xl">Perfil</h1>
      <p className="text-sm text-suave -mt-2">Usuário: <span className="text-tinta font-medium">{usuarioDoEmail(sessao?.user.email)}</span></p>
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-bold text-lg">Aparência</h2><p className="text-sm text-suave">Vale só para este aparelho.</p></div>
        <Abas itens={[['escuro', 'Escuro'], ['claro', 'Claro'], ['auto', 'Automático']] as const} atual={tema} mudar={(t) => { setTema(t); mudarTema(t); }} />
      </section>
      <form onSubmit={salvarPerfil} className="card space-y-3">
        <label className="block"><span className="rotulo">Nome</span>
          <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} required /></label>
        <label className="block"><span className="rotulo">Data de nascimento</span>
          <CampoData valor={nasc} mudar={(v) => setNasc(v)} min="1900-01-01" max={new Date().toISOString().slice(0, 10)} />
          <span className="text-xs text-suave">Vira o seu aniversário na agenda do casal e aparece no Início.</span></label>
        <label className="block"><span className="rotulo">Meta diária de água (ml)</span>
          <input className="campo" inputMode="numeric" value={meta} onChange={(e) => setMeta(e.target.value.replace(/\D/g, ''))} />
          <span className="text-xs text-suave">Mudou? A nova meta vale de hoje em diante; os dias que passaram ficam com a antiga.</span></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="rotulo">Treinos por semana</span>
            <input className="campo" inputMode="numeric" value={treinos} onChange={(e) => setTreinos(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="block"><span className="rotulo">Horas de estudo/semana</span>
            <input className="campo" inputMode="decimal" value={estudoH} onChange={(e) => setEstudoH(e.target.value.replace(/[^\d,]/g, ''))} /></label>
        </div>
        <p className="text-xs text-suave -mt-1">O Início mostra quanto falta para bater essas metas da semana.</p>
        <button className="btn-primario">Salvar</button>
      </form>

      <form onSubmit={salvarDatas} className="card space-y-3">
        <div><h2 className="font-bold text-lg">Nós dois</h2><p className="text-sm text-suave">Os dois podem mudar. Aparece no topo do Início.</p></div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><span className="rotulo">Juntos desde</span>
            <CampoData valor={juntos} mudar={(v) => setJuntos(v)} min="1900-01-01" max={new Date().toISOString().slice(0, 10)} /></label>
          <label className="block"><span className="rotulo">Casados desde</span>
            <CampoData valor={casados} mudar={(v) => setCasados(v)} min="1900-01-01" max={new Date().toISOString().slice(0, 10)} /></label>
        </div>
        <p className="text-xs text-suave -mt-1">Deixe em branco o que não se aplica.</p>
        <button className="btn-primario">Salvar datas</button>
      </form>

      <form onSubmit={trocarSenha} className="card space-y-3">
        <label className="block"><span className="rotulo">Nova senha</span>
          <input className="campo" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" minLength={8} /></label>
        <button className="btn-claro" disabled={!senha}>Alterar senha</button>
      </form>

      {eu && admins.includes(eu.id) && membros.filter((m) => m.id !== eu.id).map((m) => <SenhaDoPar key={m.id} id={m.id} nome={m.nome.split(' ')[0]} />)}

      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-medium">Ponto inicial</p><p className="text-xs text-suave">Altura, peso inicial, meta e frequência de pesagem.</p></div>
        <button className="btn-claro" onClick={async () => { await supabase.from('profiles').update({ configurado: false }).eq('id', sessao!.user.id); await recarregar(); }}>Responder de novo</button>
      </div>

      {msg && <p role="status" className={`text-sm ${msg.tipo === 'erro' ? 'text-red-400' : 'text-destaque-forte'}`}>{msg.texto}</p>}

      <section className="card space-y-2">
        <h2 className="font-medium">Nosso espaço</h2>
        <ul className="text-sm space-y-1">{membros.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2"><span>{m.nome}</span>
            <span className={`text-xs rounded-full px-2.5 py-0.5 ${admins.includes(m.id) ? 'bg-destaque/15 text-destaque-forte' : 'bg-white/5 text-suave'}`}>{admins.includes(m.id) ? 'Administrador' : 'Membro'}</span></li>
        ))}</ul>
        {membros.length < 2 && codigo && (
          <p className="text-sm">Código de convite para seu par: <code className="font-mono tracking-widest bg-fundo px-2 py-1 rounded">{codigo}</code></p>
        )}
      </section>

      <button className="btn-claro w-full" onClick={() => { window.location.hash = '#/'; void supabase.auth.signOut(); }}><LogOut size={18} /> Sair</button>
    </div>
  );
}

// só o administrador vê: troca a senha do par (pede a sua antes)
function SenhaDoPar({ id, nome }: { id: string; nome: string }) {
  const [aberto, setAberto] = useState(false);
  const [minha, setMinha] = useState('');
  const [nova, setNova] = useState('');
  const [ver, setVer] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (nova.length < 8) return setMsg({ tipo: 'erro', texto: 'A senha nova precisa ter pelo menos 8 caracteres.' });
    setSalvando(true); setMsg(null);
    const { error } = await supabase.rpc('trocar_senha_do_par', { p_minha: minha, p_par: id, p_nova: nova });
    setSalvando(false);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setMinha(''); setNova(''); setAberto(false);
    setMsg({ tipo: 'ok', texto: `Senha de ${nome} trocada. Passe a senha nova para ${nome} pessoalmente.` });
  }
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="font-medium">Senha de {nome}</p><p className="text-xs text-suave">Se {nome} esquecer a senha, troque aqui.</p></div>
        {!aberto && <button className="btn-claro" onClick={() => { setAberto(true); setMsg(null); }}>Trocar senha de {nome}</button>}
      </div>
      {aberto && (
        <form onSubmit={salvar} className="space-y-3">
          <label className="block"><span className="rotulo">Senha nova de {nome}</span>
            <input className="campo" type={ver ? 'text' : 'password'} value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-destaque size-4" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar a senha nova</label>
          <label className="block"><span className="rotulo">Sua senha (para confirmar que é você)</span>
            <input className="campo" type="password" value={minha} onChange={(e) => setMinha(e.target.value)} autoComplete="current-password" required /></label>
          <div className="flex gap-2"><button className="btn-primario" disabled={salvando || !minha || nova.length < 8}>{salvando ? 'Trocando…' : 'Trocar senha'}</button>
            <button type="button" className="btn-claro" onClick={() => { setAberto(false); setMinha(''); setNova(''); }}>Cancelar</button></div>
        </form>
      )}
      {msg && <p role="status" className={`text-sm ${msg.tipo === 'erro' ? 'text-red-400' : 'text-destaque-forte'}`}>{msg.texto}</p>}
    </section>
  );
}
