import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  aberto: boolean;
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
}

/** Janela de edição sobre o <dialog> nativo (foco preso, Esc fecha, fundo inerte). */
export function Dialogo({ aberto, titulo, aoFechar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const fechandoPorCodigo = useRef(false);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) {
      fechandoPorCodigo.current = true;
      dialogo.close();
    }
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby={idTitulo}
      onClose={() => {
        if (fechandoPorCodigo.current) {
          fechandoPorCodigo.current = false;
          return;
        }
        aoFechar();
      }}
    >
      {aberto && (
        <div className="dialogo__painel">
          <div className="dialogo__topo">
            <h2 id={idTitulo}>{titulo}</h2>
            <button type="button" className="botao botao--leve" onClick={aoFechar}>
              Fechar
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
