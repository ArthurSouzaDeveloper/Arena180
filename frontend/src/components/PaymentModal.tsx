import { FormEvent, useEffect, useState } from "react";
import { Banknote, CreditCard, QrCode, Undo2, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { BookingPayments, PaymentMethod } from "../types";
import { errorMessage, formatDateTime, formatMoney, METHOD_LABELS } from "../lib/format";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { Input } from "./ui/Field";
import { Badge } from "./ui/Badge";
import { SkeletonRows } from "./ui/Skeleton";

const METHODS: { value: PaymentMethod; icon: typeof Banknote }[] = [
  { value: "PIX", icon: QrCode },
  { value: "DINHEIRO", icon: Banknote },
  { value: "CARTAO_DEBITO", icon: CreditCard },
  { value: "CARTAO_CREDITO", icon: CreditCard },
  { value: "OUTRO", icon: Wallet },
];

/** Small label for lists: Pago, Falta R$ X or A pagar. */
export function paymentBadge(total: number | string, paid = 0) {
  const t = Number(total);
  if (t <= 0) return null;
  if (paid >= t) return <Badge tone="ok">Pago</Badge>;
  if (paid > 0) return <Badge tone="warn">Falta {formatMoney(t - paid)}</Badge>;
  return <Badge tone="neutral">A pagar</Badge>;
}

export function PaymentModal({
  bookingId,
  title,
  onClose,
  onChanged,
}: {
  bookingId: string | null;
  title: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<BookingPayments | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function load() {
    if (!bookingId) return;
    api.get<BookingPayments>(`/reservas/${bookingId}/pagamentos`).then((res) => {
      setData(res.data);
      const suggested = res.data.depositDue ?? res.data.remaining;
      setAmount(suggested > 0 ? String(suggested) : "");
    });
  }

  useEffect(() => {
    setData(null);
    setNotes("");
    setError("");
    load();
  }, [bookingId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post(`/reservas/${bookingId}/pagamentos`, { amount: Number(amount), method, notes: notes || undefined });
      toast(`${formatMoney(Number(amount))} recebido no ${METHOD_LABELS[method]}`);
      onChanged();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível registrar o pagamento."));
    } finally {
      setSaving(false);
    }
  }

  async function voidPayment(id: string, value: string) {
    const ok = await confirm({
      title: "Estornar este pagamento?",
      description: `${formatMoney(value)} voltará a constar como valor a receber. O estorno será registrado no histórico.`,
      confirmLabel: "Estornar",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post(`/financeiro/pagamentos/${id}/estornar`);
      toast("Pagamento estornado");
      load();
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível estornar."), { tone: "error" });
    }
  }

  if (!bookingId) return null;

  return (
    <Modal open onClose={onClose} size="sm" title="Receber pagamento" description={title}>
      {!data ? (
        <SkeletonRows rows={3} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Total", data.total],
              ["Pago", data.paid],
              ["Falta", data.remaining],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-lg bg-surface-sunken px-2 py-2">
                <p className="text-xs text-ink-muted">{label}</p>
                <p className={`num text-[15px] font-bold ${label === "Falta" && Number(value) > 0 ? "text-warn" : "text-ink"}`}>{formatMoney(value as number)}</p>
              </div>
            ))}
          </div>

          {data.depositDue !== null && data.depositDue > 0 && (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-ink">
              Sinal pendente: <strong className="num">{formatMoney(data.depositDue)}</strong>. Ao receber o sinal, a reserva fica confirmada.
            </p>
          )}

          {data.payments.length > 0 && (
            <ul className="divide-y divide-line-soft rounded-lg border border-line text-sm">
              {data.payments.map((p) => (
                <li key={p.id} className={`flex items-center gap-2 px-3 py-2 ${p.voidedAt ? "text-ink-faint line-through" : ""}`}>
                  <span className="num font-semibold">{formatMoney(p.amount)}</span>
                  <span className="text-ink-muted">{METHOD_LABELS[p.method]}</span>
                  <span className="ml-auto text-xs text-ink-muted">
                    {formatDateTime(p.paidAt)}
                    {p.receivedBy ? ` · ${p.receivedBy.split(" ")[0]}` : ""}
                  </span>
                  {!p.voidedAt && can("finance.manage") && (
                    <button onClick={() => voidPayment(p.id, p.amount)} aria-label="Estornar" title="Estornar" className="rounded p-1 text-ink-muted hover:bg-bad-soft hover:text-bad">
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {data.remaining > 0 ? (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Forma de pagamento</p>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Forma de pagamento">
                  {METHODS.map(({ value, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={method === value}
                      onClick={() => setMethod(value)}
                      className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs font-semibold ${
                        method === value ? "border-brand bg-brand-soft text-brand" : "border-line-strong text-ink-soft hover:bg-surface-sunken"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {METHOD_LABELS[value]}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                label="Valor recebido (R$)"
                type="number"
                min="0.01"
                step="0.01"
                max={data.remaining}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                hint="É possível registrar um pagamento parcial e o restante posteriormente."
              />
              <Input label="Observação" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="Opcional" />
              {error && <p className="text-sm text-bad">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={onClose}>
                  Fechar
                </Button>
                <Button type="submit" variant="primary" loading={saving}>
                  Confirmar recebimento
                </Button>
              </div>
            </form>
          ) : (
            <p className="rounded-lg bg-ok-soft px-3 py-2 text-sm font-medium text-ok">Reserva paga.</p>
          )}
        </div>
      )}
    </Modal>
  );
}
