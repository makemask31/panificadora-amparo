import { formatarPreco, type Produto } from "@amparo/shared";
import { useId, useRef, useState } from "react";
import { Foto } from "../../components/Foto";
import { Gaveta } from "../../components/Gaveta";
import {
  OBSERVACAO_MAXIMA,
  QUANTIDADE_MAXIMA,
  precoComOpcoes,
  validarEscolhas,
} from "../../lib/sacola";

interface Props {
  produto: Produto | null;
  nomeCategoria: string;
  aoFechar: () => void;
  aoAdicionar: (dados: {
    produtoId: number;
    opcaoIds: number[];
    observacao: string;
    quantidade: number;
  }) => string | null;
}

export function FichaProduto({ produto, nomeCategoria, aoFechar, aoAdicionar }: Props) {
  return (
    <Gaveta
      aberta={produto !== null}
      aoFechar={aoFechar}
      titulo={produto?.nome ?? "Produto"}
      tituloOculto
    >
      {produto && (
        <ConteudoFicha
          key={produto.id}
          produto={produto}
          nomeCategoria={nomeCategoria}
          aoAdicionar={aoAdicionar}
        />
      )}
    </Gaveta>
  );
}

function ConteudoFicha({
  produto,
  nomeCategoria,
  aoAdicionar,
}: Omit<Props, "produto" | "aoFechar"> & { produto: Produto }) {
  const [escolhas, setEscolhas] = useState<Record<number, number[]>>({});
  const [quantidade, setQuantidade] = useState(1);
  const [observacao, setObservacao] = useState("");
  const [grupoComErro, setGrupoComErro] = useState<number | null>(null);
  const [erroSacola, setErroSacola] = useState<string | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const idObs = useId();

  const opcaoIds = Object.values(escolhas).flat();
  const unitario = precoComOpcoes(produto, opcaoIds);
  const meta = [nomeCategoria, produto.medida].filter(Boolean).join(" · ");

  function alternar(grupoId: number, opcaoId: number, unica: boolean) {
    setGrupoComErro(null);
    setEscolhas((atual) => {
      const marcadas = atual[grupoId] ?? [];
      if (unica) return { ...atual, [grupoId]: [opcaoId] };
      return {
        ...atual,
        [grupoId]: marcadas.includes(opcaoId)
          ? marcadas.filter((id) => id !== opcaoId)
          : [...marcadas, opcaoId],
      };
    });
  }

  function adicionar() {
    const validacao = validarEscolhas(produto, opcaoIds);
    if (!validacao.ok) {
      setGrupoComErro(validacao.grupoId);
      formulario.current
        ?.querySelector<HTMLInputElement>(`[data-grupo="${String(validacao.grupoId)}"] input`)
        ?.focus();
      return;
    }
    // A sacola pode recusar (cheia ou acima do limite por item): a ficha fica aberta e explica.
    setErroSacola(aoAdicionar({ produtoId: produto.id, opcaoIds, observacao, quantidade }));
  }

  return (
    <form
      ref={formulario}
      className="ficha"
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        adicionar();
      }}
    >
      <Foto src={produto.foto} className="ficha__foto" />
      {/* O nome já é o título (h2) da gaveta para leitores de tela; aqui é só visual. */}
      <p className="ficha__nome" aria-hidden="true">
        {produto.nome}
      </p>
      {meta && <p className="ficha__meta">{meta}</p>}
      {produto.sobEncomenda && <p className="selo">Sob encomenda</p>}
      {produto.descricao && <p className="ficha__descricao">{produto.descricao}</p>}
      {produto.composicao && <p className="ficha__composicao">{produto.composicao}</p>}

      {produto.grupos.map((grupo) => {
        const unica = grupo.maxEscolhas === 1;
        const obrigatorio = grupo.minEscolhas > 0;
        const comErro = grupoComErro === grupo.id;
        const idErro = `erro-grupo-${String(grupo.id)}`;
        return (
          <fieldset
            key={grupo.id}
            className={`grupo ${comErro ? "grupo--erro" : ""}`}
            data-grupo={grupo.id}
            aria-describedby={comErro ? idErro : undefined}
          >
            <legend>
              {grupo.nome}
              <small>
                {obrigatorio
                  ? "Obrigatório"
                  : `Opcional${unica ? "" : ` · até ${String(grupo.maxEscolhas)}`}`}
              </small>
            </legend>
            {comErro && (
              <p id={idErro} className="grupo__erro" role="alert">
                Escolha {unica ? "uma opção" : `ao menos ${String(grupo.minEscolhas)}`}.
              </p>
            )}
            <div className="opcoes">
              {grupo.opcoes.map((opcao) => {
                const marcada = (escolhas[grupo.id] ?? []).includes(opcao.id);
                const cheio =
                  !unica && !marcada && (escolhas[grupo.id] ?? []).length >= grupo.maxEscolhas;
                return (
                  <label key={opcao.id} className="opcao">
                    <input
                      type={unica ? "radio" : "checkbox"}
                      name={`grupo-${String(grupo.id)}`}
                      checked={marcada}
                      disabled={cheio}
                      required={obrigatorio && unica}
                      aria-invalid={comErro ? true : undefined}
                      aria-describedby={comErro ? idErro : undefined}
                      onChange={() => {
                        alternar(grupo.id, opcao.id, unica);
                      }}
                    />
                    <span>
                      {opcao.nome}
                      {opcao.acrescimoCentavos > 0 &&
                        ` · + ${formatarPreco(opcao.acrescimoCentavos)}`}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}

      <label className="campo__rotulo" htmlFor={idObs}>
        Observações <small>opcional</small>
      </label>
      <textarea
        id={idObs}
        className="campo"
        rows={2}
        maxLength={OBSERVACAO_MAXIMA}
        placeholder="Ex.: recado no bolo, retirar às 10h"
        value={observacao}
        onChange={(evento) => {
          setObservacao(evento.target.value);
        }}
      />

      <div className="ficha__rodape">
        {erroSacola && (
          <p className="campo__erro ficha__erro" role="alert">
            {erroSacola}
          </p>
        )}
        <div className="quantidade" role="group" aria-label="Quantidade">
          <button
            type="button"
            aria-label="Diminuir quantidade"
            disabled={quantidade <= 1}
            onClick={() => {
              setErroSacola(null);
              setQuantidade((q) => Math.max(1, q - 1));
            }}
          >
            −
          </button>
          <output aria-live="polite">{quantidade}</output>
          <button
            type="button"
            aria-label="Aumentar quantidade"
            disabled={quantidade >= QUANTIDADE_MAXIMA}
            onClick={() => {
              setQuantidade((q) => Math.min(QUANTIDADE_MAXIMA, q + 1));
            }}
          >
            +
          </button>
        </div>
        <button type="submit" className="botao-principal botao-principal--valor">
          <span>Adicionar</span>
          <span>{unitario === null ? "Sob consulta" : formatarPreco(unitario * quantidade)}</span>
        </button>
      </div>
    </form>
  );
}
