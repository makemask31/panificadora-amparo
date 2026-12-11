import type { Reel } from "@amparo/shared";
import { useEffect, useRef, useState } from "react";
import { Gaveta } from "../../components/Gaveta";
import { IconePausa, IconePlay, IconeSom } from "../../components/Icones";

const reduzMovimento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Faixa de miniaturas "Direto do forno" (só aparece quando a padaria publicar vídeos). */
export function FaixaReels({
  reels,
  aoAbrir,
}: {
  reels: Reel[];
  aoAbrir: (indice: number) => void;
}) {
  if (reels.length === 0) return null;
  return (
    <div className="reels">
      <h3 className="reels__titulo">
        Direto do
        <br />
        forno<i>.</i>
      </h3>
      <p className="reels__sub">Vídeos reais da casa</p>
      <ul className="reels__faixa">
        {reels.map((reel, indice) => (
          <li key={reel.id}>
            <button
              type="button"
              className="reels__miniatura"
              onClick={() => {
                aoAbrir(indice);
              }}
              aria-label={`Ver vídeo: ${reel.titulo}`}
            >
              {reel.poster && <img src={reel.poster} alt="" loading="lazy" decoding="async" />}
              <IconePlay />
              <span aria-hidden="true">{reel.titulo}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface FeedProps {
  inicio: number | null;
  reels: Reel[];
  aoFechar: () => void;
  aoPedir: (produtoId: number) => void;
}

/** Feed vertical em tela cheia: toca o vídeo visível e pausa os outros. */
export function FeedReels({ inicio, reels, aoFechar, aoPedir }: FeedProps) {
  const aberto = inicio !== null;
  const feed = useRef<HTMLDivElement>(null);
  const [somLigado, setSomLigado] = useState(false);
  const [pausado, setPausado] = useState(false);
  const autoplay = !reduzMovimento();

  useEffect(() => {
    const raiz = feed.current;
    if (!aberto || !raiz) return;
    raiz
      .querySelector<HTMLElement>(`[data-indice="${String(inicio)}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [aberto, inicio]);

  useEffect(() => {
    const raiz = feed.current;
    if (!aberto || !raiz) return;
    const videos = [...raiz.querySelectorAll("video")];
    if (!autoplay || pausado) {
      videos.forEach((video) => {
        video.pause();
      });
      return;
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          const video = entrada.target.querySelector("video");
          if (!video) continue;
          if (entrada.isIntersecting) void video.play().catch(() => undefined);
          else video.pause();
        }
      },
      { root: raiz, threshold: 0.6 },
    );
    raiz.querySelectorAll(".reel").forEach((el) => {
      observador.observe(el);
    });
    return () => {
      observador.disconnect();
      videos.forEach((video) => {
        video.pause();
      });
    };
  }, [aberto, autoplay, pausado]);

  return (
    <Gaveta aberta={aberto} aoFechar={aoFechar} titulo="Direto do forno" tela="cheia">
      <div ref={feed} className="feed">
        {reels.map((reel, indice) => (
          <article key={reel.id} className="reel" data-indice={indice} aria-label={reel.titulo}>
            {/* Sem legenda cadastrada o painel avisa; o título fica visível ao lado. */}
            {/* eslint-disable-next-line jsx-a11y/media-has-caption -- a faixa <track> entra quando há legenda */}
            <video
              src={reel.video}
              poster={reel.poster ?? undefined}
              muted={!somLigado}
              loop
              playsInline
              preload="metadata"
              controls={!autoplay}
            >
              {reel.legenda && (
                <track
                  kind="captions"
                  src={reel.legenda}
                  srcLang="pt-BR"
                  label="Português"
                  default
                />
              )}
            </video>
            <div className="reel__info">
              <p className="reel__contador">
                Direto do forno · {indice + 1}/{reels.length}
              </p>
              <p className="reel__titulo">{reel.titulo}</p>
              {reel.produtoId !== null && (
                <button
                  type="button"
                  className="reel__pedir"
                  onClick={() => {
                    if (reel.produtoId !== null) aoPedir(reel.produtoId);
                  }}
                >
                  Pedir este
                </button>
              )}
            </div>
            {autoplay && (
              <div className="reel__controles">
                <button
                  type="button"
                  className="reel__controle"
                  aria-pressed={pausado}
                  aria-label="Pausar vídeos"
                  onClick={() => {
                    setPausado((p) => !p);
                  }}
                >
                  {pausado ? <IconePlay /> : <IconePausa />}
                </button>
                <button
                  type="button"
                  className="reel__controle"
                  aria-pressed={somLigado}
                  aria-label="Som"
                  onClick={() => {
                    setSomLigado((ligado) => !ligado);
                  }}
                >
                  <IconeSom ligado={somLigado} />
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
    </Gaveta>
  );
}
