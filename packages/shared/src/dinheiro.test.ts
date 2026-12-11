import { describe, expect, it } from "vitest";
import { VALOR_MAXIMO_CENTAVOS, centavosValidos, formatarPreco } from "./dinheiro";

describe("formatarPreco", () => {
  it("mostra 'Sob consulta' quando a padaria ainda não definiu o preço", () => {
    expect(formatarPreco(null)).toBe("Sob consulta");
  });

  it("formata centavos em reais no padrão brasileiro", () => {
    expect(formatarPreco(1250)).toMatch(/^R\$\s12,50$/);
    expect(formatarPreco(0)).toMatch(/^R\$\s0,00$/);
    expect(formatarPreco(123456)).toMatch(/^R\$\s1\.234,56$/);
    expect(formatarPreco(VALOR_MAXIMO_CENTAVOS)).toMatch(/^R\$\s10\.000,00$/);
  });

  it("recusa valores negativos, fracionados ou acima do teto", () => {
    expect(() => formatarPreco(-1)).toThrow(RangeError);
    expect(() => formatarPreco(10.5)).toThrow(RangeError);
    expect(() => formatarPreco(Number.NaN)).toThrow(RangeError);
    expect(() => formatarPreco(VALOR_MAXIMO_CENTAVOS + 1)).toThrow(RangeError);
  });
});

describe("centavosValidos", () => {
  it("aceita só inteiros entre zero e o teto", () => {
    expect(centavosValidos(0)).toBe(true);
    expect(centavosValidos(VALOR_MAXIMO_CENTAVOS)).toBe(true);
    expect(centavosValidos(1.1)).toBe(false);
    expect(centavosValidos(Infinity)).toBe(false);
    expect(centavosValidos(-1)).toBe(false);
    expect(centavosValidos(Number.NaN)).toBe(false);
    expect(centavosValidos(VALOR_MAXIMO_CENTAVOS + 1)).toBe(false);
    expect(centavosValidos(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
  });
});
