import { Link } from 'react-router-dom';

export function NaoEncontrada() {
  return (
    <div className="min-h-[60dvh] grid place-items-center text-center">
      <div className="max-w-sm">
        <p className="text-6xl font-extrabold tracking-tight text-destaque-forte">404</p>
        <h1 className="mt-3 text-xl font-bold">Página não encontrada</h1>
        <p className="mt-2 mb-6 text-suave">Esse endereço não existe no app.</p>
        <Link to="/" className="btn-primario">Voltar para o início</Link>
      </div>
    </div>
  );
}
