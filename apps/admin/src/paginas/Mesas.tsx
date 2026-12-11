import type { MesaAdmin } from "@amparo/shared";
import qrcode from "qrcode-generator";
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from "react";
import { ErroApi, api } from "../lib/api";

const mensagem = (erro: unknown) => (erro instanceof ErroApi ? erro.message : "Algo deu errado.");

/** QR Code gerado aqui mesmo no navegador (nenhum serviço externo vê o endereço da mesa). */
function imagemQr(endereco: string): string {
  const qr = qrcode(0, "M");
  qr.addData(endereco);
  qr.make();
  return qr.createDataURL(8, 2);
}

/** Mesas com QR Code pronto para imprimir; cada QR abre o cardápio já na mesa certa. */
export function Mesas() {
  const [mesas, setMesas] = useState<MesaAdmin[] | null>(null);
  const [numero, setNumero] = useState("");
  const [aviso, setAviso] = useState("");
  const id = useId();

  const carregar = useCallback(
    () =>
      (async () => {
        setMesas((await api<{ mesas: MesaAdmin[] }>("GET", "/catalogo")).mesas);
      })().catch((erro: unknown) => {
        setAviso(mensagem(erro));
      }),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function acao(fazer: () => Promise<unknown>, texto: string): Promise<boolean> {
    try {
      await fazer();
      setAviso(texto);
      await carregar();
      if (texto.includes("excluída")) document.getElementById("titulo-mesas")?.focus();
      return true;
    } catch (erro) {
      setAviso(mensagem(erro));
      return false;
    }
  }

  function criar(evento: SyntheticEvent) {
    evento.preventDefault();
    const n = Number(numero);
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      setAviso("Número da mesa entre 1 e 999.");
      return;
    }
    void acao(() => api("POST", "/mesas", { numero: n }), `Mesa ${String(n)} criada.`).then(
      (ok) => {
        if (ok) setNumero("");
      },
    );
  }

  return (
    <section aria-labelledby="titulo-mesas">
      <div className="pagina__topo">
        <h2 id="titulo-mesas" tabIndex={-1}>
          Mesas e QR Codes
        </h2>
        <button
          type="button"
          className="botao"
          onClick={() => {
            window.print();
          }}
          disabled={!mesas?.length}
        >
          Imprimir QR Codes
        </button>
      </div>
      <form className="formulario formulario--linha nao-imprimir" onSubmit={criar}>
        <label htmlFor={`${id}-numero`}>Número da mesa</label>
        <input
          id={`${id}-numero`}
          type="number"
          min={1}
          max={999}
          value={numero}
          onChange={(e) => {
            setNumero(e.target.value);
          }}
        />
        <button type="submit" className="botao">
          Adicionar mesa
        </button>
      </form>
      <p className="aviso-status nao-imprimir" role="status">
        {aviso}
      </p>
      {mesas?.length === 0 && <p className="vazio">Nenhuma mesa cadastrada.</p>}

      <ul className="mesas">
        {mesas?.map((mesa) => {
          const endereco = `${window.location.origin}/mesa/${mesa.token}`;
          return (
            <li key={mesa.id} className={`mesa ${mesa.ativa ? "" : "mesa--inativa"}`}>
              <p className="mesa__titulo">Mesa {mesa.numero}</p>
              <img
                src={imagemQr(endereco)}
                alt={`QR Code da mesa ${String(mesa.numero)}`}
                width={180}
                height={180}
              />
              <p className="mesa__instrucao">Aponte a câmera para ver o cardápio e pedir</p>
              {!mesa.ativa && <p className="selo selo--cancelado nao-imprimir">Desativada</p>}
              <div className="mesa__acoes nao-imprimir">
                <button
                  type="button"
                  className="botao botao--leve"
                  onClick={() => {
                    void acao(
                      () => api("PATCH", `/mesas/${String(mesa.id)}`, { ativa: !mesa.ativa }),
                      `Mesa ${String(mesa.numero)} ${mesa.ativa ? "desativada" : "ativada"}.`,
                    );
                  }}
                >
                  {mesa.ativa ? "Desativar" : "Ativar"}
                  <span className="oculto"> mesa {mesa.numero}</span>
                </button>
                <button
                  type="button"
                  className="botao botao--leve"
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Gerar um QR novo para a mesa ${String(mesa.numero)}? O QR impresso hoje para de funcionar.`,
                      )
                    )
                      return;
                    void acao(
                      () => api("PATCH", `/mesas/${String(mesa.id)}`, { novoToken: true }),
                      `QR novo da mesa ${String(mesa.numero)}. Imprima de novo.`,
                    );
                  }}
                >
                  Gerar QR novo<span className="oculto"> da mesa {mesa.numero}</span>
                </button>
                <button
                  type="button"
                  className="botao botao--leve botao--perigo"
                  onClick={() => {
                    if (!window.confirm(`Excluir a mesa ${String(mesa.numero)}?`)) return;
                    void acao(
                      () => api("DELETE", `/mesas/${String(mesa.id)}`),
                      `Mesa ${String(mesa.numero)} excluída.`,
                    );
                  }}
                >
                  Excluir<span className="oculto"> mesa {mesa.numero}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
