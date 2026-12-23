import { ReactNode } from "react";
import { formatDate, formatMoney } from "../lib/format";
import { Badge } from "./ui/Badge";

export function PublicBookingCard({
  courtName,
  date,
  startTime,
  endTime,
  totalPrice,
  status,
  isMensalista,
  footer,
}: {
  courtName: string;
  date: string;
  startTime: string;
  endTime: string;
  totalPrice: string;
  status: string;
  isMensalista?: boolean;
  footer?: ReactNode;
}) {
  const d = new Date(`${date.slice(0, 10)}T12:00:00`);
  return (
    <div className="rounded-xl border border-line bg-surface-raised p-4">
      <div className="flex gap-4">
        <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-sunken">
          <span className="num text-xl font-bold leading-none text-ink">{String(d.getDate()).padStart(2, "0")}</span>
          <span className="mt-1 text-[11px] font-semibold uppercase text-ink-muted">{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{courtName}</p>
          <p className="num text-[13px] text-ink-muted first-letter:uppercase">
            {formatDate(date, { weekday: "long" })} · {startTime}–{endTime} · {formatMoney(totalPrice)}
          </p>
          <div className="mt-2">
            {status === "CANCELADA" ? (
              <Badge tone="neutral">Cancelada</Badge>
            ) : status === "PENDENTE_PAGAMENTO" ? (
              <Badge tone="warn">Aguardando sinal</Badge>
            ) : isMensalista ? (
              <Badge tone="mens">Horário fixo</Badge>
            ) : (
              <Badge tone="ok">Confirmada</Badge>
            )}
          </div>
        </div>
      </div>
      {footer && <div className="mt-3 border-t border-line pt-3">{footer}</div>}
    </div>
  );
}
