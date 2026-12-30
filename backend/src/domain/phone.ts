/**
 * Canonical form of a Brazilian phone: digits only, without the 55 country
 * code. "(11) 99999-0000", "+55 11 99999-0000" and "11999990000" are the same
 * person. Must match pg_temp.norm_phone in the customers migration.
 */
export function normalizePhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(digits)) return digits.slice(2);
  return digits;
}

/** Area codes (DDD) in use in Brazil, per Anatel. */
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51,
  53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94,
  95, 96, 97, 98, 99,
]);

/**
 * True for a normalized Brazilian number: a valid DDD followed by a mobile
 * (9 + 8 digits) or a landline (8 digits starting with 2 to 5).
 */
export function isValidPhone(normalized: string): boolean {
  const m = /^(\d{2})(\d{8,9})$/.exec(normalized);
  if (!m || !DDDS.has(Number(m[1]))) return false;
  const local = m[2]!;
  return local.length === 9 ? local[0] === "9" : /^[2-5]/.test(local);
}

export const PHONE_ERROR = "Telefone inválido. Informe DDD + número, como (11) 98888-7777.";
