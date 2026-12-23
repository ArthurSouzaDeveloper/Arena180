import { ReactNode } from "react";

export type BadgeTone = "ok" | "warn" | "bad" | "neutral" | "info" | "mens";

const tones: Record<BadgeTone, string> = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  neutral: "bg-surface-sunken text-ink-soft border border-line",
  info: "bg-brand-soft text-brand",
  mens: "bg-mens-soft text-mens",
};

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function bookingStatusBadge(status: string, isMensalista = false) {
  if (status === "CANCELADA") return <Badge tone="neutral">Cancelada</Badge>;
  if (status === "PENDENTE_PAGAMENTO") return <Badge tone="warn">Aguardando sinal</Badge>;
  return isMensalista ? <Badge tone="mens">Mensalista</Badge> : <Badge tone="ok">Confirmada</Badge>;
}
