import { describe, expect, it } from "vitest";
import { isValidPhone, normalizePhone } from "../src/domain/phone";

describe("telefone brasileiro", () => {
  it.each(["(11) 98888-7777", "+55 11 98888-7777", "(11) 3333-4444", "21987654321", "(85) 2222-3333"])("aceita %s", (raw) => {
    expect(isValidPhone(normalizePhone(raw))).toBe(true);
  });

  it.each([
    ["curto", "1198888777"],
    ["longo", "119888877776"],
    ["DDD inexistente", "(20) 98888-7777"],
    ["celular sem o 9", "(11) 88888-7777"],
    ["fixo começando com 9", "(11) 9888-7777"],
    ["vazio", ""],
  ])("recusa %s", (_label, raw) => {
    expect(isValidPhone(normalizePhone(raw))).toBe(false);
  });
});
