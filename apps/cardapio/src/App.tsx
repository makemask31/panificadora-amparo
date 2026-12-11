import { TOKEN_MESA, type Cardapio, type Produto } from "@amparo/shared";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { Aviso, type AvisoAtual } from "./components/Aviso";
import { Abertura } from "./features/menu/Abertura";
import { Cabecalho } from "./features/menu/Cabecalho";
import { Categoria } from "./features/menu/Categoria";
import { Chips } from "./features/menu/Chips";
import { Padeiro } from "./features/padeiro/Padeiro";
import { BarraSacola } from "./features/pedido/BarraSacola";
import { FichaProduto } from "./features/pedido/FichaProduto";
import { GavetaPedido, type MesaAtual } from "./features/pedido/GavetaPedido";
import { GavetaSacola } from "./features/pedido/GavetaSacola";
import { FaixaReels, FeedReels } from "./features/reels/Reels";
import { buscarCardapio, buscarMesa } from "./lib/api";
import {
  carregarSacolaSalva,
  montarLinhas,
  motivoRecusa,
  reduzirSacola,
  resumir,
  salvarSacola,
} from "./lib/sacola";

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "pronto"; cardapio: Cardapio };
type GavetaAberta = "sacola" | "pedido" | null;

const CHAVE_ABERTURA = "amparo:abertura:v1";
const CHAVE_MESA = "amparo:mesa:v1";

function lerArmazenado(chave: string): string | null {
  try {
    return sessionStorage.getItem(chave);
  } catch {
    return null;
  }
}

function gravarArmazenado(chave: string, valor: string | null): void {
  try {
    if (valor === null) sessionStorage.removeItem(chave);
    else sessionStorage.setItem(chave, valor);
  } catch {
    // sem armazenamento: o modo mesa só não sobrevive ao recarregar
  }
}

function aberturaJaVista(): boolean {
  try {
    return sessionStorage.getItem(CHAVE_ABERTURA) === "1";
  } catch {
    return false;
  }
}

const reduzMovimento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [tentativa, setTentativa] = useState(0);
  const [abertura, setAbertura] = useState(() => !aberturaJaVista());
  const [convidar, setConvidar] = useState(false);
  const [itens, despachar] = useReducer(reduzirSacola, undefined, carregarSacolaSalva);
  const [produtoAberto, setProdutoAberto] = useState<Produto | null>(null);
  const [gaveta, setGaveta] = useState<GavetaAberta>(null);
  const [reelInicio, setReelInicio] = useState<number | null>(null);
  const [aviso, setAviso] = useState<AvisoAtual | null>(null);
  const [ativa, setAtiva] = useState<string | null>(null);
  const [mesa, setMesa] = useState<MesaAtual | null>(null);
  const [mesaInvalida, setMesaInvalida] = useState(false);

  // QR Code da mesa: /mesa/<token>. O token sai da barra de endereço (não vai junto se o link
  // for compartilhado) e fica só nesta aba; a API confirma se a mesa existe e está ativa.
  useEffect(() => {
    const daUrl = /^\/mesa\/([0-9a-f]{32})\/?$/.exec(window.location.pathname)?.[1] ?? null;
    if (daUrl) window.history.replaceState(null, "", "/");
    const token = daUrl ?? lerArmazenado(CHAVE_MESA);
    if (!token || !TOKEN_MESA.test(token)) return;
    const controle = new AbortController();
    buscarMesa(token, controle.signal)
      .then((encontrada) => {
        if (encontrada) {
          setMesa({ token, numero: encontrada.numero });
          gravarArmazenado(CHAVE_MESA, token);
        } else {
          setMesaInvalida(true);
          gravarArmazenado(CHAVE_MESA, null);
        }
      })
      .catch(() => undefined);
    return () => {
      controle.abort();
    };
  }, []);

  useEffect(() => {
    const controle = new AbortController();
    buscarCardapio(controle.signal)
      .then((cardapio) => {
        setEstado({ tipo: "pronto", cardapio });
      })
      .catch((erro: unknown) => {
        if (controle.signal.aborted) return;
        console.error("Falha ao carregar o cardápio", erro);
        setEstado({ tipo: "erro" });
      });
    return () => {
      controle.abort();
    };
  }, [tentativa]);

  useEffect(() => {
    salvarSacola(itens);
  }, [itens]);

  const cardapio = estado.tipo === "pronto" ? estado.cardapio : null;
  const categorias = useMemo(
    () => cardapio?.categorias.filter((categoria) => categoria.produtos.length > 0) ?? [],
    [cardapio],
  );
  // Índices do cardápio numa passada só: produto por id e nome da categoria de cada produto.
  const { produtos, nomeCategoria } = useMemo(() => {
    const porId = new Map<number, Produto>();
    const categoriaDe = new Map<number, string>();
    for (const categoria of categorias) {
      for (const produto of categoria.produtos) {
        porId.set(produto.id, produto);
        categoriaDe.set(produto.id, categoria.nome);
      }
    }
    return { produtos: porId, nomeCategoria: categoriaDe };
  }, [categorias]);
  const linhas = useMemo(() => montarLinhas(itens, produtos), [itens, produtos]);
  const { quantidade, total } = resumir(linhas);
  const totalItens = produtos.size;

  // Chip ativo acompanha a rolagem.
  useEffect(() => {
    if (categorias.length === 0) return;
    let quadro = 0;
    const aoRolar = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        let atual = categorias[0]?.slug ?? null;
        for (const categoria of categorias) {
          const secao = document.getElementById(categoria.slug);
          if (secao && secao.getBoundingClientRect().top <= 150) atual = categoria.slug;
        }
        setAtiva(atual);
      });
    };
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("scroll", aoRolar);
    };
  }, [categorias]);

  const irPara = useCallback((slug: string) => {
    const secao = document.getElementById(slug);
    secao?.scrollIntoView({ behavior: reduzMovimento() ? "auto" : "smooth", block: "start" });
    // O próximo Tab continua a partir da categoria escolhida (não volta para os chips).
    secao?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, []);

  const entrar = useCallback(() => {
    try {
      sessionStorage.setItem(CHAVE_ABERTURA, "1");
    } catch {
      // sem armazenamento: a abertura só volta a aparecer ao recarregar
    }
    setAbertura(false);
    setConvidar(true);
  }, []);

  // A abertura some da tela: o foco vai para o cardápio, não para o topo vazio da página.
  useEffect(() => {
    if (!abertura && convidar) {
      document.getElementById("cardapio")?.focus({ preventScroll: true });
    }
  }, [abertura, convidar]);

  const fecharAviso = useCallback(() => {
    setAviso(null);
  }, []);

  const destaques = categorias.find((c) => c.exibicao === "carrossel");

  return (
    <div className="app">
      <a className="pular" href="#cardapio">
        Pular para o cardápio
      </a>
      <Cabecalho
        quantidade={quantidade}
        mesaNumero={mesa?.numero ?? null}
        aoAbrirSacola={() => {
          setGaveta("sacola");
        }}
      />
      {categorias.length > 0 && <Chips categorias={categorias} ativa={ativa} aoEscolher={irPara} />}

      <main id="cardapio" tabIndex={-1}>
        <div className="hero">
          <p className="hero__titulo" aria-hidden="true">
            Pães<i>.</i> Bolos<i>.</i>
            <br />
            Doces<i>.</i>
          </p>
          <p className="hero__sub">
            Cardápio digital{totalItens > 0 && ` · ${String(totalItens)} itens`}
          </p>
        </div>

        {mesaInvalida && (
          <div className="estado estado--aviso" role="status">
            <p>
              Este QR Code de mesa não está ativo. Você ainda pode ver o cardápio e pedir para
              retirar; para pedir na mesa, chame um atendente.
            </p>
            <button
              type="button"
              className="link-botao"
              onClick={() => {
                setMesaInvalida(false);
              }}
            >
              Entendi
            </button>
          </div>
        )}

        {estado.tipo === "carregando" && (
          <div className="esqueleto">
            <p className="oculto" role="status">
              Carregando o cardápio…
            </p>
            {[0, 1, 2, 3].map((n) => (
              <span key={n} className="esqueleto__item" aria-hidden="true" />
            ))}
          </div>
        )}

        {estado.tipo === "erro" && (
          <div className="estado" role="alert">
            <p>Não foi possível carregar o cardápio agora.</p>
            <button
              type="button"
              className="botao-principal botao-principal--claro"
              onClick={() => {
                setEstado({ tipo: "carregando" });
                setTentativa((n) => n + 1);
              }}
            >
              Tentar de novo
            </button>
          </div>
        )}

        {estado.tipo === "pronto" && categorias.length === 0 && (
          <div className="estado">
            <p>O cardápio está sendo atualizado. Volte daqui a pouco!</p>
          </div>
        )}

        {categorias.map((categoria) => (
          <Categoria
            key={categoria.id}
            categoria={categoria}
            aoAbrirProduto={setProdutoAberto}
            extra={
              categoria === destaques && cardapio ? (
                <FaixaReels reels={cardapio.reels} aoAbrir={setReelInicio} />
              ) : undefined
            }
          />
        ))}
      </main>

      <footer className="rodape">
        <p>
          <strong>Developed by STS — Scalari Tech System</strong>
          <br />
          Onde tudo se conecta.
        </p>
      </footer>

      <div className="camada-fixa">
        <BarraSacola
          quantidade={quantidade}
          total={total}
          aoAbrir={() => {
            setGaveta("sacola");
          }}
        />
        <Padeiro
          whatsapp={cardapio?.loja.whatsapp ?? null}
          convidar={convidar && quantidade === 0}
          comSacola={quantidade > 0}
        />
      </div>

      <FichaProduto
        produto={produtoAberto}
        nomeCategoria={produtoAberto ? (nomeCategoria.get(produtoAberto.id) ?? "") : ""}
        aoFechar={() => {
          setProdutoAberto(null);
        }}
        aoAdicionar={(dados) => {
          const motivo = motivoRecusa(itens, dados);
          if (motivo) return motivo;
          despachar({ tipo: "adicionar", ...dados });
          setProdutoAberto(null);
          setAviso({ id: Date.now(), texto: "Adicionado à sacola" });
          return null;
        }}
      />
      <GavetaSacola
        aberta={gaveta === "sacola"}
        linhas={linhas}
        aoFechar={() => {
          setGaveta(null);
        }}
        aoAlterar={(chave, delta) => {
          despachar({ tipo: "alterar", chave, delta });
        }}
        aoFinalizar={() => {
          setGaveta("pedido");
        }}
      />
      {cardapio && (
        <GavetaPedido
          aberta={gaveta === "pedido"}
          linhas={linhas}
          loja={cardapio.loja}
          zonas={cardapio.zonasEntrega}
          mesa={mesa}
          aoFechar={() => {
            setGaveta(null);
          }}
          aoConcluir={() => {
            despachar({ tipo: "limpar" });
          }}
          aoSairDaMesa={() => {
            setMesa(null);
            gravarArmazenado(CHAVE_MESA, null);
          }}
        />
      )}
      <FeedReels
        inicio={reelInicio}
        reels={cardapio?.reels ?? []}
        aoFechar={() => {
          setReelInicio(null);
        }}
        aoPedir={(produtoId) => {
          setReelInicio(null);
          // Abre a ficha só depois que o feed fechou, para o foco voltar ao lugar certo depois.
          requestAnimationFrame(() => {
            setProdutoAberto(produtos.get(produtoId) ?? null);
          });
        }}
      />
      <Aviso aviso={aviso} aoSumir={fecharAviso} />
      {abertura && <Abertura aoEntrar={entrar} />}
    </div>
  );
}
