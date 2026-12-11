import { IconeSacola } from "../../components/Icones";

interface Props {
  quantidade: number;
  mesaNumero: number | null;
  aoAbrirSacola: () => void;
}

export function Cabecalho({ quantidade, mesaNumero, aoAbrirSacola }: Props) {
  const rotulo =
    quantidade === 0
      ? "Abrir sacola, vazia"
      : `Abrir sacola, ${String(quantidade)} ${quantidade === 1 ? "item" : "itens"}`;

  return (
    <header className="topo">
      <img
        className="topo__logo"
        src="/img/marca/logo-panificadora-amparo.webp"
        alt=""
        width={42}
        height={42}
      />
      <div className="topo__marca">
        <h1>Panificadora Amparo</h1>
        <p>Amparo · SP</p>
      </div>
      {mesaNumero !== null && <span className="topo__mesa">Mesa {mesaNumero}</span>}
      <button type="button" className="topo__sacola" onClick={aoAbrirSacola} aria-label={rotulo}>
        <IconeSacola />
        <span className={`contador ${quantidade > 0 ? "contador--on" : ""}`} aria-hidden="true">
          {quantidade}
        </span>
      </button>
    </header>
  );
}
