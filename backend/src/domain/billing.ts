import { addDaysIso } from "./time";

/** Days an arena keeps working normally after the due date. */
export const GRACE_DAYS = 7;
export const TRIAL_DAYS = 14;

export type BillingStatus = "ISENTA" | "TESTE" | "EM_DIA" | "VENCIDA" | "BLOQUEADA";

export interface BillingFields {
  monthlyFee: { toString(): string } | number;
  trialEndsAt: Date | null;
  paidUntil: Date | null;
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Where an arena stands with Arena180's monthly fee, on a given day.
 * An arena with fee 0 is never billed (all arenas created before billing).
 * After the due date it gets GRACE_DAYS, then it is blocked: staff can still
 * open and export everything, but cannot change data, and online booking pauses.
 */
export function billingState(q: BillingFields, today: string) {
  const fee = Number(q.monthlyFee.toString());
  const trialEnds = iso(q.trialEndsAt);
  const paidUntil = iso(q.paidUntil);
  if (fee <= 0) return { status: "ISENTA" as BillingStatus, dueDate: null, blockOn: null, fee };
  const dueDate = [trialEnds, paidUntil].filter(Boolean).sort().pop() ?? today;
  const blockOn = addDaysIso(dueDate, GRACE_DAYS + 1);
  let status: BillingStatus;
  if (dueDate >= today) status = paidUntil && paidUntil >= today ? "EM_DIA" : "TESTE";
  else status = today >= blockOn ? "BLOQUEADA" : "VENCIDA";
  return { status, dueDate, blockOn, fee };
}

/** Adds whole months to an ISO day, clamping to the month's last day (31/01 + 1 = 28/02). */
export function addMonthsIso(dateIso: string, months: number) {
  const [y, m, d] = dateIso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/** "Arena Beira-Rio" → "arena-beira-rio". */
export function slugify(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** Online booking pauses while the arena is blocked for non-payment. */
export function onlineBookingPaused(q: BillingFields, today: string) {
  return billingState(q, today).status === "BLOQUEADA";
}
