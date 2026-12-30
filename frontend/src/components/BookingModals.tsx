import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, Check, CheckCheck, HandCoins, MessageCircle, Undo2, UserRound, UserX, X } from "lucide-react";
import { paymentBadge } from "./PaymentModal";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { AgendaCourt, CustomerListItem, ReservationRow } from "../types";
import { errorMessage, formatDate, formatDateTime, formatMoney, formatPhone, todayIso } from "../lib/format";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { Input, Select } from "./ui/Field";
import { Badge, bookingStatusBadge } from "./ui/Badge";

type Booking = Omit<ReservationRow, "court">;

/** Picks an existing customer by name or phone, or types a new one. */
export function CustomerPicker({
  value,
  onChange,
  phoneRequired = false,
}: {
  phoneRequired?: boolean;
  value: { customer?: Pick<CustomerListItem, "id" | "name" | "phone">; name: string; phone: string };
  onChange: (v: { customer?: Pick<CustomerListItem, "id" | "name" | "phone">; name: string; phone: string }) => void;
}) {
  const [results, setResults] = useState<CustomerListItem[]>([]);
  const [open, setOpen] = useState(false);
  const q = value.name.trim();

  useEffect(() => {
    if (value.customer || q.length < 2) {
      setResults([]);
      return;
    }
    const t = window.setTimeout(() => {
      api
        .get<{ customers: CustomerListItem[] }>("/clientes", { params: { q, limit: 5 } })
        .then((res) => setResults(res.data.customers))
        .catch(() => setResults([]));
    }, 200);
    return () => window.clearTimeout(t);
  }, [q, value.customer]);

  if (value.customer) {
    return (
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Cliente</p>
        <div className="flex items-center gap-3 rounded-lg border border-brand/40 bg-brand-soft px-3 py-2">
          <UserRound className="h-4 w-4 text-brand" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{value.customer.name}</span>
            <span className="block text-xs text-ink-muted">{formatPhone(value.customer.phone) || "Sem telefone"}</span>
          </span>
          <button type="button" aria-label="Trocar cliente" onClick={() => onChange({ name: "", phone: "" })} className="rounded p-1 text-ink-muted hover:bg-surface-raised">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="relative">
        <Input
          label="Cliente"
          placeholder="Nome ou telefone"
          value={value.name}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
          required
          minLength={2}
        />
        {open && results.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-line bg-surface-raised shadow-pop">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onChange({ customer: c, name: c.name, phone: c.phone ?? "" })}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-sunken"
                >
                  <span className="truncate font-medium text-ink">{c.name}</span>
                  <span className="num shrink-0 text-xs text-ink-muted">{formatPhone(c.phone)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Input
        label="Telefone (WhatsApp)"
        inputMode="tel"
        placeholder="(11) 98888-7777"
        value={value.phone}
        onChange={(e) => onChange({ ...value, phone: e.target.value })}
        required={phoneRequired}
        hint={phoneRequired ? "Obrigatório para mensalista: é por ele que o cliente acha os jogos dele." : "Opcional, mas ajuda a achar o cliente depois."}
      />
    </div>
  );
}

export interface QuickBookingDefaults {
  courtId?: string;
  date: string;
  startTime?: string;
}

export function QuickBookingModal({
  open,
  onClose,
  onCreated,
  courts,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (bookingId?: string) => void;
  courts: AgendaCourt[];
  defaults: QuickBookingDefaults;
}) {
  const { can } = useAuth();
  const { celebrate } = useFeedback();
  const [who, setWho] = useState<{ customer?: Pick<CustomerListItem, "id" | "name" | "phone">; name: string; phone: string }>({ name: "", phone: "" });
  const [courtId, setCourtId] = useState("");
  const [date, setDate] = useState(defaults.date);
  const [startTime, setStartTime] = useState("");
  const [slots, setSlots] = useState(1);
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const canSetPrice = can("courts.manage");

  useEffect(() => {
    if (!open) return;
    setWho({ name: "", phone: "" });
    setCourtId(defaults.courtId ?? courts[0]?.id ?? "");
    setDate(defaults.date);
    setStartTime(defaults.startTime ?? "");
    setSlots(1);
    setNotes("");
    setError("");
    setDone(false);
  }, [open, defaults, courts]);

  const court = courts.find((c) => c.id === courtId);
  useEffect(() => {
    if (court) setPrice(String(Number(court.hourlyRate) * slots));
  }, [court, slots]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/reservas", {
        courtId,
        date,
        startTime,
        slots,
        ...(who.customer ? { customerId: who.customer.id } : { customerName: who.name, customerPhone: who.phone || undefined }),
        ...(canSetPrice && price !== "" ? { price: Number(price) } : {}),
        notes: notes || undefined,
      });
      // The button turns green for a moment, then the badge drops and the slot lights up.
      setDone(true);
      await new Promise((r) => window.setTimeout(r, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 550));
      celebrate("Reserva marcada!", `${who.customer?.name ?? who.name} · ${startTime}`);
      onCreated(res.data?.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível reservar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nova reserva" description="Reserva registrada no balcão ou por telefone. O pagamento é realizado na arena.">
      <form onSubmit={submit} className="space-y-4">
        <CustomerPicker value={who} onChange={setWho} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Quadra" value={courtId} onChange={(e) => setCourtId(e.target.value)} required>
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.sport ? ` · ${c.sport}` : ""}
              </option>
            ))}
          </Select>
          <Input label="Data" type="date" min={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} required />
          <Input label="Início" type="time" step={300} value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
          <Select label="Duração" value={slots} onChange={(e) => setSlots(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "horário" : "horários"} ({(court?.slotMinutes ?? 60) * n} min)
              </option>
            ))}
          </Select>
          {canSetPrice ? (
            <Input
              label="Valor (R$)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              hint="Preenchido com o valor da quadra. Altere em caso de valor negociado."
            />
          ) : (
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Valor</p>
              <p className="num flex h-10 items-center text-sm font-semibold text-ink">{formatMoney(Number(court?.hourlyRate ?? 0) * slots)}</p>
            </div>
          )}
          <Input label="Observação" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Opcional" />
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={saving && !done}
            disabled={done}
            className={done ? "a180-pop !border-[#16A34A] !bg-[#16A34A] !opacity-100" : ""}
            icon={done ? <Check className="h-4 w-4" strokeWidth={3} /> : undefined}
          >
            {done ? "Marcada" : "Reservar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function BookingDetailModal({
  booking,
  courts,
  onClose,
  onChanged,
  onPay,
}: {
  booking: Booking | null;
  courts: AgendaCourt[];
  onClose: () => void;
  onChanged: () => void;
  onPay?: (booking: Booking) => void;
}) {
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState({ courtId: "", date: "", startTime: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (booking) {
      setMoving(false);
      setError("");
      setTarget({ courtId: booking.courtId, date: booking.date.slice(0, 10), startTime: booking.startTime });
    }
  }, [booking]);

  if (!booking) return null;
  const court = courts.find((c) => c.id === booking.courtId);
  const phoneDigits = booking.customerPhone.replace(/\D/g, "");
  const canManage = can("bookings.manage") && booking.status === "CONFIRMADA" && !booking.classGroupId;
  const awaitingDeposit = booking.status === "PENDENTE_PAGAMENTO" && Boolean(booking.holdExpiresAt);
  const started = new Date(`${booking.date.slice(0, 10)}T${booking.startTime}:00-03:00`) <= new Date();

  async function action(path: string, method: "post" | "delete", done: string) {
    if (!booking) return;
    try {
      await api[method](`/reservas/${booking.id}/${path}`);
      toast(done);
      onChanged();
      onClose();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    }
  }

  async function cancel() {
    if (!booking) return;
    const ok = await confirm({
      title: "Cancelar esta reserva?",
      description: `${booking.customerName} · ${court?.name ?? ""} · ${formatDate(booking.date)} às ${booking.startTime}. O horário será liberado.`,
      confirmLabel: "Cancelar reserva",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.put(`/reservas/${booking.courtId}/${booking.id}/cancel`);
      toast("Reserva cancelada");
      onChanged();
      onClose();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível cancelar."), { tone: "error" });
    }
  }

  async function move(e: FormEvent) {
    e.preventDefault();
    if (!booking) return;
    setSaving(true);
    setError("");
    try {
      await api.put(`/reservas/${booking.id}/remarcar`, target);
      toast("Reserva remarcada");
      onChanged();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível remarcar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="sm" title={booking.customerName} description={`${court?.name ?? ""} · ${formatDate(booking.date, { weekday: "long", day: "numeric", month: "long" })}`}>
      {moving ? (
        <form onSubmit={move} className="space-y-4">
          <Select label="Quadra" value={target.courtId} onChange={(e) => setTarget({ ...target, courtId: e.target.value })}>
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Data" type="date" min={todayIso()} value={target.date} onChange={(e) => setTarget({ ...target, date: e.target.value })} required />
            <Input label="Início" type="time" step={300} value={target.startTime} onChange={(e) => setTarget({ ...target, startTime: e.target.value })} required />
          </div>
          <p className="text-xs text-ink-muted">A duração e o valor serão mantidos.</p>
          {error && <p className="text-sm text-bad">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMoving(false)}>
              Voltar
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Remarcar
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="num text-lg font-bold text-ink">
              {booking.startTime}–{booking.endTime}
            </span>
            {bookingStatusBadge(booking.status, Boolean(booking.subscriptionId))}
            {booking.source === "BALCAO" && <Badge tone="info">Balcão</Badge>}
            {booking.status === "CONFIRMADA" && paymentBadge(booking.totalPrice, booking.paidAmount ?? 0)}
            {booking.noShowAt && <Badge tone="bad">Faltou</Badge>}
          </div>
          {awaitingDeposit && (
            <div className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2.5 text-sm text-ink">
              Este cliente possui faltas anteriores. A reserva será confirmada somente após o pagamento do sinal de{" "}
              <strong className="num">{formatMoney(booking.depositAmount)}</strong> até{" "}
              <strong className="num">{formatDateTime(booking.holdExpiresAt!)}</strong>. Caso não haja pagamento, o horário será liberado automaticamente.
            </div>
          )}
          {booking.classGroupId && (
            <Link to={`/turmas?abrir=${booking.classGroupId}&aula=${booking.id}`} className="block">
              <Button variant="primary" className="w-full">
                Abrir a turma e marcar presença
              </Button>
            </Link>
          )}
          {booking.noShowAt && (
            <p className="text-sm text-ink-muted">
              Falta marcada por {booking.noShowBy ?? "equipe"} em {formatDateTime(booking.noShowAt)}. O valor do jogo continua em aberto.
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-ink-muted">Telefone</dt>
              <dd className="num mt-0.5 text-ink">{formatPhone(booking.customerPhone) || "Não informado"}</dd>
            </div>
            {can("revenue.view") && (
              <div>
                <dt className="text-ink-muted">Valor</dt>
                <dd className="num mt-0.5 text-ink">{formatMoney(booking.totalPrice)}</dd>
              </div>
            )}
            {booking.notes && (
              <div className="col-span-2">
                <dt className="text-ink-muted">Observação</dt>
                <dd className="mt-0.5 text-ink">{booking.notes}</dd>
              </div>
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            {onPay && (canManage || (awaitingDeposit && can("bookings.manage"))) && (booking.paidAmount ?? 0) < Number(booking.totalPrice) && (
              <Button size="sm" variant="primary" icon={<HandCoins className="h-4 w-4" />} onClick={() => onPay(booking)}>
                {awaitingDeposit ? "Receber sinal" : "Receber"}
              </Button>
            )}
            {awaitingDeposit && can("bookings.manage") && (
              <Button size="sm" icon={<CheckCheck className="h-4 w-4" />} onClick={() => action("dispensar-sinal", "post", "Reserva confirmada sem sinal")}>
                Confirmar sem sinal
              </Button>
            )}
            {phoneDigits.length >= 10 && (
              <a href={`https://wa.me/55${phoneDigits}`} target="_blank" rel="noreferrer">
                <Button size="sm" icon={<MessageCircle className="h-4 w-4" />}>
                  WhatsApp
                </Button>
              </a>
            )}
            {booking.customerId && can("customers.manage") && (
              <Link to={`/clientes?abrir=${booking.customerId}`}>
                <Button size="sm" icon={<UserRound className="h-4 w-4" />}>
                  Ficha do cliente
                </Button>
              </Link>
            )}
          </div>
          {(canManage || (awaitingDeposit && can("bookings.manage"))) && (
            <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
              <div className="flex flex-wrap gap-2">
                {canManage && !started && (
                  <Button icon={<CalendarClock className="h-4 w-4" />} onClick={() => setMoving(true)}>
                    Remarcar
                  </Button>
                )}
                {canManage && started && !booking.noShowAt && (
                  <Button icon={<UserX className="h-4 w-4" />} onClick={() => action("falta", "post", "Falta marcada")}>
                    Marcar falta
                  </Button>
                )}
                {canManage && booking.noShowAt && (
                  <Button icon={<Undo2 className="h-4 w-4" />} onClick={() => action("falta", "delete", "Falta desfeita")}>
                    Desfazer falta
                  </Button>
                )}
              </div>
              {!booking.noShowAt && (
                <Button variant="danger" onClick={cancel}>
                  Cancelar reserva
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
