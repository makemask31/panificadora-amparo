import {
  LIMITES_CONTA,
  LIMITES_PEDIDO,
  enderecoEntradaSchema,
  formatarPreco,
  pedidoEmAndamento,
  perfilEntradaSchema,
  type Conta,
  type EnderecoCliente,
  type PedidoCliente,
  type ZonaEntrega,
} from "@amparo/shared";
import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { Gaveta } from "../../components/Gaveta";
import {
  ETAPAS,
  ErroConta,
  buscarPedidos,
  criarEndereco,
  editarEndereco,
  excluirConta,
  excluirEndereco,
  rotuloStatus,
  sair,
  salvarPerfil,
  telefoneLegivel,
} from "../../lib/conta";
import { aConfirmar } from "../pedido/GavetaSacola";

type Aba = "pedidos" | "enderecos" | "dados";

const ABAS: readonly (readonly [Aba, string])[] = [
  ["pedidos", "Pedidos"],
  ["enderecos", "Endereços"],
  ["dados", "Meus dados"],
];

interface Props {
  aberta: boolean;
  conta: Conta | null;
  zonas: ZonaEntrega[];
  aoFechar: () => void;
  /** Algo mudou no servidor (perfil, endereços, saiu, apagou): recarrega a conta. */
  aoMudar: () => void;
  aoPedirDeNovo: (pedido: PedidoCliente) => void;
}

const mensagem = (erro: unknown) =>
  erro instanceof ErroConta ? erro.mensagemCliente : "Não foi possível salvar agora.";

/** Erros por campo a partir do schema compartilhado (o servidor confere de novo). */
function errosDoSchema(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const issue of issues) {
    const campo = String(issue.path[0] ?? "");
    if (campo && !(campo in erros)) erros[campo] = issue.message;
  }
  return erros;
}

/** Área do cliente: entrar com Google, acompanhar pedidos, endereços e dados (LGPD). */
export function MinhaConta({ aberta, conta, zonas, aoFechar, aoMudar, aoPedirDeNovo }: Props) {
  const [aba, setAba] = useState<Aba>("pedidos");
  const primeiroNome = conta?.cliente.nome?.split(" ")[0];
  const entrar = useRef<HTMLAnchorElement>(null);
  const tinhaConta = useRef(conta !== null);

  // Saiu ou apagou a conta com a gaveta aberta: o foco vai para "Entrar com Google".
  useEffect(() => {
    if (tinhaConta.current && conta === null && aberta) entrar.current?.focus();
    tinhaConta.current = conta !== null;
  }, [conta, aberta]);

  return (
    <Gaveta
      aberta={aberta}
      aoFechar={aoFechar}
      titulo={conta ? "Minha conta" : "Entre na sua conta"}
    >
      {conta ? (
        <div className="conta">
          <p className="conta__ola">
            Olá{primeiroNome ? `, ${primeiroNome}` : ""}!{" "}
            <span className="conta__email">{conta.cliente.email}</span>
          </p>
          <div className="abas-conta" role="group" aria-label="Seções da conta">
            {ABAS.map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={aba === valor}
                onClick={() => {
                  setAba(valor);
                }}
              >
                {rotulo}
              </button>
            ))}
          </div>
          {aba === "pedidos" && <MeusPedidos aoPedirDeNovo={aoPedirDeNovo} />}
          {aba === "enderecos" && (
            <MeusEnderecos enderecos={conta.enderecos} zonas={zonas} aoMudar={aoMudar} />
          )}
          {aba === "dados" && <MeusDados conta={conta} aoMudar={aoMudar} />}
        </div>
      ) : (
        <div className="conta conta--entrar">
          <p className="ficha__descricao">
            Com uma conta você acompanha seus pedidos na hora, pede de novo com um toque e guarda
            seus endereços para não digitar tudo de novo.
          </p>
          <a ref={entrar} className="botao-principal conta__google" href="/api/conta/entrar">
            Entrar com Google
          </a>
          <p className="dica">
            Do Google usamos só seu nome e e-mail. Seus dados ficam com a Panificadora Amparo e você
            pode apagar a conta quando quiser, em “Meus dados”.
          </p>
        </div>
      )}
    </Gaveta>
  );
}

/* ---------------------------------------------------------------- pedidos */

type EstadoPedidos =
  { tipo: "carregando" } | { tipo: "erro" } | { tipo: "ok"; pedidos: PedidoCliente[] };

const INTERVALO_MS = 15_000;

function MeusPedidos({ aoPedirDeNovo }: { aoPedirDeNovo: (p: PedidoCliente) => void }) {
  const [estado, setEstado] = useState<EstadoPedidos>({ tipo: "carregando" });
  const [anuncio, setAnuncio] = useState("");
  const anteriores = useRef(new Map<string, PedidoCliente["status"]>());
  const [tentativa, setTentativa] = useState(0);

  // Carrega e, enquanto houver pedido em andamento, atualiza sozinho (só com a tela visível).
  useEffect(() => {
    let vivo = true;
    const carregar = () =>
      buscarPedidos()
        .then((pedidos) => {
          if (!vivo) return;
          const mudaram = pedidos.filter((p) => {
            const antes = anteriores.current.get(p.codigo);
            return antes !== undefined && antes !== p.status;
          });
          if (mudaram.length > 0) {
            // Limpa antes de anunciar: o leitor de tela repete mesmo se o texto for igual.
            setAnuncio("");
            window.setTimeout(() => {
              setAnuncio(
                mudaram
                  .map((p) => `Pedido ${p.codigo}: ${rotuloStatus(p.status, p.tipo)}.`)
                  .join(" "),
              );
            }, 100);
          }
          anteriores.current = new Map(pedidos.map((p) => [p.codigo, p.status]));
          setEstado({ tipo: "ok", pedidos });
        })
        .catch(() => {
          if (vivo) setEstado((atual) => (atual.tipo === "ok" ? atual : { tipo: "erro" }));
        });
    void carregar();
    const tempo = window.setInterval(() => {
      const algumAberto = [...anteriores.current.values()].some(pedidoEmAndamento);
      if (algumAberto && document.visibilityState === "visible") void carregar();
    }, INTERVALO_MS);
    return () => {
      vivo = false;
      window.clearInterval(tempo);
    };
  }, [tentativa]);

  return (
    <section className="conta__secao" aria-labelledby="titulo-pedidos">
      <h3 id="titulo-pedidos" className="conta__titulo">
        Meus pedidos
      </h3>
      <p className="oculto" role="status">
        {anuncio}
      </p>
      {estado.tipo === "carregando" && <p className="dica">Carregando seus pedidos…</p>}
      {estado.tipo === "erro" && (
        <div className="estado" role="alert">
          <p>Não foi possível carregar seus pedidos.</p>
          <button
            type="button"
            className="link-botao"
            onClick={() => {
              setEstado({ tipo: "carregando" });
              setTentativa((n) => n + 1);
            }}
          >
            Tentar de novo
          </button>
        </div>
      )}
      {estado.tipo === "ok" && estado.pedidos.length === 0 && (
        <p className="dica">
          Você ainda não fez pedidos com esta conta. Os próximos aparecem aqui, com o andamento.
        </p>
      )}
      {estado.tipo === "ok" && estado.pedidos.length > 0 && (
        <ul className="meus-pedidos">
          {estado.pedidos.map((pedido) => (
            <CartaoPedido key={pedido.codigo} pedido={pedido} aoPedirDeNovo={aoPedirDeNovo} />
          ))}
        </ul>
      )}
    </section>
  );
}

const TIPO = { mesa: "Na mesa", retirada: "Retirada", entrega: "Entrega" } as const;

function CartaoPedido({
  pedido,
  aoPedirDeNovo,
}: {
  pedido: PedidoCliente;
  aoPedirDeNovo: (p: PedidoCliente) => void;
}) {
  const atual = ETAPAS.indexOf(pedido.status);
  const data = new Date(pedido.criadoEm).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <li className={`meu-pedido meu-pedido--${pedido.status}`}>
      <div className="meu-pedido__topo">
        <h4 className="meu-pedido__codigo">
          <span className="oculto">Pedido </span>
          {pedido.codigo}
        </h4>
        <span className={`estado-pedido estado-pedido--${pedido.status}`}>
          {rotuloStatus(pedido.status, pedido.tipo)}
        </span>
      </div>
      <p className="meu-pedido__data">
        {data} · {TIPO[pedido.tipo]}
      </p>
      {pedido.status !== "cancelado" && (
        <ol className="etapas" aria-label="Andamento">
          {ETAPAS.map((etapa, i) => (
            <li
              key={etapa}
              className={i <= atual ? "etapas__feita" : undefined}
              aria-current={i === atual ? "step" : undefined}
            >
              {rotuloStatus(etapa, pedido.tipo)}
              {i < atual && <span className="oculto"> (concluída)</span>}
            </li>
          ))}
        </ol>
      )}
      <ul className="meu-pedido__itens">
        {pedido.itens.map((item, i) => (
          <li key={i}>
            <strong>{item.quantidade}x</strong> {item.nome}
            {item.opcoes.length > 0 && ` · ${item.opcoes.map((o) => o.nome).join(", ")}`}
          </li>
        ))}
      </ul>
      <p className="meu-pedido__total">
        Total: <strong>{aConfirmar(pedido.totalCentavos)}</strong>
        {pedido.taxaEntregaCentavos > 0 &&
          ` (com entrega de ${formatarPreco(pedido.taxaEntregaCentavos)})`}
      </p>
      <button
        type="button"
        className="botao-principal botao-principal--claro"
        onClick={() => {
          aoPedirDeNovo(pedido);
        }}
      >
        Pedir de novo
        <span className="oculto"> os itens do pedido {pedido.codigo}</span>
      </button>
    </li>
  );
}

/* -------------------------------------------------------------- endereços */

interface FormEndereco {
  id: number | null;
  apelido: string;
  zonaId: number | null;
  endereco: string;
  referencia: string;
}

type CampoEndereco = "apelido" | "endereco" | "referencia" | "zonaId";

const VAZIO: FormEndereco = { id: null, apelido: "", zonaId: null, endereco: "", referencia: "" };

function MeusEnderecos({
  enderecos,
  zonas,
  aoMudar,
}: {
  enderecos: EnderecoCliente[];
  zonas: ZonaEntrega[];
  aoMudar: () => void;
}) {
  const [form, setForm] = useState<FormEndereco | null>(null);
  const [erros, setErros] = useState<Partial<Record<CampoEndereco, string>>>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, setSalvando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primeiroCampo = useRef<HTMLInputElement>(null);
  const ids = { apelido: useId(), zonaId: useId(), endereco: useId(), referencia: useId() };
  const nomeBairro = (id: number | null) => zonas.find((z) => z.id === id)?.bairro ?? null;
  const formAberto = form !== null;
  const editando = form?.id ?? null;

  // Abriu o formulário (novo ou edição): o foco vai para o primeiro campo.
  useEffect(() => {
    if (formAberto) primeiroCampo.current?.focus();
  }, [formAberto, editando]);

  function fecharForm() {
    setForm(null);
    setErros({});
    setErroGeral("");
    titulo.current?.focus();
  }

  async function salvar(evento: SyntheticEvent) {
    evento.preventDefault();
    if (!form || salvando) return;
    const dados = {
      apelido: form.apelido,
      endereco: form.endereco,
      referencia: form.referencia,
      zonaId: form.zonaId,
    };
    const leitura = enderecoEntradaSchema.safeParse(dados);
    if (!leitura.success) {
      const encontrados = errosDoSchema(leitura.error.issues);
      setErros(encontrados);
      const primeiro = (["apelido", "zonaId", "endereco", "referencia"] as const).find(
        (c) => encontrados[c],
      );
      if (primeiro) document.getElementById(ids[primeiro])?.focus();
      return;
    }
    setErros({});
    setSalvando(true);
    setErroGeral("");
    try {
      if (form.id === null) await criarEndereco(leitura.data);
      else await editarEndereco(form.id, leitura.data);
      aoMudar();
      fecharForm();
    } catch (e) {
      setErroGeral(mensagem(e));
    } finally {
      setSalvando(false);
    }
  }

  async function apagar(endereco: EnderecoCliente) {
    if (!window.confirm(`Apagar o endereço "${endereco.apelido}"?`)) return;
    try {
      await excluirEndereco(endereco.id);
      aoMudar();
      titulo.current?.focus();
    } catch (e) {
      setErroGeral(mensagem(e));
    }
  }

  const campo = (nome: CampoEndereco) => ({
    id: ids[nome],
    "aria-invalid": erros[nome] ? true : undefined,
    "aria-describedby": erros[nome] ? `${ids[nome]}-erro` : undefined,
  });
  const erroDe = (nome: CampoEndereco) =>
    erros[nome] && (
      <p id={`${ids[nome]}-erro`} className="campo__erro">
        {erros[nome]}
      </p>
    );

  return (
    <section className="conta__secao" aria-labelledby="titulo-enderecos">
      <h3 id="titulo-enderecos" ref={titulo} tabIndex={-1} className="conta__titulo">
        Endereços salvos
      </h3>
      {enderecos.length === 0 && !form && (
        <p className="dica">Guarde o endereço de entrega para preencher o pedido com um toque.</p>
      )}
      <ul className="enderecos">
        {enderecos.map((e) => (
          <li key={e.id} className="endereco">
            <p>
              <strong>{e.apelido}</strong>
              <br />
              {e.endereco}
              {nomeBairro(e.zonaId) && ` · ${nomeBairro(e.zonaId) ?? ""}`}
              {e.referencia && (
                <>
                  <br />
                  <small>{e.referencia}</small>
                </>
              )}
            </p>
            <div className="endereco__acoes">
              <button
                type="button"
                className="link-botao"
                onClick={() => {
                  setErros({});
                  setErroGeral("");
                  setForm({
                    id: e.id,
                    apelido: e.apelido,
                    zonaId: e.zonaId,
                    endereco: e.endereco,
                    referencia: e.referencia ?? "",
                  });
                }}
              >
                Editar<span className="oculto"> {e.apelido}</span>
              </button>
              <button
                type="button"
                className="link-botao link-botao--perigo"
                onClick={() => {
                  void apagar(e);
                }}
              >
                Apagar<span className="oculto"> {e.apelido}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>

      {erroGeral && (
        <p className="campo__erro" role="alert">
          {erroGeral}
        </p>
      )}

      {form ? (
        <form
          className="pedido conta__form"
          noValidate
          aria-label={form.id === null ? "Novo endereço" : `Editar ${form.apelido}`}
          onSubmit={(e) => void salvar(e)}
        >
          <label className="campo__rotulo" htmlFor={ids.apelido}>
            Nome do endereço
          </label>
          <input
            {...campo("apelido")}
            ref={primeiroCampo}
            className="campo"
            type="text"
            aria-required="true"
            maxLength={LIMITES_CONTA.apelido}
            placeholder="Ex.: Casa, Trabalho"
            value={form.apelido}
            onChange={(e) => {
              setForm({ ...form, apelido: e.target.value });
            }}
          />
          {erroDe("apelido")}
          <label className="campo__rotulo" htmlFor={ids.zonaId}>
            Bairro
          </label>
          <select
            {...campo("zonaId")}
            className="campo"
            value={form.zonaId ?? ""}
            onChange={(e) => {
              setForm({ ...form, zonaId: e.target.value ? Number(e.target.value) : null });
            }}
          >
            <option value="">{zonas.length > 0 ? "Outro bairro" : "Escolha depois"}</option>
            {zonas.map((z) => (
              <option key={z.id} value={z.id}>
                {z.bairro}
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
            aria-required="true"
            autoComplete="street-address"
            maxLength={LIMITES_PEDIDO.endereco}
            placeholder="Rua, número e complemento"
            value={form.endereco}
            onChange={(e) => {
              setForm({ ...form, endereco: e.target.value });
            }}
          />
          {erroDe("endereco")}
          <label className="campo__rotulo" htmlFor={ids.referencia}>
            Referência <small>opcional</small>
          </label>
          <input
            {...campo("referencia")}
            className="campo"
            type="text"
            maxLength={LIMITES_PEDIDO.referencia}
            value={form.referencia}
            onChange={(e) => {
              setForm({ ...form, referencia: e.target.value });
            }}
          />
          {erroDe("referencia")}
          <div className="conta__botoes">
            <button type="submit" className="botao-principal" aria-disabled={salvando}>
              {salvando ? "Salvando…" : "Salvar endereço"}
            </button>
            <button type="button" className="link-botao" onClick={fecharForm}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        enderecos.length < LIMITES_CONTA.enderecos && (
          <button
            type="button"
            className="botao-principal botao-principal--claro"
            onClick={() => {
              setErros({});
              setErroGeral("");
              setForm(VAZIO);
            }}
          >
            Adicionar endereço
          </button>
        )
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ dados */

function MeusDados({ conta, aoMudar }: { conta: Conta; aoMudar: () => void }) {
  const [nome, setNome] = useState(conta.cliente.nome ?? "");
  const [telefone, setTelefone] = useState(telefoneLegivel(conta.cliente.telefone));
  const [erros, setErros] = useState<{ nome?: string; telefone?: string }>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvo, setSalvo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ids = { nome: useId(), telefone: useId() };

  async function salvar(evento: SyntheticEvent) {
    evento.preventDefault();
    if (ocupado) return;
    const leitura = perfilEntradaSchema.safeParse({ nome, telefone });
    if (!leitura.success) {
      const encontrados = errosDoSchema(leitura.error.issues);
      setErros(encontrados);
      const primeiro = (["nome", "telefone"] as const).find((c) => encontrados[c]);
      if (primeiro) document.getElementById(ids[primeiro])?.focus();
      return;
    }
    setErros({});
    setErroGeral("");
    setOcupado(true);
    try {
      await salvarPerfil(leitura.data);
      setSalvo("Dados salvos.");
      aoMudar();
    } catch (e) {
      setErroGeral(mensagem(e));
    } finally {
      setOcupado(false);
    }
  }

  async function encerrar(apagar: boolean) {
    if (ocupado) return;
    if (
      apagar &&
      !window.confirm(
        "Apagar sua conta? Seus dados, endereços e o histórico de pedidos desta conta serão apagados. Isso não pode ser desfeito.",
      )
    ) {
      return;
    }
    setOcupado(true);
    try {
      if (apagar) await excluirConta();
      else await sair();
      aoMudar();
    } catch (e) {
      setErroGeral(mensagem(e));
      setOcupado(false);
    }
  }

  const campo = (nomeCampo: "nome" | "telefone") => ({
    id: ids[nomeCampo],
    "aria-invalid": erros[nomeCampo] ? true : undefined,
    "aria-describedby": erros[nomeCampo] ? `${ids[nomeCampo]}-erro` : undefined,
  });

  return (
    <section className="conta__secao" aria-labelledby="titulo-dados">
      <h3 id="titulo-dados" className="conta__titulo">
        Meus dados
      </h3>
      <form className="pedido conta__form" noValidate onSubmit={(e) => void salvar(e)}>
        <label className="campo__rotulo" htmlFor={ids.nome}>
          Nome
        </label>
        <input
          {...campo("nome")}
          className="campo"
          type="text"
          autoComplete="name"
          maxLength={LIMITES_PEDIDO.nome}
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            setSalvo("");
          }}
        />
        {erros.nome && (
          <p id={`${ids.nome}-erro`} className="campo__erro">
            {erros.nome}
          </p>
        )}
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
          value={telefone}
          onChange={(e) => {
            setTelefone(e.target.value);
            setSalvo("");
          }}
        />
        {erros.telefone && (
          <p id={`${ids.telefone}-erro`} className="campo__erro">
            {erros.telefone}
          </p>
        )}
        <p className="dica">E-mail da conta Google: {conta.cliente.email}</p>
        <p className="dica dica--status" role="status">
          {salvo}
        </p>
        {erroGeral && (
          <p className="campo__erro" role="alert">
            {erroGeral}
          </p>
        )}
        <button type="submit" className="botao-principal" aria-disabled={ocupado}>
          Salvar dados
        </button>
      </form>

      <div className="conta__saida">
        <button
          type="button"
          className="botao-principal botao-principal--claro"
          aria-disabled={ocupado}
          onClick={() => {
            void encerrar(false);
          }}
        >
          Sair da conta
        </button>
        <p className="dica">
          Os dados dos pedidos são apagados automaticamente depois de 90 dias. Pode apagar tudo
          agora: com um pedido em andamento, espere ele ser entregue.
        </p>
        <button
          type="button"
          className="link-botao link-botao--perigo"
          aria-disabled={ocupado}
          onClick={() => {
            void encerrar(true);
          }}
        >
          Apagar minha conta
        </button>
      </div>
    </section>
  );
}
