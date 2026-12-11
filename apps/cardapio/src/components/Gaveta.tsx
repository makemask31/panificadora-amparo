import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  aberta: boolean;
  aoFechar: () => void;
  titulo: string;
  /** Esconde o título visualmente (continua para leitores de tela). */
  tituloOculto?: boolean;
  tela?: "inferior" | "cheia";
  rodape?: ReactNode;
  children: ReactNode;
}

/**
 * Gaveta inferior sobre o <dialog> nativo: foco preso dentro, Esc fecha,
 * o resto da página fica inerte e o foco volta para quem abriu.
 * O conteúdo só é montado com a gaveta aberta (nada de vídeo baixando escondido).
 */
export function Gaveta({
  aberta,
  aoFechar,
  titulo,
  tituloOculto = false,
  tela = "inferior",
  rodape,
  children,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const fechandoPorCodigo = useRef(false);
  const apertouNoFundo = useRef(false);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberta && !dialogo.open) {
      fechandoPorCodigo.current = false;
      dialogo.showModal();
    }
    if (!aberta && dialogo.open) {
      fechandoPorCodigo.current = true;
      dialogo.close();
    }
  }, [aberta]);

  // O evento "close" também dispara quando nós mesmos fechamos (ex.: sacola → pedido).
  // Esse caso é consumido aqui; só o fechamento pelo usuário (Esc) chega ao pai.
  const aoFecharDialogo = () => {
    if (fechandoPorCodigo.current) {
      fechandoPorCodigo.current = false;
      return;
    }
    aoFechar();
  };

  return (
    // Toque no fundo fecha (o Esc já é tratado pelo próprio <dialog>). Só conta se o toque
    // começou e terminou no fundo: arrastar uma seleção de texto até fora não fecha.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events
    <dialog
      ref={ref}
      className={`gaveta gaveta--${tela}`}
      aria-labelledby={idTitulo}
      onClose={aoFecharDialogo}
      onPointerDown={(evento) => {
        apertouNoFundo.current = evento.target === evento.currentTarget;
      }}
      onClick={(evento) => {
        if (apertouNoFundo.current && evento.target === evento.currentTarget) aoFechar();
        apertouNoFundo.current = false;
      }}
    >
      {aberta && (
        <div className="gaveta__painel">
          <div className="gaveta__topo">
            <span className="gaveta__alca" aria-hidden="true" />
            <h2 id={idTitulo} className={tituloOculto ? "oculto" : "gaveta__titulo"}>
              {titulo}
            </h2>
            <button
              type="button"
              className="botao-fechar"
              onClick={aoFechar}
              aria-label={`Fechar: ${titulo}`}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <div className="gaveta__corpo">{children}</div>
          {rodape && <div className="gaveta__rodape">{rodape}</div>}
        </div>
      )}
    </dialog>
  );
}
