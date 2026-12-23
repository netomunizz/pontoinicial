import { Component, type ReactNode } from 'react';

/** Se uma tela quebrar, o resto do app continua de pé: o menu fica e dá para tentar de novo. */
export class Protecao extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false };
  static getDerivedStateFromError() { return { quebrou: true }; }
  render() {
    if (!this.state.quebrou) return this.props.children;
    return (
      <div role="alert" className="card space-y-3 max-w-md">
        <h1 className="text-2xl">Esta tela não abriu.</h1>
        <p className="text-suave">Seus dados estão salvos. Tente de novo ou abra outra tela pelo menu.</p>
        <button type="button" className="btn-primario" onClick={() => window.location.reload()}>Tentar de novo</button>
      </div>
    );
  }
}
