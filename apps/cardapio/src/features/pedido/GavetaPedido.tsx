import {
  LIMITES_PEDIDO,
  formatarPreco,
  type Conta,
  type Loja,
  type PedidoResposta,
  type ZonaEntrega,
} from "@amparo/shared";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Gaveta } from "../../components/Gaveta";
import { Turnstile } from "../../components/Turnstile";
import { ErroEnvio, enviarPedido } from "../../lib/api";
import { telefoneLegivel } from "../../lib/conta";
import {
  linkWhatsAppOuNulo,
  montarAvisoWhatsApp,
  montarEntrada,
  validarEntrada,
  type CampoComErro,
  type DadosPedido,
  type ErrosPedido,
} from "../../lib/mensagem";
import { resumir, type LinhaSacola } from "../../lib/sacola";
import { aConfirmar } from "./GavetaSacola";

export interface MesaAtual {
  token: string;
  numero: number;
}

interface Props {
  aberta: boolean;
  linhas: LinhaSacola[];
  loja: Loja;
  zonas: ZonaEntrega[];
  mesa: MesaAtual | null;
  /** Cliente logado: nome, telefone e endereços salvos já preenchem o pedido. */
  conta: Conta | null;
  aoAbrirConta: () => void;
  aoFechar: () => void;
  aoConcluir: () => void;
  aoSairDaMesa: () => void;
}

interface Concluido {
  pedido: PedidoResposta;
  aviso: string;
}

const ORDEM_CAMPOS: CampoComErro[] = ["nome", "telefone", "zonaId", "endereco"];

/**
 * Finalização: grava o pedido no sistema (cozinha/painel) e mostra o código.
 * Os dados pessoais vão só para a API da padaria; nada fica salvo no aparelho.
 */
export function GavetaPedido({
  aberta,
  linhas,
  loja,
  zonas,
  mesa,
  conta,
  aoAbrirConta,
  aoFechar,
  aoConcluir,
  aoSairDaMesa,
}: Props) {
  const [dados, setDados] = useState<DadosPedido>({
    nome: conta?.cliente.nome ?? "",
    telefone: telefoneLegivel(conta?.cliente.telefone ?? null),
    tipo: "retirada",
    zonaId: null,
    endereco: "",
    referencia: "",
    quando: "",
  });
  const [erros, setErros] = useState<ErrosPedido>({});
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [concluido, setConcluido] = useState<Concluido | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [versaoTurnstile, setVersaoTurnstile] = useState(0);
  const chave = useRef(crypto.randomUUID());
  const confirmacao = useRef<HTMLDivElement>(null);
  const ids = {
    nome: useId(),
    telefone: useId(),
    zonaId: useId(),
    endereco: useId(),
    referencia: useId(),
    quando: useId(),
    salvo: useId(),
  };
  const enderecosSalvos = conta?.enderecos ?? [];

  // Mudou a sacola: é outro pedido, outra chave de idempotência.
  useEffect(() => {
    chave.current = crypto.randomUUID();
  }, [linhas]);

  useEffect(() => {
    if (concluido) confirmacao.current?.focus();
  }, [concluido]);

  const aoToken = useCallback((novo: string | null) => {
    setToken(novo);
  }, []);

  const tipo = mesa ? "mesa" : dados.tipo;
  const entregaDisponivel = zonas.length > 0;
  const zona = zonas.find((z) => z.id === dados.zonaId) ?? null;
  const { total: subtotal } = resumir(linhas);
  const taxa = tipo === "entrega" ? (zona?.taxaCentavos ?? 0) : 0;
  const total = subtotal === null ? null : subtotal + taxa;
  const minimo = loja.pedidoMinimoCentavos;
  const abaixoDoMinimo =
    tipo === "entrega" && subtotal !== null && minimo !== null && subtotal < minimo;
  const siteKey = loja.turnstileSiteKey;

  function mudar<K extends keyof DadosPedido>(campo: K, valor: DadosPedido[K]) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
    setErroEnvio(null);
    if (campo in erros) setErros((atual) => ({ ...atual, [campo]: undefined }));
  }

  function fechar() {
    if (concluido) {
      setConcluido(null);
      chave.current = crypto.randomUUID();
    }
    aoFechar();
  }

  async function enviar() {
    if (enviando) return;
    const entrada = montarEntrada(
      linhas,
      { ...dados, tipo },
      {
        chaveIdempotencia: chave.current,
        mesaToken: mesa?.token ?? null,
        turnstileToken: token ?? "",
      },
    );
    const encontrados = validarEntrada(entrada);
    setErros(encontrados);
    const primeiro = ORDEM_CAMPOS.find((campo) => encontrados[campo]);
    if (primeiro) {
      document.getElementById(ids[primeiro])?.focus();
      return;
    }
    if (siteKey && !token) {
      setErroEnvio("Aguarde a verificação de segurança terminar e toque em enviar de novo.");
      return;
    }

    setEnviando(true);
    setErroEnvio(null);
    try {
      const pedido = await enviarPedido(entrada, new AbortController().signal);
      setConcluido({
        pedido,
        aviso: montarAvisoWhatsApp(linhas, dados, pedido, zona?.bairro ?? null),
      });
      aoConcluir();
    } catch (erro) {
      setErroEnvio(
        erro instanceof ErroEnvio
          ? erro.mensagemCliente
          : "Não foi possível enviar o pedido. Tente de novo.",
      );
    } finally {
      setEnviando(false);
      // Cada token do Turnstile vale para um envio: pede outro.
      setToken(null);
      setVersaoTurnstile((v) => v + 1);
    }
  }

  if (concluido) {
    const { pedido, aviso } = concluido;
    const link = loja.whatsapp ? linkWhatsAppOuNulo(loja.whatsapp, aviso) : null;
    return (
      <Gaveta
        aberta={aberta}
        aoFechar={fechar}
        titulo="Pedido recebido!"
        rodape={
          <button type="button" className="botao-principal" onClick={fechar}>
            Voltar ao cardápio
          </button>
        }
      >
        <div className="concluido" ref={confirmacao} tabIndex={-1}>
          <p className="concluido__rotulo">Código do pedido</p>
          <p className="concluido__codigo">{pedido.codigo}</p>
          <p className="ficha__descricao">
            {pedido.tipo === "mesa"
              ? `Seu pedido já foi para a cozinha. É só aguardar na mesa ${String(pedido.mesaNumero ?? "")}.`
              : "A Panificadora Amparo vai confirmar valores e prazo pelo telefone que você informou."}
          </p>
          {conta && (
            <button
              type="button"
              className="link-botao concluido__conta"
              onClick={() => {
                setConcluido(null);
                chave.current = crypto.randomUUID();
                aoAbrirConta();
              }}
            >
              Acompanhar o pedido em Minha conta
            </button>
          )}
          <dl className="totais">
            {pedido.taxaEntregaCentavos > 0 && (
              <div>
                <dt>Taxa de entrega</dt>
                <dd>{formatarPreco(pedido.taxaEntregaCentavos)}</dd>
              </div>
            )}
            <div className="totais__final">
              <dt>
                Total
                <small>Valor confirmado pela padaria</small>
              </dt>
              <dd>{aConfirmar(pedido.totalCentavos)}</dd>
            </div>
          </dl>
          {link && (
            <a
              className="botao-principal botao-principal--claro concluido__whatsapp"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
            >
              Avisar pelo WhatsApp
              <span className="oculto"> (abre o aplicativo do WhatsApp)</span>
            </a>
          )}
        </div>
      </Gaveta>
    );
  }

  const campo = (nome: CampoComErro) => ({
    id: ids[nome],
    "aria-invalid": erros[nome] ? true : undefined,
    "aria-describedby": erros[nome] ? `${ids[nome]}-erro` : undefined,
  });
  const erroDe = (nome: CampoComErro) =>
    erros[nome] && (
      <p id={`${ids[nome]}-erro`} className="campo__erro" role="alert">
        {erros[nome]}
      </p>
    );

  return (
    <Gaveta
      aberta={aberta}
      aoFechar={fechar}
      titulo="Finalize seu pedido"
      rodape={
        <button
          type="submit"
          form="form-pedido"
          className="botao-principal botao-principal--valor"
          disabled={enviando || abaixoDoMinimo || linhas.length === 0}
        >
          <span>{enviando ? "Enviando…" : "Enviar pedido"}</span>
          <span>{aConfirmar(total)}</span>
        </button>
      }
    >
      <form
        id="form-pedido"
        className="pedido"
        noValidate
        aria-busy={enviando}
        onSubmit={(evento) => {
          evento.preventDefault();
          void enviar();
        }}
      >
        {mesa ? (
          <div className="mesa-aviso">
            <p>
              Pedido para a <strong>mesa {mesa.numero}</strong>. Vai direto para a cozinha.
            </p>
            <button type="button" className="link-botao" onClick={aoSairDaMesa}>
              Não estou nesta mesa
            </button>
          </div>
        ) : (
          <fieldset className="segmentos">
            <legend className="campo__rotulo">Forma de recebimento</legend>
            <div className="opcoes opcoes--segmentos">
              <label className="opcao">
                <input
                  type="radio"
                  name="forma"
                  checked={dados.tipo === "retirada"}
                  onChange={() => {
                    mudar("tipo", "retirada");
                  }}
                />
                <span>Retirada</span>
              </label>
              <label className="opcao">
                <input
                  type="radio"
                  name="forma"
                  checked={dados.tipo === "entrega"}
                  disabled={!entregaDisponivel}
                  onChange={() => {
                    mudar("tipo", "entrega");
                  }}
                />
                <span>Entrega</span>
              </label>
            </div>
            {!entregaDisponivel && (
              <p className="dica">Entrega: a padaria ainda vai cadastrar os bairros atendidos.</p>
            )}
          </fieldset>
        )}

        <label className="campo__rotulo" htmlFor={ids.nome}>
          Nome {tipo === "mesa" && <small>opcional</small>}
        </label>
        <input
          {...campo("nome")}
          className="campo"
          type="text"
          autoComplete="name"
          maxLength={LIMITES_PEDIDO.nome}
          value={dados.nome}
          onChange={(e) => {
            mudar("nome", e.target.value);
          }}
        />
        {erroDe("nome")}

        {tipo !== "mesa" && (
          <>
            <label className="campo__rotulo" htmlFor={ids.telefone}>
              Telefone com DDD
            </label>
            <input
              {...campo("telefone")}
              className="campo"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              maxLength={LIMITES_PEDIDO.telefone}
              placeholder="(19) 99999-9999"
              value={dados.telefone}
              onChange={(e) => {
                mudar("telefone", e.target.value);
              }}
            />
            {erroDe("telefone")}
          </>
        )}

        {tipo === "entrega" && (
          <>
            {enderecosSalvos.length > 0 && (
              <>
                <label className="campo__rotulo" htmlFor={ids.salvo}>
                  Endereço salvo <small>opcional</small>
                </label>
                <select
                  id={ids.salvo}
                  className="campo"
                  defaultValue=""
                  onChange={(e) => {
                    const escolhido = enderecosSalvos.find((s) => s.id === Number(e.target.value));
                    if (!escolhido) return;
                    const zonaExiste = zonas.some((z) => z.id === escolhido.zonaId);
                    setDados((atual) => ({
                      ...atual,
                      zonaId: zonaExiste ? escolhido.zonaId : null,
                      endereco: escolhido.endereco,
                      referencia: escolhido.referencia ?? "",
                    }));
                    setErros((atual) => {
                      const resto = { ...atual };
                      delete resto.zonaId;
                      delete resto.endereco;
                      return resto;
                    });
                  }}
                >
                  <option value="">Escolher um endereço salvo</option>
                  {enderecosSalvos.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.apelido} · {s.endereco}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label className="campo__rotulo" htmlFor={ids.zonaId}>
              Bairro
            </label>
            <select
              {...campo("zonaId")}
              className="campo"
              value={dados.zonaId ?? ""}
              onChange={(e) => {
                mudar("zonaId", e.target.value ? Number(e.target.value) : null);
              }}
            >
              <option value="">Escolha o bairro</option>
              {zonas.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.bairro} · taxa {formatarPreco(z.taxaCentavos)}
                </option>
              ))}
            </select>
            {erroDe("zonaId")}

            <label className="campo__rotulo" htmlFor={ids.endereco}>
              Endereço
            </label>
            <input
              {...campo("endereco")}
              className="campo"
              type="text"
              autoComplete="street-address"
              maxLength={LIMITES_PEDIDO.endereco}
              placeholder="Rua, número e complemento"
              value={dados.endereco}
              onChange={(e) => {
                mudar("endereco", e.target.value);
              }}
            />
            {erroDe("endereco")}

            <label className="campo__rotulo" htmlFor={ids.referencia}>
              Referência <small>opcional</small>
            </label>
            <input
              id={ids.referencia}
              className="campo"
              type="text"
              maxLength={LIMITES_PEDIDO.referencia}
              value={dados.referencia}
              onChange={(e) => {
                mudar("referencia", e.target.value);
              }}
            />
          </>
        )}

        {tipo !== "mesa" && (
          <>
            <label className="campo__rotulo" htmlFor={ids.quando}>
              Para quando? <small>opcional</small>
            </label>
            <input
              id={ids.quando}
              className="campo"
              type="text"
              maxLength={LIMITES_PEDIDO.quando}
              placeholder="Ex.: sábado, 10h"
              value={dados.quando}
              onChange={(e) => {
                mudar("quando", e.target.value);
              }}
            />
          </>
        )}

        <dl className="totais totais--pedido">
          <div>
            <dt>Produtos</dt>
            <dd>{aConfirmar(subtotal)}</dd>
          </div>
          {tipo === "entrega" && (
            <div>
              <dt>Taxa de entrega</dt>
              <dd>{zona ? formatarPreco(zona.taxaCentavos) : "Escolha o bairro"}</dd>
            </div>
          )}
          <div className="totais__final">
            <dt>
              Total
              <small>Valor confirmado pela padaria</small>
            </dt>
            <dd>{aConfirmar(total)}</dd>
          </div>
        </dl>

        {abaixoDoMinimo && (
          <p className="campo__erro" role="alert">
            O pedido mínimo para entrega é {formatarPreco(minimo)}.
          </p>
        )}

        {siteKey && <Turnstile siteKey={siteKey} aoToken={aoToken} versao={versaoTurnstile} />}

        <p className="dica">
          Seus dados vão só para a Panificadora Amparo, para preparar e confirmar este pedido, e são
          apagados depois de 90 dias.{" "}
          {conta
            ? "Este pedido fica em Minha conta, para você acompanhar."
            : "Quer apagar antes? É só pedir para a padaria."}
        </p>

        <p className="campo__erro" role="alert">
          {erroEnvio}
        </p>
      </form>
    </Gaveta>
  );
}
