/** Teto de segurança para qualquer valor monetário do sistema: R$ 10.000,00. */
export const VALOR_MAXIMO_CENTAVOS = 1_000_000;

const formatador = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function centavosValidos(valor: number): boolean {
  return Number.isSafeInteger(valor) && valor >= 0 && valor <= VALOR_MAXIMO_CENTAVOS;
}

/**
 * Formata centavos inteiros como "R$ 12,50".
 * `null` significa preço ainda não definido pela padaria e vira "Sob consulta".
 */
export function formatarPreco(centavos: number | null): string {
  if (centavos === null) return "Sob consulta";
  if (!centavosValidos(centavos)) throw new RangeError("Valor em centavos inválido");
  return formatador.format(centavos / 100);
}
