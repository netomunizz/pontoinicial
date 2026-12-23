import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { mensagemErro, useSessao } from '../lib/sessao';

export function Grupo() {
  const { recarregar } = useSessao();
  const [nome, setNome] = useState('Nossa casa');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function rodar(fn: () => Promise<{ error: unknown }>) {
    setErro(''); setEnviando(true);
    const { error } = await fn();
    setEnviando(false);
    if (error) setErro(mensagemErro(error)); else await recarregar();
  }
  const criar = (e: FormEvent) => { e.preventDefault(); void rodar(async () => await supabase.rpc('criar_household', { p_nome: nome })); };
  const entrar = (e: FormEvent) => { e.preventDefault(); void rodar(async () => await supabase.rpc('entrar_household', { p_codigo: codigo })); };

  return (
    <div className="min-h-dvh grid place-items-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-xl font-semibold text-center">Vamos começar</h1>
        <form onSubmit={criar} className="card space-y-3">
          <p className="font-medium">Sou o primeiro: criar nosso espaço</p>
          <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} required />
          <button className="btn-primario w-full" disabled={enviando}>Criar</button>
        </form>
        <form onSubmit={entrar} className="card space-y-3">
          <p className="font-medium">Recebi um código de convite</p>
          <input className="campo uppercase tracking-widest" value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={12} required placeholder="Código" />
          <button className="btn-claro w-full" disabled={enviando}>Entrar no espaço</button>
        </form>
        {erro && <p className="text-sm text-red-400 text-center">{erro}</p>}
        <button className="text-sm text-suave w-full" onClick={() => { window.location.hash = '#/'; void supabase.auth.signOut(); }}>Sair</button>
      </div>
    </div>
  );
}
