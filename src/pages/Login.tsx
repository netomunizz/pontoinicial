import { useState, type FormEvent } from 'react';
import { Marca } from '../components/Marca';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/sessao';
import { emailInterno, normalizarUsuario } from '../lib/usuario';

export function Login() {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const u = normalizarUsuario(usuario);
    if (!u) return setErro('Usuário: 3 a 30 letras ou números, sem espaços (pode usar . _ -).');
    setEnviando(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: emailInterno(u), password: senha });
      if (error) throw error;
      window.location.hash = '#/'; // sempre começa no Início
    } catch (err) {
      setErro(mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="min-h-dvh grid content-center justify-items-center gap-7 p-6">
      <div className="text-center max-w-md">
        <Marca animada className="h-24 w-auto mx-auto" />
        <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold leading-[1.05] text-balance">Todo caminho tem um ponto inicial.</h1>
        <p className="mt-3 text-suave text-balance">O dinheiro, a saúde e a rotina de vocês, um dia de cada vez.</p>
      </div>
      <form onSubmit={enviar} className="w-full max-w-sm space-y-4">
        <label className="block"><span className="rotulo">Usuário</span>
          <input className="campo" value={usuario} onChange={(e) => setUsuario(e.target.value)} required maxLength={30}
            autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>
        <label className="block"><span className="rotulo">Senha</span>
          <input className="campo" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required
            autoComplete="current-password" /></label>
        {erro && <p role="alert" className="text-sm text-red-400">{erro}</p>}
        <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Aguarde…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
