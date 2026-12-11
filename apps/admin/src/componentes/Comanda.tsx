import { formatarPreco, type PedidoAdmin } from "@amparo/shared";

const TIPO: Record<PedidoAdmin["tipo"], string> = {
  mesa: "MESA",
  retirada: "RETIRADA",
  entrega: "ENTREGA",
};

/**
 * Comanda para impressora térmica (58 ou 80 mm). Só aparece na impressão.
 * Letras grandes e pretas: é lida de longe, com a mão ocupada.
 */
export function Comanda({
  pedido,
  largura,
  reimpressao,
}: {
  pedido: PedidoAdmin;
  largura: 58 | 80;
  reimpressao: boolean;
}) {
  const hora = new Date(pedido.criadoEm).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <article className={`comanda comanda--${String(largura)}`} aria-hidden="true">
      <p className="comanda__loja">Panificadora Amparo</p>
      {reimpressao && <p className="comanda__aviso">*** REIMPRESSÃO ***</p>}
      <p className="comanda__codigo">#{pedido.codigo}</p>
      <p className="comanda__tipo">
        {TIPO[pedido.tipo]}
        {pedido.mesaNumero !== null && ` ${String(pedido.mesaNumero)}`}
      </p>
      <p>{hora}</p>
      <hr />
      <ul className="comanda__itens">
        {pedido.itens.map((item, indice) => (
          <li key={indice}>
            <strong>
              {item.quantidade}x {item.nome}
            </strong>
            {item.opcoes.map((opcao) => (
              <span key={`${opcao.grupo}-${opcao.nome}`}>
                {" "}
                - {opcao.grupo}: {opcao.nome}
              </span>
            ))}
            {item.observacao && <span className="comanda__obs">OBS: {item.observacao}</span>}
          </li>
        ))}
      </ul>
      <hr />
      {pedido.dataDesejada && <p className="comanda__destaque">PARA: {pedido.dataDesejada}</p>}
      {/* LGPD: no papel vai só o necessário. Primeiro nome sempre; telefone e endereço só na entrega. */}
      {pedido.clienteNome && <p>Cliente: {pedido.clienteNome.split(" ")[0]}</p>}
      {pedido.tipo === "entrega" && pedido.clienteTelefone && (
        <p>Tel: {pedido.clienteTelefone.replace(/^55/, "")}</p>
      )}
      {pedido.tipo === "entrega" && pedido.endereco && (
        <p>
          End.: {pedido.endereco}
          {pedido.bairro && ` - ${pedido.bairro}`}
          {pedido.referencia && ` (${pedido.referencia})`}
        </p>
      )}
      {pedido.taxaEntregaCentavos > 0 && <p>Taxa: {formatarPreco(pedido.taxaEntregaCentavos)}</p>}
      <p className="comanda__destaque">
        TOTAL: {pedido.totalCentavos === null ? "A CONFIRMAR" : formatarPreco(pedido.totalCentavos)}
      </p>
      <p className="comanda__rodape">.</p>
    </article>
  );
}
