import { useEffect, useState } from "react";
import { Gaveta } from "../../components/Gaveta";
import { MENSAGEM_PADEIRO, linkWhatsAppOuNulo } from "../../lib/mensagem";
import { PadeiroSvg } from "./PadeiroSvg";

interface Props {
  whatsapp: string | null;
  /** Mostra o balão "Posso ajudar?" por alguns segundos (depois da abertura). */
  convidar: boolean;
  comSacola: boolean;
}

/** O padeiro da casa: entra caminhando, para no canto e leva ao atendimento humano. */
export function Padeiro({ whatsapp, convidar, comSacola }: Props) {
  const [aberto, setAberto] = useState(false);
  const [chegou, setChegou] = useState(false);
  const [conviteExpirou, setConviteExpirou] = useState(false);
  const [dispensado, setDispensado] = useState(false);
  const balao = convidar && !conviteExpirou && !dispensado;
  const link = whatsapp ? linkWhatsAppOuNulo(whatsapp, MENSAGEM_PADEIRO) : null;

  useEffect(() => {
    const tempo = window.setTimeout(() => {
      setChegou(true);
    }, 2200);
    return () => {
      window.clearTimeout(tempo);
    };
  }, []);

  useEffect(() => {
    if (!convidar) return;
    const tempo = window.setTimeout(() => {
      setConviteExpirou(true);
    }, 3800);
    return () => {
      window.clearTimeout(tempo);
    };
  }, [convidar]);

  return (
    <>
      <div className={`padeiro ${comSacola ? "padeiro--com-sacola" : ""}`}>
        <p className={`padeiro__balao ${balao ? "padeiro__balao--on" : ""}`} aria-hidden="true">
          Posso ajudar?
        </p>
        <button
          type="button"
          className={`padeiro__botao ${chegou ? "" : "padeiro__botao--chegando"}`}
          aria-label="Falar com a Panificadora Amparo"
          onClick={() => {
            setDispensado(true);
            setAberto(true);
          }}
        >
          <PadeiroSvg pose={chegou ? "parado" : "andando"} />
        </button>
      </div>

      <Gaveta
        aberta={aberto}
        aoFechar={() => {
          setAberto(false);
        }}
        titulo="Posso ajudar?"
        rodape={
          link ? (
            <a
              className="botao-principal botao-principal--valor"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Falar com a padaria</span>
              <span aria-hidden="true">→</span>
            </a>
          ) : (
            <button type="button" className="botao-principal" disabled>
              WhatsApp a configurar
            </button>
          )
        }
      >
        <div className="padeiro__conversa">
          <div className="padeiro__retrato">
            <PadeiroSvg pose="acenando" />
          </div>
          <p className="padeiro__chamada">É só chamar!</p>
        </div>
        <p className="ficha__descricao">
          Dúvidas sobre produtos, tamanhos ou encomendas? Atendimento humano, direto no WhatsApp da
          Panificadora Amparo.
        </p>
        {!whatsapp && (
          <p className="dica">
            O número oficial do WhatsApp ainda vai ser configurado pela padaria.
          </p>
        )}
      </Gaveta>
    </>
  );
}
