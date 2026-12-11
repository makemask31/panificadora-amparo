import { ACAO_TURNSTILE } from "@amparo/shared";
import { useEffect, useRef } from "react";

interface OpcoesTurnstile {
  sitekey: string;
  action: string;
  language: string;
  appearance: "always" | "execute" | "interaction-only";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
}

declare global {
  interface Window {
    turnstile?: {
      render: (elemento: HTMLElement, opcoes: OpcoesTurnstile) => string;
      remove: (id: string) => void;
    };
  }
}

let carregamento: Promise<void> | null = null;

/** Carrega o script do Turnstile uma vez só, e só quando a finalização abre. */
function carregarScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  carregamento ??= new Promise<void>((ok, falha) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      ok();
    };
    script.onerror = () => {
      carregamento = null;
      falha(new Error("Falha ao carregar o Turnstile"));
    };
    document.head.appendChild(script);
  });
  return carregamento;
}

interface Props {
  siteKey: string;
  aoToken: (token: string | null) => void;
  /** Mudar a versão recria o widget (cada token vale para um envio só). */
  versao: number;
}

/**
 * Verificação anti-robô da Cloudflare. Na maioria das vezes não aparece nada
 * ("interaction-only"); só pede um clique quando desconfia.
 */
export function Turnstile({ siteKey, aoToken, versao }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ativo = true;
    let id: string | undefined;
    carregarScript()
      .then(() => {
        if (!ativo || !ref.current || !window.turnstile) return;
        id = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          action: ACAO_TURNSTILE,
          language: "pt-br",
          appearance: "interaction-only",
          callback: (token) => {
            aoToken(token);
          },
          "expired-callback": () => {
            aoToken(null);
          },
          "error-callback": () => {
            aoToken(null);
          },
        });
      })
      .catch(() => {
        aoToken(null);
      });
    return () => {
      ativo = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [siteKey, versao, aoToken]);

  return <div ref={ref} className="turnstile" />;
}
