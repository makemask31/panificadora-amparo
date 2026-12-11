import { useEffect } from "react";

export interface AvisoAtual {
  id: number;
  texto: string;
}

interface Props {
  aviso: AvisoAtual | null;
  aoSumir: () => void;
}

/**
 * Aviso curto ("Adicionado à sacola"), anunciado por leitores de tela sem roubar o foco.
 * Só é usado fora das gavetas (com uma gaveta aberta o resto da página fica inerte):
 * dentro delas cada tela tem o próprio role="status".
 * O id faz o mesmo texto ser anunciado de novo e reinicia o tempo.
 */
export function Aviso({ aviso, aoSumir }: Props) {
  useEffect(() => {
    if (!aviso) return;
    const tempo = window.setTimeout(aoSumir, 2200);
    return () => {
      window.clearTimeout(tempo);
    };
  }, [aviso, aoSumir]);

  return (
    <div className={`aviso ${aviso ? "aviso--on" : ""}`} role="status">
      <span key={aviso?.id}>{aviso?.texto}</span>
    </div>
  );
}
