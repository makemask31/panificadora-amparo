import { formatarPreco, type Categoria as TipoCategoria, type Produto } from "@amparo/shared";
import type { ReactNode } from "react";
import { Foto } from "../../components/Foto";

interface Props {
  categoria: TipoCategoria;
  aoAbrirProduto: (produto: Produto) => void;
  /** Conteúdo extra no fim da categoria (ex.: "Direto do forno" nos destaques). */
  extra?: ReactNode;
}

function contagem(n: number) {
  return `${String(n)} ${n === 1 ? "item" : "itens"}`;
}

function rotuloPreco(produto: Produto) {
  const temAcrescimo = produto.grupos.some((g) => g.opcoes.some((o) => o.acrescimoCentavos > 0));
  const preco = formatarPreco(produto.precoCentavos);
  return produto.precoCentavos !== null && temAcrescimo ? `A partir de ${preco}` : preco;
}

export function Categoria({ categoria, aoAbrirProduto, extra }: Props) {
  const idTitulo = `titulo-${categoria.slug}`;
  return (
    <section id={categoria.slug} className="categoria" aria-labelledby={idTitulo}>
      <div className="categoria__topo">
        <h2 id={idTitulo} tabIndex={-1}>
          {categoria.nome}
        </h2>
        <span className="etiqueta">{contagem(categoria.produtos.length)}</span>
      </div>

      {categoria.exibicao === "carrossel" ? (
        <ul className="carrossel">
          {categoria.produtos.map((produto) => (
            <li key={produto.id}>
              <button
                type="button"
                className="destaque"
                onClick={() => {
                  aoAbrirProduto(produto);
                }}
              >
                <Foto src={produto.foto} className="destaque__foto" />
                <span className="destaque__nome">{produto.nome}</span>
                <span className="destaque__meta">
                  <span>{produto.medida}</span>
                  <strong>{rotuloPreco(produto)}</strong>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="lista">
          {categoria.produtos.map((produto) => (
            <li key={produto.id}>
              <button
                type="button"
                className="item"
                onClick={() => {
                  aoAbrirProduto(produto);
                }}
              >
                <Foto src={produto.foto} className="item__foto" />
                <span className="item__texto">
                  <span className="item__nome">{produto.nome}</span>
                  <span className="item__descricao">{produto.descricao}</span>
                  {produto.medida && <span className="item__medida">{produto.medida}</span>}
                </span>
                <span className="item__preco">{rotuloPreco(produto)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {extra}
    </section>
  );
}
