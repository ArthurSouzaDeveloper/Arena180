export const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatMoney(value: number | string | null | undefined) {
  return currency.format(Number(value ?? 0));
}

/** Formats an API date (ISO string whose first 10 chars are YYYY-MM-DD) without timezone shifts. */
export function formatDate(value: string, options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", options);
}

export function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function addDaysIso(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function errorMessage(err: unknown, fallback: string) {
  const anyErr = err as { response?: { data?: { message?: string } } };
  return anyErr?.response?.data?.message ?? fallback;
}

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Shows a stored phone (digits only) as (11) 98888-7777. */
export function formatPhone(value: string | null | undefined) {
  const d = (value ?? "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return value ?? "";
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export const ROLE_LABELS: Record<string, string> = {
  OWNER: "Dono",
  MANAGER: "Gerente",
  RECEPTION: "Recepção",
  SUPERADMIN: "Suporte",
};

export const ROLE_HINTS: Record<string, string> = {
  OWNER: "Acesso total, inclusive equipe e faturamento.",
  MANAGER: "Tudo da operação e o faturamento, menos a equipe.",
  RECEPTION: "Reservas, clientes e rachas. Não vê faturamento nem mexe em quadras e preços.",
};

export const METHOD_LABELS: Record<string, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  CARTAO_DEBITO: "Débito",
  CARTAO_CREDITO: "Crédito",
  OUTRO: "Outro",
};
