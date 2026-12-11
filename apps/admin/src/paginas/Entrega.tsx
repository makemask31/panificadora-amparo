import { formatarPreco, type ZonaAdmin } from "@amparo/shared";
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from "react";
import { ErroApi, api, lerReais, mostrarReais } from "../lib/api";

const mensagem = (erro: unknown) => (erro instanceof ErroApi ? erro.message : "Algo deu errado.");

/** Bairros atendidos e a taxa de entrega de cada um. */
export function Entrega() {
  const [zonas, setZonas] = useState<ZonaAdmin[] | null>(null);
  const [novo, setNovo] = useState({ bairro: "", taxa: "" });
  const [aviso, setAviso] = useState("");
  const id = useId();

  const carregar = useCallback(
    () =>
      (async () => {
        setZonas((await api<{ zonas: ZonaAdmin[] }>("GET", "/catalogo")).zonas);
      })().catch((erro: unknown) => {
        setAviso(mensagem(erro));
      }),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(zona: ZonaAdmin | null, bairro: string, taxaTexto: string, ativa: boolean) {
    const taxa = lerReais(taxaTexto) ?? 0;
    if (Number.isNaN(taxa) || bairro.trim() === "") {
      setAviso("Informe o bairro e a taxa no formato 7,00.");
      return false;
    }
    const corpo = { bairro, taxaCentavos: taxa, ativa, ordem: zona?.ordem ?? zonas?.length ?? 0 };
    try {
      if (zona) await api("PATCH", `/zonas/${String(zona.id)}`, corpo);
      else await api("POST", "/zonas", corpo);
      setAviso(`${bairro} salvo.`);
      await carregar();
      return true;
    } catch (erro) {
      setAviso(mensagem(erro));
      return false;
    }
  }

  function adicionar(evento: SyntheticEvent) {
    evento.preventDefault();
    void salvar(null, novo.bairro, novo.taxa, true).then((ok) => {
      if (ok) setNovo({ bairro: "", taxa: "" });
    });
  }

  return (
    <section aria-labelledby="titulo-entrega">
      <div className="pagina__topo">
        <h2 id="titulo-entrega" tabIndex={-1}>
          Entrega por bairro
        </h2>
      </div>
      <form className="formulario formulario--linha" onSubmit={adicionar}>
        <label htmlFor={`${id}-bairro`}>Bairro</label>
        <input
          id={`${id}-bairro`}
          maxLength={80}
          value={novo.bairro}
          onChange={(e) => {
            setNovo({ ...novo, bairro: e.target.value });
          }}
        />
        <label htmlFor={`${id}-taxa`}>Taxa (R$)</label>
        <input
          id={`${id}-taxa`}
          inputMode="decimal"
          placeholder="7,00"
          value={novo.taxa}
          onChange={(e) => {
            setNovo({ ...novo, taxa: e.target.value });
          }}
        />
        <button type="submit" className="botao">
          Adicionar bairro
        </button>
      </form>
      <p className="dica">A taxa de cada bairro é salva ao sair do campo ou ao apertar Enter.</p>
      <p className="aviso-status" role="status">
        {aviso}
      </p>
      {zonas?.length === 0 && (
        <p className="vazio">Sem bairros: a opção “Entrega” fica desativada no cardápio.</p>
      )}

      <ul className="linhas">
        {zonas?.map((zona) => (
          <li
            key={`${String(zona.id)}-${String(zona.taxaCentavos)}`}
            className={`linha ${zona.ativa ? "" : "linha--pausada"}`}
          >
            <span className="linha__nome">{zona.bairro}</span>
            <label className="acrescimo__campo">
              <span className="oculto">Taxa de {zona.bairro}</span>R$
              <input
                inputMode="decimal"
                defaultValue={mostrarReais(zona.taxaCentavos)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  if (lerReais(e.target.value) !== zona.taxaCentavos)
                    void salvar(zona, zona.bairro, e.target.value, zona.ativa);
                }}
              />
            </label>
            <span className="linha__preco">{formatarPreco(zona.taxaCentavos)}</span>
            <label className="interruptor">
              <input
                type="checkbox"
                checked={zona.ativa}
                onChange={() => {
                  void salvar(zona, zona.bairro, mostrarReais(zona.taxaCentavos), !zona.ativa);
                }}
              />
              <span>
                Atende<span className="oculto"> {zona.bairro}</span>
              </span>
            </label>
            <button
              type="button"
              className="botao botao--leve botao--perigo"
              onClick={() => {
                if (!window.confirm(`Excluir o bairro ${zona.bairro}?`)) return;
                void api("DELETE", `/zonas/${String(zona.id)}`)
                  .then(() => {
                    setAviso(`${zona.bairro} excluído.`);
                    document.getElementById("titulo-entrega")?.focus();
                    return carregar();
                  })
                  .catch((erro: unknown) => {
                    setAviso(mensagem(erro));
                  });
              }}
            >
              Excluir<span className="oculto"> {zona.bairro}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
