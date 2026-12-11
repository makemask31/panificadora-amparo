import {
  formatarPreco,
  type CategoriaAdmin,
  type GrupoAdmin,
  type ProdutoAdmin,
  type ProdutoAdminEntrada,
} from "@amparo/shared";
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from "react";
import { Dialogo } from "../componentes/Dialogo";
import { ErroApi, api, enviarArquivo, lerReais, mostrarReais } from "../lib/api";

interface Catalogo {
  categorias: CategoriaAdmin[];
  produtos: ProdutoAdmin[];
  grupos: GrupoAdmin[];
}

const mensagem = (erro: unknown) => (erro instanceof ErroApi ? erro.message : "Algo deu errado.");

/** Produtos, preços, fotos, pausa e acréscimos das opções. */
export function Produtos() {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [editando, setEditando] = useState<ProdutoAdmin | "novo" | null>(null);
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(
    () =>
      (async () => {
        setCatalogo(await api<Catalogo>("GET", "/catalogo"));
      })().catch((erro: unknown) => {
        setAviso(mensagem(erro));
      }),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function alternarDisponivel(produto: ProdutoAdmin) {
    try {
      await api("PATCH", `/produtos/${String(produto.id)}`, { disponivel: !produto.disponivel });
      setAviso(`${produto.nome}: ${produto.disponivel ? "pausado" : "de volta ao cardápio"}.`);
      await carregar();
    } catch (erro) {
      setAviso(mensagem(erro));
    }
  }

  async function excluir(produto: ProdutoAdmin) {
    if (
      !window.confirm(
        `Excluir "${produto.nome}" do cardápio? Pedidos antigos continuam com o nome.`,
      )
    )
      return;
    try {
      await api("DELETE", `/produtos/${String(produto.id)}`);
      setAviso(`${produto.nome} excluído.`);
      document.getElementById("titulo-produtos")?.focus();
      await carregar();
    } catch (erro) {
      setAviso(mensagem(erro));
    }
  }

  if (!catalogo) return <p role="status">{aviso || "Carregando…"}</p>;

  return (
    <section aria-labelledby="titulo-produtos">
      <div className="pagina__topo">
        <h2 id="titulo-produtos" tabIndex={-1}>
          Produtos e preços
        </h2>
        <button
          type="button"
          className="botao"
          onClick={() => {
            setEditando("novo");
          }}
        >
          Novo produto
        </button>
      </div>
      <p className="aviso-status" role="status">
        {aviso}
      </p>

      {catalogo.categorias.map((categoria) => {
        const doGrupo = catalogo.produtos.filter((p) => p.categoriaId === categoria.id);
        return (
          <div key={categoria.id} className="bloco">
            <h3>
              {categoria.nome} <small>{doGrupo.length} itens</small>
            </h3>
            <ul className="linhas">
              {doGrupo.map((produto) => (
                <li
                  key={produto.id}
                  className={`linha ${produto.disponivel ? "" : "linha--pausada"}`}
                >
                  {produto.foto ? (
                    <img
                      src={produto.foto}
                      alt=""
                      width={48}
                      height={48}
                      className="linha__foto"
                      loading="lazy"
                    />
                  ) : (
                    <span className="linha__foto linha__foto--vazia" aria-hidden="true" />
                  )}
                  <span className="linha__nome">
                    {produto.nome}
                    {!produto.disponivel && <span className="selo selo--cancelado">Pausado</span>}
                  </span>
                  <span className="linha__preco">
                    {produto.precoCentavos === null
                      ? "Sob consulta"
                      : formatarPreco(produto.precoCentavos)}
                  </span>
                  <label className="interruptor">
                    <input
                      type="checkbox"
                      checked={produto.disponivel}
                      onChange={() => {
                        void alternarDisponivel(produto);
                      }}
                    />
                    <span>
                      No cardápio<span className="oculto"> {produto.nome}</span>
                    </span>
                  </label>
                  <button
                    type="button"
                    className="botao botao--leve"
                    onClick={() => {
                      setEditando(produto);
                    }}
                  >
                    Editar<span className="oculto"> {produto.nome}</span>
                  </button>
                  <button
                    type="button"
                    className="botao botao--perigo botao--leve"
                    onClick={() => {
                      void excluir(produto);
                    }}
                  >
                    Excluir<span className="oculto"> {produto.nome}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <Acrescimos grupos={catalogo.grupos} aoSalvar={carregar} aoAvisar={setAviso} />

      <Dialogo
        aberto={editando !== null}
        titulo={editando === "novo" ? "Novo produto" : `Editar ${editando?.nome ?? ""}`}
        aoFechar={() => {
          setEditando(null);
        }}
      >
        {editando !== null && (
          <EditorProduto
            key={editando === "novo" ? "novo" : editando.id}
            produto={editando === "novo" ? null : editando}
            catalogo={catalogo}
            aoSalvar={async (texto) => {
              setEditando(null);
              setAviso(texto);
              await carregar();
            }}
          />
        )}
      </Dialogo>
    </section>
  );
}

function EditorProduto({
  produto,
  catalogo,
  aoSalvar,
}: {
  produto: ProdutoAdmin | null;
  catalogo: Catalogo;
  aoSalvar: (aviso: string) => Promise<void>;
}) {
  const [dados, setDados] = useState({
    nome: produto?.nome ?? "",
    categoriaId: produto?.categoriaId ?? catalogo.categorias[0]?.id ?? 0,
    descricao: produto?.descricao ?? "",
    composicao: produto?.composicao ?? "",
    medida: produto?.medida ?? "",
    preco: mostrarReais(produto?.precoCentavos ?? null),
    foto: produto?.foto ?? null,
    sobEncomenda: produto?.sobEncomenda ?? false,
    disponivel: produto?.disponivel ?? true,
    ordem: produto?.ordem ?? 0,
    grupoIds: produto?.grupoIds ?? [],
  });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const id = useId();

  const mudar = <K extends keyof typeof dados>(campo: K, valor: (typeof dados)[K]) => {
    setDados((atual) => ({ ...atual, [campo]: valor }));
  };

  async function trocarFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setEnviando(true);
    setErro("");
    try {
      mudar("foto", await enviarArquivo(arquivo));
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      setEnviando(false);
    }
  }

  async function salvar(evento: SyntheticEvent) {
    evento.preventDefault();
    const preco = lerReais(dados.preco);
    if (Number.isNaN(preco)) {
      setErro("Preço inválido. Use o formato 12,50 ou deixe vazio para “Sob consulta”.");
      return;
    }
    const corpo: ProdutoAdminEntrada = {
      categoriaId: dados.categoriaId,
      nome: dados.nome,
      descricao: dados.descricao,
      composicao: dados.composicao,
      medida: dados.medida,
      precoCentavos: preco,
      foto: dados.foto,
      sobEncomenda: dados.sobEncomenda,
      disponivel: dados.disponivel,
      ordem: dados.ordem,
      grupoIds: dados.grupoIds,
    };
    setEnviando(true);
    setErro("");
    try {
      if (produto) await api("PATCH", `/produtos/${String(produto.id)}`, corpo);
      else await api("POST", "/produtos", corpo);
      await aoSalvar(`${dados.nome} salvo.`);
    } catch (e) {
      setErro(mensagem(e));
      setEnviando(false);
    }
  }

  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        void salvar(e);
      }}
    >
      <label htmlFor={`${id}-nome`}>Nome</label>
      <input
        id={`${id}-nome`}
        required
        maxLength={120}
        value={dados.nome}
        onChange={(e) => {
          mudar("nome", e.target.value);
        }}
      />

      <label htmlFor={`${id}-cat`}>Categoria</label>
      <select
        id={`${id}-cat`}
        value={dados.categoriaId}
        onChange={(e) => {
          mudar("categoriaId", Number(e.target.value));
        }}
      >
        {catalogo.categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>

      <label htmlFor={`${id}-preco`}>
        Preço (R$) <small>vazio = “Sob consulta”</small>
      </label>
      <input
        id={`${id}-preco`}
        inputMode="decimal"
        placeholder="Ex.: 12,50"
        value={dados.preco}
        onChange={(e) => {
          mudar("preco", e.target.value);
        }}
      />

      <label htmlFor={`${id}-desc`}>Descrição</label>
      <textarea
        id={`${id}-desc`}
        rows={3}
        maxLength={600}
        value={dados.descricao}
        onChange={(e) => {
          mudar("descricao", e.target.value);
        }}
      />

      <label htmlFor={`${id}-comp`}>
        Composição <small>opcional</small>
      </label>
      <input
        id={`${id}-comp`}
        maxLength={200}
        value={dados.composicao}
        onChange={(e) => {
          mudar("composicao", e.target.value);
        }}
      />

      <label htmlFor={`${id}-medida`}>
        Medida <small>ex.: unidade, fatia, sob encomenda</small>
      </label>
      <input
        id={`${id}-medida`}
        maxLength={40}
        value={dados.medida}
        onChange={(e) => {
          mudar("medida", e.target.value);
        }}
      />

      <fieldset>
        <legend>Opções de encomenda</legend>
        {catalogo.grupos.map((grupo) => (
          <label key={grupo.id} className="marcar">
            <input
              type="checkbox"
              checked={dados.grupoIds.includes(grupo.id)}
              onChange={(e) => {
                mudar(
                  "grupoIds",
                  e.target.checked
                    ? [...dados.grupoIds, grupo.id]
                    : dados.grupoIds.filter((g) => g !== grupo.id),
                );
              }}
            />
            {grupo.nome} <small>({grupo.opcoes.map((o) => o.nome).join(", ")})</small>
          </label>
        ))}
      </fieldset>

      <label className="marcar">
        <input
          type="checkbox"
          checked={dados.sobEncomenda}
          onChange={(e) => {
            mudar("sobEncomenda", e.target.checked);
          }}
        />
        Sob encomenda
      </label>
      <label className="marcar">
        <input
          type="checkbox"
          checked={dados.disponivel}
          onChange={(e) => {
            mudar("disponivel", e.target.checked);
          }}
        />
        Aparece no cardápio
      </label>

      <label htmlFor={`${id}-foto`}>
        Foto <small>WEBP, JPG ou PNG até 5 MB</small>
      </label>
      <div className="foto-campo">
        {dados.foto && <img src={dados.foto} alt="Foto atual do produto" width={96} height={96} />}
        <input
          id={`${id}-foto`}
          type="file"
          accept="image/webp,image/jpeg,image/png"
          onChange={(e) => {
            void trocarFoto(e.target.files?.[0]);
          }}
        />
        {dados.foto && (
          <button
            type="button"
            className="botao botao--leve"
            onClick={() => {
              mudar("foto", null);
            }}
          >
            Remover foto
          </button>
        )}
      </div>

      <label htmlFor={`${id}-ordem`}>Ordem na categoria</label>
      <input
        id={`${id}-ordem`}
        type="number"
        min={0}
        max={9999}
        value={dados.ordem}
        onChange={(e) => {
          mudar("ordem", Number(e.target.value));
        }}
      />

      <p className="erro" role="alert">
        {erro}
      </p>
      <button type="submit" className="botao" disabled={enviando}>
        {enviando ? "Salvando…" : "Salvar produto"}
      </button>
    </form>
  );
}

function Acrescimos({
  grupos,
  aoSalvar,
  aoAvisar,
}: {
  grupos: GrupoAdmin[];
  aoSalvar: () => Promise<void>;
  aoAvisar: (texto: string) => void;
}) {
  async function salvar(opcaoId: number, nome: string, texto: string) {
    const valor = lerReais(texto) ?? 0;
    if (Number.isNaN(valor)) {
      aoAvisar(`Valor inválido para ${nome}.`);
      return;
    }
    try {
      await api("PATCH", `/opcoes/${String(opcaoId)}`, { acrescimoCentavos: valor });
      aoAvisar(`Acréscimo de ${nome} salvo.`);
      await aoSalvar();
    } catch (erro) {
      aoAvisar(mensagem(erro));
    }
  }

  return (
    <div className="bloco">
      <h3>Acréscimo por opção</h3>
      <p className="dica">
        Somado ao preço do produto quando o cliente escolhe a opção (ex.: tamanho grande). Cada
        valor é salvo ao sair do campo ou ao apertar Enter.
      </p>
      {grupos.map((grupo) => (
        <fieldset key={grupo.id} className="acrescimos">
          <legend>{grupo.nome}</legend>
          {grupo.opcoes.map((opcao) => (
            <label
              key={`${String(opcao.id)}-${String(opcao.acrescimoCentavos)}`}
              className="acrescimo"
            >
              <span>{opcao.nome}</span>
              <span className="acrescimo__campo">
                + R$
                <input
                  inputMode="decimal"
                  defaultValue={mostrarReais(opcao.acrescimoCentavos)}
                  placeholder="0,00"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    if (lerReais(e.target.value) !== opcao.acrescimoCentavos)
                      void salvar(opcao.id, opcao.nome, e.target.value);
                  }}
                />
              </span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
