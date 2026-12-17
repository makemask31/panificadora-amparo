import { IconeConta, IconeSacola } from "../../components/Icones";

interface Props {
  quantidade: number;
  mesaNumero: number | null;
  /** `null` = área do cliente desligada; `true`/`false` = logado ou não. */
  logado: boolean | null;
  aoAbrirSacola: () => void;
  aoAbrirConta: () => void;
}

export function Cabecalho({ quantidade, mesaNumero, logado, aoAbrirSacola, aoAbrirConta }: Props) {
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
      {logado !== null && (
        <button
          type="button"
          className={`topo__botao topo__conta ${logado ? "topo__conta--logado" : ""}`}
          onClick={aoAbrirConta}
          aria-label={logado ? "Minha conta" : "Entrar na sua conta"}
        >
          <IconeConta />
        </button>
      )}
      <button
        type="button"
        className={`topo__botao topo__sacola ${logado === null ? "" : "topo__sacola--junto"}`}
        onClick={aoAbrirSacola}
        aria-label={rotulo}
      >
        <IconeSacola />
        <span className={`contador ${quantidade > 0 ? "contador--on" : ""}`} aria-hidden="true">
          {quantidade}
        </span>
      </button>
    </header>
  );
}
