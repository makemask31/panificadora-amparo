import { formatarPreco } from "@amparo/shared";
import { useEffect, useRef, useState } from "react";
import { Gaveta } from "../../components/Gaveta";
import { QUANTIDADE_MAXIMA, resumir, type LinhaSacola } from "../../lib/sacola";

interface Props {
  aberta: boolean;
  linhas: LinhaSacola[];
  aoFechar: () => void;
  aoAlterar: (chave: string, delta: 1 | -1) => void;
  aoFinalizar: () => void;
}

export const aConfirmar = (valor: number | null) =>
  valor === null ? "A confirmar" : formatarPreco(valor);

export function GavetaSacola({ aberta, linhas, aoFechar, aoAlterar, aoFinalizar }: Props) {
  const { total } = resumir(linhas);
  const vazia = linhas.length === 0;
  const lista = useRef<HTMLUListElement>(null);
  const focarIndice = useRef<number | null>(null);
  const [anuncio, setAnuncio] = useState("");

  // Ao remover um item, o foco não pode sumir junto com a linha:
  // vai para a linha que ficou no lugar (ou para o botão do rodapé se a sacola esvaziou).
  useEffect(() => {
    const indice = focarIndice.current;
    if (indice === null) return;
    focarIndice.current = null;
    const linhasDom = lista.current?.querySelectorAll<HTMLElement>(".sacola__linha") ?? [];
    const alvo =
      linhasDom[Math.min(indice, linhasDom.length - 1)]?.querySelector("button") ??
      document.querySelector<HTMLElement>("dialog[open] .gaveta__rodape button");
    alvo?.focus();
  }, [linhas]);

  return (
    <Gaveta
      aberta={aberta}
      aoFechar={aoFechar}
      titulo="Sua sacola"
      rodape={
        vazia ? (
          <button
            type="button"
            className="botao-principal botao-principal--claro"
            onClick={aoFechar}
          >
            Ver o cardápio
          </button>
        ) : (
          <button
            type="button"
            className="botao-principal botao-principal--valor"
            onClick={aoFinalizar}
          >
            <span>Finalizar pedido</span>
            <span>{aConfirmar(total)}</span>
          </button>
        )
      }
    >
      <p className="oculto" role="status">
        {anuncio}
      </p>
      {vazia ? (
        <p className="vazio">
          Sua sacola está vazia.
          <br />
          Que tal um bolo ou um sonho?
        </p>
      ) : (
        <>
          <ul className="sacola" ref={lista}>
            {linhas.map((linha, indice) => (
              <li key={linha.item.chave} className="sacola__linha">
                <div>
                  <p className="sacola__nome">{linha.produto.nome}</p>
                  {(linha.opcoes.length > 0 || linha.item.observacao) && (
                    <p className="sacola__detalhe">
                      {linha.opcoes.map((o) => o.nome).join(" · ")}
                      {linha.item.observacao && (
                        <>
                          {linha.opcoes.length > 0 && <br />}
                          Obs: {linha.item.observacao}
                        </>
                      )}
                    </p>
                  )}
                </div>
                <div className="sacola__lado">
                  <strong>{aConfirmar(linha.total)}</strong>
                  <div
                    className="quantidade quantidade--pequena"
                    role="group"
                    aria-label={`Quantidade de ${linha.produto.nome}`}
                  >
                    <button
                      type="button"
                      aria-label={
                        linha.item.quantidade > 1
                          ? `Diminuir ${linha.produto.nome}`
                          : `Remover ${linha.produto.nome}`
                      }
                      onClick={() => {
                        if (linha.item.quantidade === 1) {
                          focarIndice.current = indice;
                          setAnuncio(`${linha.produto.nome} removido da sacola.`);
                        }
                        aoAlterar(linha.item.chave, -1);
                      }}
                    >
                      {linha.item.quantidade > 1 ? "−" : "×"}
                    </button>
                    <output aria-live="polite">{linha.item.quantidade}</output>
                    <button
                      type="button"
                      aria-label={`Aumentar ${linha.produto.nome}`}
                      disabled={linha.item.quantidade >= QUANTIDADE_MAXIMA}
                      onClick={() => {
                        aoAlterar(linha.item.chave, 1);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <dl className="totais">
            <div>
              <dt>Subtotal</dt>
              <dd>{aConfirmar(total)}</dd>
            </div>
            <div className="totais__final">
              <dt>
                Total
                <small>Valor confirmado pela padaria</small>
              </dt>
              <dd>{aConfirmar(total)}</dd>
            </div>
          </dl>
        </>
      )}
    </Gaveta>
  );
}
