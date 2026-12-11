import { Component, type ErrorInfo, type ReactNode } from "react";

interface Estado {
  falhou: boolean;
}

/** Se algo quebrar na renderização, mostra uma saída em vez de deixar a tela em branco. */
export class LimiteErro extends Component<{ children: ReactNode }, Estado> {
  override state: Estado = { falhou: false };

  static getDerivedStateFromError(): Estado {
    return { falhou: true };
  }

  override componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("Erro na tela do cardápio", erro.name, info.componentStack?.slice(0, 300));
  }

  override render() {
    if (!this.state.falhou) return this.props.children;
    return (
      <main className="estado" role="alert">
        <p>Algo deu errado ao mostrar o cardápio.</p>
        <button
          type="button"
          className="botao-principal botao-principal--claro"
          onClick={() => {
            window.location.reload();
          }}
        >
          Recarregar
        </button>
      </main>
    );
  }
}
