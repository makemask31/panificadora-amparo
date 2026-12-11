import { ROTULO_STATUS, TRANSICOES, type PedidoAdmin, type StatusPedido } from "@amparo/shared";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Comanda } from "../componentes/Comanda";
import { ErroApi, api } from "../lib/api";

const CHAVE_AUTO = "amparo:cozinha:auto-imprimir";
const CHAVE_PAPEL = "amparo:cozinha:papel";
const INTERVALO_MS = 8_000;
const COLUNAS: StatusPedido[] = ["novo", "preparo", "pronto"];
const ACAO: Partial<Record<StatusPedido, string>> = {
  preparo: "Começar",
  pronto: "Pronto",
  entregue: "Entregue",
  cancelado: "Cancelar",
};

/** Preferências desta máquina (só a da cozinha imprime): nada pessoal fica guardado. */
function lerLocal(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}
function gravarLocal(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // sem armazenamento: vale só até recarregar
  }
}

/** Dois bipes curtos (sem arquivo de áudio). Só toca depois de um clique em "Ativar som". */
function bipar(audio: AudioContext) {
  for (const inicio of [0, 0.3]) {
    const osc = audio.createOscillator();
    const volume = audio.createGain();
    osc.frequency.value = 880;
    volume.gain.value = 0.25;
    osc.connect(volume).connect(audio.destination);
    osc.start(audio.currentTime + inicio);
    osc.stop(audio.currentTime + inicio + 0.18);
  }
}

interface NaFila {
  pedido: PedidoAdmin;
  reimpressao: boolean;
}

/**
 * Tela da cozinha: pedidos em colunas, aviso sonoro de pedido novo e impressão automática.
 * Para imprimir sem caixa de diálogo, abra no Chrome com --kiosk-printing (ver docs/COZINHA.md).
 */
export function Cozinha() {
  const [lista, setLista] = useState<PedidoAdmin[]>([]);
  const [aviso, setAviso] = useState("");
  const [autoImprimir, setAutoImprimir] = useState(() => lerLocal(CHAVE_AUTO) === "1");
  const [largura, setLargura] = useState<58 | 80>(() => (lerLocal(CHAVE_PAPEL) === "58" ? 58 : 80));
  const [som, setSom] = useState<AudioContext | null>(null);
  const [fila, setFila] = useState<NaFila[]>([]);
  const vistos = useRef<Set<number> | null>(null);
  const reservando = useRef(new Set<number>());
  const id = useId();

  const reservarEImprimir = useCallback(async (pedido: PedidoAdmin, reimpressao: boolean) => {
    if (!reimpressao && reservando.current.has(pedido.id)) return;
    reservando.current.add(pedido.id);
    try {
      const { imprimir } = await api<{ imprimir: boolean }>(
        "POST",
        `/pedidos/${String(pedido.id)}/impressao`,
        { reimpressao },
      );
      if (imprimir) setFila((atual) => [...atual, { pedido, reimpressao }]);
    } catch (erro) {
      setAviso(erro instanceof ErroApi ? erro.message : "Falha ao registrar a impressão.");
      reservando.current.delete(pedido.id);
    }
  }, []);

  const carregar = useCallback(
    () =>
      api<PedidoAdmin[]>("GET", "/pedidos")
        .then((nova) => {
          if (vistos.current) {
            const anteriores = vistos.current;
            const chegaram = nova.filter((p) => p.status === "novo" && !anteriores.has(p.id));
            if (chegaram.length > 0) {
              setAviso(
                `${String(chegaram.length)} pedido(s) novo(s): ${chegaram.map((p) => p.codigo).join(", ")}.`,
              );
              if (som) bipar(som);
            }
          }
          vistos.current = new Set(nova.map((p) => p.id));
          setLista(nova);
          if (autoImprimir) {
            for (const pedido of nova) {
              if (pedido.impressoEm === null && pedido.status !== "cancelado") {
                void reservarEImprimir(pedido, false);
              }
            }
          }
        })
        .catch((erro: unknown) => {
          setAviso(erro instanceof ErroApi ? erro.message : "Sem conexão com o sistema.");
        }),
    [autoImprimir, som, reservarEImprimir],
  );

  useEffect(() => {
    void carregar();
    const tempo = window.setInterval(() => {
      // Tela escondida ou esquecida em outra aba: não fica puxando dados de cliente à toa.
      if (document.visibilityState === "visible") void carregar();
    }, INTERVALO_MS);
    return () => {
      window.clearInterval(tempo);
    };
  }, [carregar]);

  // Imprime um de cada vez: renderiza a comanda e chama a impressão do navegador.
  const atual = fila[0] ?? null;
  useEffect(() => {
    if (!atual) return;
    window.print();
    const tempo = window.setTimeout(() => {
      setFila((resto) => resto.slice(1));
    }, 300);
    return () => {
      window.clearTimeout(tempo);
    };
  }, [atual]);

  async function mudar(pedido: PedidoAdmin, para: StatusPedido) {
    if (para === "cancelado" && !window.confirm(`Cancelar o pedido ${pedido.codigo}?`)) return;
    try {
      await api("PATCH", `/pedidos/${String(pedido.id)}/status`, { de: pedido.status, para });
    } catch (erro) {
      setAviso(erro instanceof ErroApi ? erro.message : "Não foi possível mudar o status.");
    }
    await carregar();
    document.getElementById("titulo-cozinha")?.focus();
  }

  return (
    <>
      <section className="cozinha nao-imprimir" aria-labelledby="titulo-cozinha">
        <div className="pagina__topo">
          <h2 id="titulo-cozinha" tabIndex={-1}>
            Cozinha
          </h2>
          <div className="cozinha__controles">
            <label className="interruptor">
              <input
                type="checkbox"
                checked={autoImprimir}
                onChange={(e) => {
                  setAutoImprimir(e.target.checked);
                  gravarLocal(CHAVE_AUTO, e.target.checked ? "1" : "0");
                }}
              />
              <span>Imprimir automaticamente neste computador</span>
            </label>
            <label htmlFor={`${id}-papel`}>Papel</label>
            <select
              id={`${id}-papel`}
              value={largura}
              onChange={(e) => {
                const valor = e.target.value === "58" ? 58 : 80;
                setLargura(valor);
                gravarLocal(CHAVE_PAPEL, String(valor));
              }}
            >
              <option value={80}>80 mm</option>
              <option value={58}>58 mm</option>
            </select>
            <button
              type="button"
              className="botao botao--leve"
              aria-pressed={som !== null}
              onClick={() => {
                if (som) {
                  void som.close();
                  setSom(null);
                  return;
                }
                const novo = new AudioContext();
                bipar(novo);
                setSom(novo);
              }}
            >
              {som ? "Som ligado" : "Ativar som"}
            </button>
          </div>
        </div>
        <p className="aviso-status" role="status">
          {aviso}
        </p>

        <div className="cozinha__colunas">
          {COLUNAS.map((status) => {
            const daColuna = lista.filter((p) => p.status === status);
            return (
              <section key={status} className="cozinha__coluna" aria-label={ROTULO_STATUS[status]}>
                <h3>
                  {ROTULO_STATUS[status]} <span>{daColuna.length}</span>
                </h3>
                {daColuna.length === 0 && <p className="vazio">Nada aqui.</p>}
                <ul>
                  {daColuna.map((pedido) => (
                    <li key={pedido.id} className={`pedido pedido--${pedido.status}`}>
                      <div className="pedido__cabeca">
                        <strong className="pedido__codigo">{pedido.codigo}</strong>
                        <span className="pedido__tipo">
                          {pedido.tipo === "mesa"
                            ? `Mesa ${String(pedido.mesaNumero ?? "")}`
                            : pedido.tipo === "entrega"
                              ? "Entrega"
                              : "Retirada"}
                        </span>
                        <time dateTime={pedido.criadoEm}>
                          {new Date(pedido.criadoEm).toLocaleTimeString("pt-BR", {
                            timeStyle: "short",
                          })}
                        </time>
                      </div>
                      <ul className="pedido__itens pedido__itens--grande">
                        {pedido.itens.map((item, indice) => (
                          <li key={indice}>
                            <strong>{item.quantidade}x</strong> {item.nome}
                            {item.opcoes.length > 0 && (
                              <span className="pedido__opcoes">
                                {" "}
                                · {item.opcoes.map((o) => o.nome).join(", ")}
                              </span>
                            )}
                            {item.observacao && (
                              <span className="pedido__obs">Obs.: {item.observacao}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                      {pedido.dataDesejada && (
                        <p className="pedido__obs">Para: {pedido.dataDesejada}</p>
                      )}
                      <div className="pedido__acoes">
                        {TRANSICOES[pedido.status].map((para) => (
                          <button
                            key={para}
                            type="button"
                            className={
                              para === "cancelado" ? "botao botao--leve botao--perigo" : "botao"
                            }
                            onClick={() => {
                              void mudar(pedido, para);
                            }}
                          >
                            {ACAO[para]}
                            <span className="oculto"> pedido {pedido.codigo}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className="botao botao--leve"
                          onClick={() => {
                            void reservarEImprimir(pedido, pedido.impressoEm !== null);
                          }}
                        >
                          {pedido.impressoEm ? "Reimprimir" : "Imprimir"}
                          <span className="oculto"> pedido {pedido.codigo}</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </section>

      <div className="comanda-area">
        {atual && (
          <Comanda pedido={atual.pedido} largura={largura} reimpressao={atual.reimpressao} />
        )}
      </div>
    </>
  );
}
