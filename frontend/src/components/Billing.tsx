import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Clock } from "lucide-react";
import { api } from "../lib/api";
import { formatDate, formatMoney, todayIso } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import { Card, CardHeader } from "./ui/Card";
import { Badge, BadgeTone } from "./ui/Badge";
import { Skeleton } from "./ui/Skeleton";

export type BillingStatus = "ISENTA" | "TESTE" | "EM_DIA" | "VENCIDA" | "BLOQUEADA";

export interface BillingInfo {
  status: BillingStatus;
  dueDate: string | null;
  blockOn: string | null;
  fee: number;
  paymentInstructions: string | null;
  payments: { id: string; amount: string; months: number; coversFrom: string; coversUntil: string; createdAt: string }[];
}

export const BILLING_BADGE: Record<BillingStatus, { tone: BadgeTone; label: string }> = {
  ISENTA: { tone: "neutral", label: "Sem cobrança" },
  TESTE: { tone: "info", label: "Teste grátis" },
  EM_DIA: { tone: "ok", label: "Em dia" },
  VENCIDA: { tone: "warn", label: "Vencida" },
  BLOQUEADA: { tone: "bad", label: "Bloqueada" },
};

const daysUntil = (iso: string) => Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(`${todayIso()}T12:00:00`).getTime()) / 86_400_000);

/** Thin bar on top of every screen when the trial is ending or the fee is late. Only owners and managers see it. */
export function BillingBanner() {
  const { can } = useAuth();
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const allowed = can("settings.manage");

  useEffect(() => {
    if (allowed) api.get<BillingInfo>("/arena/assinatura").then((res) => setInfo(res.data)).catch(() => undefined);
  }, [allowed]);

  if (!info || !info.dueDate) return null;
  const left = daysUntil(info.dueDate);
  let tone = "bg-brand-soft text-brand";
  let text: string | null = null;
  if (info.status === "TESTE" && left <= 5) text = left === 0 ? "Seu teste grátis termina hoje." : `Seu teste grátis termina em ${left} ${left === 1 ? "dia" : "dias"}.`;
  if (info.status === "EM_DIA" && left <= 3) text = `A mensalidade do Arena180 vence em ${formatDate(info.dueDate, { day: "2-digit", month: "2-digit" })}.`;
  if (info.status === "VENCIDA") {
    tone = "bg-warn-soft text-warn";
    text = `A mensalidade venceu em ${formatDate(info.dueDate, { day: "2-digit", month: "2-digit" })}. A partir de ${formatDate(info.blockOn!, { day: "2-digit", month: "2-digit" })}, o sistema ficará disponível apenas para consulta.`;
  }
  if (info.status === "BLOQUEADA") {
    tone = "bg-bad-soft text-bad";
    text = "Mensalidade em atraso: o sistema está disponível apenas para consulta e as reservas on-line estão suspensas.";
  }
  if (!text) return null;
  const Icon = info.status === "TESTE" || info.status === "EM_DIA" ? Clock : AlertTriangle;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-4 py-2.5 text-sm font-medium ${tone} mb-5`} role="status">
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{text}</span>
      <Link to="/configuracoes#assinatura" className="font-semibold underline">
        Ver como pagar
      </Link>
    </div>
  );
}

/** Settings card: plan status, how to pay Arena180 and the payments already registered. */
export function SubscriptionCard() {
  const [info, setInfo] = useState<BillingInfo | null>(null);

  useEffect(() => {
    api.get<BillingInfo>("/arena/assinatura").then((res) => setInfo(res.data)).catch(() => undefined);
  }, []);

  if (info && info.status === "ISENTA") return null;
  const badge = info ? BILLING_BADGE[info.status] : null;

  return (
    <Card>
      <div id="assinatura" className="scroll-mt-24" />
      <CardHeader title="Assinatura do Arena180" description="Mensalidade referente ao uso do sistema." actions={badge && <Badge tone={badge.tone}>{badge.label}</Badge>} />
      {!info ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="space-y-4 text-sm">
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-ink-muted">Mensalidade</dt>
              <dd className="num mt-0.5 text-base font-semibold text-ink">{formatMoney(info.fee)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">{info.status === "TESTE" ? "Teste grátis até" : "Pago até"}</dt>
              <dd className="num mt-0.5 text-base font-semibold text-ink">{info.dueDate ? formatDate(info.dueDate) : "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Se não pagar, bloqueia em</dt>
              <dd className="num mt-0.5 text-base font-semibold text-ink">{info.blockOn ? formatDate(info.blockOn) : "—"}</dd>
            </div>
          </dl>
          <div className="rounded-lg border border-line bg-surface-sunken p-4">
            <p className="font-semibold text-ink">Como pagar</p>
            <p className="mt-1 whitespace-pre-line text-ink-soft">
              {info.paymentInstructions ?? "Entre em contato com o suporte do Arena180 para obter os dados de pagamento."}
            </p>
            <p className="mt-2 text-xs text-ink-muted">Após o pagamento, o suporte efetua o registro e o vencimento é atualizado nesta tela. Não há cobrança automática.</p>
          </div>
          {info.payments.length > 0 && (
            <div>
              <p className="mb-2 font-semibold text-ink">Pagamentos registrados</p>
              <ul className="divide-y divide-line-soft rounded-lg border border-line">
                {info.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                    <span className="text-ink-soft">
                      {formatDate(p.coversFrom)} a {formatDate(p.coversUntil)}
                    </span>
                    <span className="num font-semibold text-ink">{formatMoney(p.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
