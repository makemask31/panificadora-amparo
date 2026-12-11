import { aConfirmar } from "./GavetaSacola";

interface Props {
  quantidade: number;
  total: number | null;
  aoAbrir: () => void;
}

/** Barra fixa no rodapé quando há itens: o atalho mais curto até o pedido. */
export function BarraSacola({ quantidade, total, aoAbrir }: Props) {
  if (quantidade === 0) return null;
  return (
    <button type="button" className="barra-sacola" onClick={aoAbrir}>
      <span>
        <span className="barra-sacola__qtd">{quantidade}</span>
        Ver sacola
      </span>
      <strong>{aConfirmar(total)}</strong>
    </button>
  );
}
