import type { ConfigAdmin, Papel, UsuarioAdmin } from "@amparo/shared";
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from "react";
import { ErroApi, api, lerReais, mostrarReais } from "../lib/api";

const mensagem = (erro: unknown) => (erro instanceof ErroApi ? erro.message : "Algo deu errado.");

/** WhatsApp oficial, pedido mínimo e quem da equipe acessa o painel. */
export function Ajustes() {
  const [config, setConfig] = useState<{ whatsapp: string; minimo: string } | null>(null);
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [novo, setNovo] = useState<{ email: string; papel: Papel }>({
    email: "",
    papel: "cozinha",
  });
  const [aviso, setAviso] = useState("");
  const id = useId();

  const carregar = useCallback(
    () =>
      (async () => {
        const [catalogo, equipe] = await Promise.all([
          api<{ config: ConfigAdmin }>("GET", "/catalogo"),
          api<UsuarioAdmin[]>("GET", "/usuarios"),
        ]);
        setConfig({
          whatsapp: catalogo.config.whatsapp ?? "",
          minimo: mostrarReais(catalogo.config.pedidoMinimoCentavos),
        });
        setUsuarios(equipe);
      })().catch((erro: unknown) => {
        setAviso(mensagem(erro));
      }),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvarConfig(evento: SyntheticEvent) {
    evento.preventDefault();
    if (!config) return;
    const digitos = config.whatsapp.replace(/\D/g, "");
    const whatsapp = digitos === "" ? null : digitos.startsWith("55") ? digitos : `55${digitos}`;
    const minimo = lerReais(config.minimo);
    if (Number.isNaN(minimo)) {
      setAviso("Pedido mínimo no formato 30,00 (ou vazio para não ter).");
      return;
    }
    try {
      await api("PUT", "/config", { whatsapp, pedidoMinimoCentavos: minimo });
      setAviso("Ajustes salvos.");
      await carregar();
    } catch (erro) {
      setAviso(mensagem(erro));
    }
  }

  async function salvarUsuario(
    usuario: UsuarioAdmin | null,
    dados: { email: string; papel: Papel; ativo: boolean },
  ) {
    try {
      if (usuario) await api("PATCH", `/usuarios/${String(usuario.id)}`, dados);
      else await api("POST", "/usuarios", dados);
      setAviso(`Acesso de ${dados.email} salvo.`);
      await carregar();
      return true;
    } catch (erro) {
      setAviso(mensagem(erro));
      return false;
    }
  }

  if (!config) return <p role="status">{aviso || "Carregando…"}</p>;

  return (
    <section aria-labelledby="titulo-ajustes">
      <div className="pagina__topo">
        <h2 id="titulo-ajustes">Ajustes</h2>
      </div>
      <p className="aviso-status" role="status">
        {aviso}
      </p>

      <form
        className="formulario bloco"
        onSubmit={(e) => {
          void salvarConfig(e);
        }}
      >
        <h3>Loja</h3>
        <label htmlFor={`${id}-wa`}>
          WhatsApp oficial <small>com DDD, ex.: (19) 99999-9999</small>
        </label>
        <input
          id={`${id}-wa`}
          type="tel"
          inputMode="tel"
          value={config.whatsapp}
          onChange={(e) => {
            setConfig({ ...config, whatsapp: e.target.value });
          }}
        />
        <label htmlFor={`${id}-min`}>
          Pedido mínimo para entrega (R$) <small>vazio = sem mínimo</small>
        </label>
        <input
          id={`${id}-min`}
          inputMode="decimal"
          placeholder="30,00"
          value={config.minimo}
          onChange={(e) => {
            setConfig({ ...config, minimo: e.target.value });
          }}
        />
        <button type="submit" className="botao">
          Salvar ajustes
        </button>
      </form>

      <div className="bloco">
        <h3>Equipe com acesso ao painel</h3>
        <p className="dica">
          O login é feito pela Cloudflare (código no e-mail). Aqui você define o que cada e-mail
          pode fazer: “Dono” mexe em tudo; “Cozinha” só vê e anda com os pedidos.
        </p>
        <form
          className="formulario formulario--linha"
          onSubmit={(e) => {
            e.preventDefault();
            void salvarUsuario(null, { ...novo, ativo: true }).then((ok) => {
              if (ok) setNovo({ email: "", papel: "cozinha" });
            });
          }}
        >
          <label htmlFor={`${id}-email`}>E-mail</label>
          <input
            id={`${id}-email`}
            type="email"
            required
            value={novo.email}
            onChange={(e) => {
              setNovo({ ...novo, email: e.target.value });
            }}
          />
          <label htmlFor={`${id}-papel`}>Papel</label>
          <select
            id={`${id}-papel`}
            value={novo.papel}
            onChange={(e) => {
              setNovo({ ...novo, papel: e.target.value as Papel });
            }}
          >
            <option value="cozinha">Cozinha</option>
            <option value="dono">Dono</option>
          </select>
          <button type="submit" className="botao">
            Dar acesso
          </button>
        </form>
        <ul className="linhas">
          {usuarios.map((u) => (
            <li key={u.id} className={`linha ${u.ativo ? "" : "linha--pausada"}`}>
              <span className="linha__nome">{u.email}</span>
              <span>{u.papel === "dono" ? "Dono" : "Cozinha"}</span>
              <label className="interruptor">
                <input
                  type="checkbox"
                  checked={u.ativo}
                  onChange={() => {
                    void salvarUsuario(u, { email: u.email, papel: u.papel, ativo: !u.ativo });
                  }}
                />
                <span>
                  Ativo<span className="oculto"> {u.email}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
