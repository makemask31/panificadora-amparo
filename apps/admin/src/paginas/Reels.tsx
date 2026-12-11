import type { ProdutoAdmin, ReelAdmin, ReelAdminEntrada } from "@amparo/shared";
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from "react";
import { ErroApi, api, enviarArquivo } from "../lib/api";

const mensagem = (erro: unknown) => (erro instanceof ErroApi ? erro.message : "Algo deu errado.");

interface Arquivos {
  video: string | null;
  poster: string | null;
  legenda: string | null;
}

/** "Direto do forno": vídeos verticais, com capa e legenda (acessibilidade), ligados a um produto. */
export function Reels() {
  const [reels, setReels] = useState<ReelAdmin[] | null>(null);
  const [produtos, setProdutos] = useState<ProdutoAdmin[]>([]);
  const [titulo, setTitulo] = useState("");
  const [produtoId, setProdutoId] = useState("");
  const [arquivos, setArquivos] = useState<Arquivos>({ video: null, poster: null, legenda: null });
  const [enviando, setEnviando] = useState<keyof Arquivos | "salvar" | null>(null);
  const [aviso, setAviso] = useState("");
  const id = useId();

  const carregar = useCallback(
    () =>
      (async () => {
        const dados = await api<{ reels: ReelAdmin[]; produtos: ProdutoAdmin[] }>(
          "GET",
          "/catalogo",
        );
        setReels(dados.reels);
        setProdutos(dados.produtos);
      })().catch((erro: unknown) => {
        setAviso(mensagem(erro));
      }),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function subir(campo: keyof Arquivos, arquivo: File | undefined) {
    if (!arquivo) return;
    setEnviando(campo);
    setAviso("");
    try {
      const caminho = await enviarArquivo(arquivo);
      setArquivos((atual) => ({ ...atual, [campo]: caminho }));
      setAviso("Arquivo enviado.");
    } catch (erro) {
      setAviso(mensagem(erro));
    } finally {
      setEnviando(null);
    }
  }

  async function publicar(evento: SyntheticEvent) {
    evento.preventDefault();
    if (!arquivos.video || titulo.trim() === "") {
      setAviso("Envie o vídeo e escreva um título.");
      return;
    }
    if (
      !arquivos.legenda &&
      !window.confirm("Publicar sem legenda? Quem não ouve o vídeo fica sem entender a fala.")
    )
      return;
    const corpo: ReelAdminEntrada = {
      titulo,
      video: arquivos.video,
      poster: arquivos.poster,
      legenda: arquivos.legenda,
      produtoId: produtoId ? Number(produtoId) : null,
      ordem: reels?.length ?? 0,
      ativo: true,
    };
    setEnviando("salvar");
    try {
      await api("POST", "/reels", corpo);
      setTitulo("");
      setProdutoId("");
      setArquivos({ video: null, poster: null, legenda: null });
      setAviso("Vídeo publicado no cardápio.");
      await carregar();
    } catch (erro) {
      setAviso(mensagem(erro));
    } finally {
      setEnviando(null);
    }
  }

  const nomeProduto = (idProduto: number | null) =>
    produtos.find((p) => p.id === idProduto)?.nome ?? "Sem produto";

  return (
    <section aria-labelledby="titulo-reels">
      <div className="pagina__topo">
        <h2 id="titulo-reels" tabIndex={-1}>
          Direto do forno (vídeos)
        </h2>
      </div>

      <form
        className="formulario bloco"
        onSubmit={(e) => {
          void publicar(e);
        }}
      >
        <h3>Novo vídeo</h3>
        <label htmlFor={`${id}-titulo`}>Título</label>
        <input
          required
          id={`${id}-titulo`}
          maxLength={80}
          value={titulo}
          onChange={(e) => {
            setTitulo(e.target.value);
          }}
        />

        <label htmlFor={`${id}-video`}>
          Vídeo vertical <small>MP4 ou WEBM até 40 MB</small>
        </label>
        <input
          id={`${id}-video`}
          type="file"
          accept="video/mp4,video/webm"
          onChange={(e) => {
            void subir("video", e.target.files?.[0]);
          }}
        />
        {arquivos.video && <p className="dica">✓ Vídeo enviado</p>}

        <label htmlFor={`${id}-capa`}>
          Capa <small>opcional, foto WEBP/JPG/PNG</small>
        </label>
        <input
          id={`${id}-capa`}
          type="file"
          accept="image/webp,image/jpeg,image/png"
          onChange={(e) => {
            void subir("poster", e.target.files?.[0]);
          }}
        />
        {arquivos.poster && <p className="dica">✓ Capa enviada</p>}

        <label htmlFor={`${id}-legenda`}>
          Legenda <small>arquivo .vtt (recomendado)</small>
        </label>
        <input
          id={`${id}-legenda`}
          type="file"
          accept=".vtt,text/vtt"
          onChange={(e) => {
            void subir("legenda", e.target.files?.[0]);
          }}
        />
        {arquivos.legenda && <p className="dica">✓ Legenda enviada</p>}

        <label htmlFor={`${id}-produto`}>
          Produto do vídeo <small>botão “Pedir este”</small>
        </label>
        <select
          id={`${id}-produto`}
          value={produtoId}
          onChange={(e) => {
            setProdutoId(e.target.value);
          }}
        >
          <option value="">Nenhum</option>
          {produtos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>

        <button type="submit" className="botao" disabled={enviando !== null}>
          {enviando ? "Aguarde…" : "Publicar vídeo"}
        </button>
      </form>
      <p className="aviso-status" role="status">
        {aviso}
      </p>

      {reels?.length === 0 && (
        <p className="vazio">Nenhum vídeo: a seção “Direto do forno” fica escondida no cardápio.</p>
      )}
      <ul className="linhas">
        {reels?.map((reel) => (
          <li key={reel.id} className={`linha ${reel.ativo ? "" : "linha--pausada"}`}>
            <span className="linha__nome">
              {reel.titulo}
              {!reel.legenda && <span className="selo selo--novo">Sem legenda</span>}
            </span>
            <span>{nomeProduto(reel.produtoId)}</span>
            <label className="interruptor">
              <input
                type="checkbox"
                checked={reel.ativo}
                onChange={() => {
                  void api("PATCH", `/reels/${String(reel.id)}`, { ativo: !reel.ativo })
                    .then(() => carregar())
                    .catch((erro: unknown) => {
                      setAviso(mensagem(erro));
                    });
                }}
              />
              <span>
                No cardápio<span className="oculto"> {reel.titulo}</span>
              </span>
            </label>
            <button
              type="button"
              className="botao botao--leve botao--perigo"
              onClick={() => {
                if (
                  !window.confirm(`Excluir o vídeo "${reel.titulo}"? O arquivo também é apagado.`)
                )
                  return;
                void api("DELETE", `/reels/${String(reel.id)}`)
                  .then(() => {
                    setAviso("Vídeo excluído.");
                    document.getElementById("titulo-reels")?.focus();
                    return carregar();
                  })
                  .catch((erro: unknown) => {
                    setAviso(mensagem(erro));
                  });
              }}
            >
              Excluir<span className="oculto"> {reel.titulo}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
