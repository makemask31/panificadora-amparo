import { useEffect, useRef } from "react";
import { Foto } from "../../components/Foto";

/**
 * "Abertura de forno" da proposta: aparece uma vez por sessão, enquanto o cardápio
 * carrega por trás. É um <dialog> modal: o foco vai direto para "Ver o cardápio".
 */
export function Abertura({ aoEntrar }: { aoEntrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialogo = ref.current;
    if (dialogo && !dialogo.open) dialogo.showModal();
  }, []);

  return (
    <dialog ref={ref} className="abertura" aria-label="Boas-vindas" onClose={aoEntrar}>
      <div className="abertura__marca">
        <img src="/img/marca/logo-panificadora-amparo.webp" alt="" width={54} height={54} />
        <div>
          <p className="abertura__nome">Panificadora Amparo</p>
          <p className="abertura__cidade">Amparo · SP</p>
        </div>
      </div>
      <p className="abertura__titulo" aria-hidden="true">
        <span>
          Pães<i>.</i>
        </span>
        <span>
          Bolos<i>.</i>
        </span>
        <span>
          Doces<i>.</i>
        </span>
      </p>
      <Foto src="/img/produtos/croissant.webp" className="abertura__foto" prioridade />
      <p className="abertura__frase">Do forno pra sua mesa.</p>
      <button
        type="button"
        className="botao-principal abertura__entrar"
        onClick={() => ref.current?.close()}
      >
        Ver o cardápio
      </button>
    </dialog>
  );
}
