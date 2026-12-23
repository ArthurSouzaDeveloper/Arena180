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
