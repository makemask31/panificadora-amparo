import {
  ROTULO_STATUS,
  TRANSICOES,
  formatarPreco,
  type PedidoAdmin,
  type StatusPedido,
} from "@amparo/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErroApi, api } from "../lib/api";

const ACAO: Partial<Record<StatusPedido, string>> = {
  preparo: "Começar preparo",
  pronto: "Marcar pronto",
  entregue: "Entregue",
  cancelado: "Cancelar",
};

const TIPO: Record<PedidoAdmin["tipo"], string> = {
  mesa: "Mesa",
  retirada: "Retirada",
  entrega: "Entrega",
};

const hora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

const valor = (centavos: number | null) =>
  centavos === null ? "A confirmar" : formatarPreco(centavos);

/** Pedidos chegando: atualiza sozinho a cada 15 s e anda com cada um pelo status. */
export function Pedidos() {
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");
  const [lista, setLista] = useState<PedidoAdmin[] | null>(null);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  const novosAntes = useRef<number | null>(null);

  const carregar = useCallback(
    () =>
      api<PedidoAdmin[]>("GET", `/pedidos?filtro=${filtro}`)
        .then((nova) => {
          // Pedido novo chegando: avisa leitores de tela (a lista atualiza sozinha).
          const novos = nova.filter((p) => p.status === "novo").length;
          if (novosAntes.current !== null && novos > novosAntes.current) {
            setAviso(`${String(novos - novosAntes.current)} pedido(s) novo(s) chegou(aram).`);
          }
          novosAntes.current = novos;
          setLista(nova);
        })
        .catch((erro: unknown) => {
          setAviso(erro instanceof ErroApi ? erro.message : "Falha ao carregar os pedidos.");
        }),
    [filtro],
  );

  useEffect(() => {
    void carregar();
    const tempo = window.setInterval(() => {
      if (document.visibilityState === "visible") void carregar();
    }, 15_000);
    return () => {
      window.clearInterval(tempo);
    };
  }, [carregar]);

  async function mudar(pedido: PedidoAdmin, para: StatusPedido) {
    if (para === "cancelado" && !window.confirm(`Cancelar o pedido ${pedido.codigo}?`)) return;
    setOcupado(pedido.id);
    try {
      await api("PATCH", `/pedidos/${String(pedido.id)}/status`, { de: pedido.status, para });
      setAviso(`Pedido ${pedido.codigo}: ${ROTULO_STATUS[para]}.`);
    } catch (erro) {
      setAviso(erro instanceof ErroApi ? erro.message : "Não foi possível mudar o status.");
    } finally {
      setOcupado(null);
      await carregar();
      document.getElementById("titulo-pedidos")?.focus();
    }
  }

  return (
    <section aria-labelledby="titulo-pedidos">
      <div className="pagina__topo">
        <h2 id="titulo-pedidos" tabIndex={-1}>
          Pedidos
        </h2>
        <div className="segmentado" role="group" aria-label="Quais pedidos mostrar">
          <button
            type="button"
            aria-pressed={filtro === "abertos"}
            onClick={() => {
              setFiltro("abertos");
            }}
          >
            Em aberto
          </button>
          <button
            type="button"
            aria-pressed={filtro === "todos"}
            onClick={() => {
              setFiltro("todos");
            }}
          >
            Últimos 100
          </button>
        </div>
      </div>
      <p className="aviso-status" role="status">
        {aviso}
      </p>

      {lista === null && <p>Carregando…</p>}
      {lista?.length === 0 && (
        <p className="vazio">Nenhum pedido {filtro === "abertos" ? "em aberto" : "ainda"}.</p>
      )}

      <ul className="pedidos">
        {lista?.map((pedido) => (
          <li key={pedido.id} className={`pedido pedido--${pedido.status}`}>
            <div className="pedido__cabeca">
              <strong className="pedido__codigo">{pedido.codigo}</strong>
              <span className={`selo selo--${pedido.status}`}>{ROTULO_STATUS[pedido.status]}</span>
              <span className="pedido__tipo">
                {TIPO[pedido.tipo]}
                {pedido.mesaNumero !== null && ` ${String(pedido.mesaNumero)}`}
              </span>
              <time dateTime={pedido.criadoEm}>{hora(pedido.criadoEm)}</time>
            </div>

            <ul className="pedido__itens">
              {pedido.itens.map((item, indice) => (
                <li key={indice}>
                  <strong>{item.quantidade}x</strong> {item.nome}
                  {item.opcoes.length > 0 && (
                    <span className="pedido__opcoes">
                      {" "}
                      · {item.opcoes.map((o) => o.nome).join(", ")}
                    </span>
                  )}
                  {item.observacao && <span className="pedido__obs">Obs.: {item.observacao}</span>}
                </li>
              ))}
            </ul>

            <dl className="pedido__dados">
              {pedido.clienteNome && (
                <>
                  <dt>Cliente</dt>
                  <dd>{pedido.clienteNome}</dd>
                </>
              )}
              {pedido.clienteTelefone && (
                <>
                  <dt>Telefone</dt>
                  <dd>
                    <a href={`tel:+${pedido.clienteTelefone}`}>
                      {pedido.clienteTelefone.replace(/^55/, "")}
                    </a>
                  </dd>
                </>
              )}
              {pedido.endereco && (
                <>
                  <dt>Endereço</dt>
                  <dd>
                    {pedido.endereco}
                    {pedido.bairro && ` · ${pedido.bairro}`}
                    {pedido.referencia && ` (${pedido.referencia})`}
                  </dd>
                </>
              )}
              {pedido.dataDesejada && (
                <>
                  <dt>Para quando</dt>
                  <dd>{pedido.dataDesejada}</dd>
                </>
              )}
              {pedido.taxaEntregaCentavos > 0 && (
                <>
                  <dt>Taxa</dt>
                  <dd>{formatarPreco(pedido.taxaEntregaCentavos)}</dd>
                </>
              )}
              <dt>Total</dt>
              <dd>{valor(pedido.totalCentavos)}</dd>
            </dl>

            {TRANSICOES[pedido.status].length > 0 && (
              <div className="pedido__acoes">
                {TRANSICOES[pedido.status].map((para) => (
                  <button
                    key={para}
                    type="button"
                    className={para === "cancelado" ? "botao botao--perigo" : "botao"}
                    disabled={ocupado === pedido.id}
                    onClick={() => {
                      void mudar(pedido, para);
                    }}
                  >
                    {ACAO[para]}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
