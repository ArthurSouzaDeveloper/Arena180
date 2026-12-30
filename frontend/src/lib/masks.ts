/** Brazilian area codes (DDD) in use. Kept in sync with backend/src/domain/phone.ts. */
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51,
  53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94,
  95, 96, 97, 98, 99,
]);

/** Digits of a phone, without the 55 country code, capped at 11 (DDD + 9 digits). */
export function phoneDigits(raw: string | null | undefined) {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  return d.slice(0, 11);
}

/** Formats while typing: (11) 98888-7777 for mobiles, (11) 3333-4444 for landlines. */
export function maskPhone(raw: string | null | undefined) {
  const d = phoneDigits(raw);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  const split = rest.length === 9 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}

/** Valid DDD followed by a mobile (9 + 8 digits) or a landline (8 digits starting with 2 to 5). */
export function isValidPhone(raw: string | null | undefined) {
  const d = phoneDigits(raw);
  const m = /^(\d{2})(\d{8,9})$/.exec(d);
  if (!m || !DDDS.has(Number(m[1]))) return false;
  const local = m[2]!;
  return local.length === 9 ? local[0] === "9" : /^[2-5]/.test(local);
}

export const PHONE_INVALID = "Telefone inválido. Informe DDD + número, como (11) 98888-7777.";

/**
 * Cleans what is typed in a money field: digits, one decimal comma and at
 * most two decimals. A dot is read as the decimal separator too.
 */
export function sanitizeMoney(raw: string, maxIntDigits = 6) {
  const s = raw.replace(/\./g, ",").replace(/[^\d,]/g, "");
  const [int = "", ...rest] = s.split(",");
  const intPart = int.replace(/^0+(?=\d)/, "").slice(0, maxIntDigits);
  if (rest.length === 0) return intPart;
  return `${intPart || "0"},${rest.join("").slice(0, 2)}`;
}

/** "1234,5" → "1234.5" (what the API expects). Empty stays empty. */
export function moneyToApi(display: string) {
  const s = display.replace(",", ".").replace(/\.$/, "");
  return s === "" ? "" : s;
}

/** API value ("120.00", 120) → "120,00" for the field. */
export function moneyFromApi(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(2).replace(".", ",");
}
