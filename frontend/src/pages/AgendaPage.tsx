import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Ban, CalendarPlus, CircleCheck, ChevronLeft, ChevronRight, Plus, SquareDashedBottom, Tv } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { AgendaCourt, AgendaDay } from "../types";
import { addDaysIso, formatDate, todayIso } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { BookingDetailModal, QuickBookingDefaults, QuickBookingModal } from "../components/BookingModals";
import { PaymentModal } from "../components/PaymentModal";

type Booking = AgendaDay["bookings"][number];

const PX_PER_MIN = 1.1;

function toMin(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function toTime(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

interface Cell {
  start: number;
  end: number;
  kind: "free" | "booking" | "block" | "past";
  booking?: Booking;
  reason?: string | null;
}

/** Splits a court's opening hours into its bookable slots, bookings and blocks. */
function cellsFor(court: AgendaCourt, bookings: Booking[], isToday: boolean, isPast: boolean): Cell[] {
  if (!court.hours || court.hours.closed) return [];
  const open = toMin(court.hours.openTime);
  const close = toMin(court.hours.closeTime);
  const own = bookings.filter((b) => b.courtId === court.id);
  const blocks = court.blocks.map((b) => ({
    start: b.startTime ? toMin(b.startTime) : open,
    end: b.endTime ? toMin(b.endTime) : close,
    reason: b.reason,
  }));
  const cells: Cell[] = [
    ...own.map<Cell>((b) => ({ start: toMin(b.startTime), end: toMin(b.endTime), kind: "booking", booking: b })),
    ...blocks.map<Cell>((b) => ({ ...b, kind: "block" })),
  ];
  const now = nowMinutes();
  for (let t = open; t + court.slotMinutes <= close; t += court.slotMinutes) {
    const end = t + court.slotMinutes;
    if (cells.some((c) => c.kind !== "free" && c.kind !== "past" && t < c.end && end > c.start)) continue;
    const passed = isPast || (isToday && t < now);
    cells.push({ start: t, end, kind: passed ? "past" : "free" });
  }
  return cells.sort((a, b) => a.start - b.start);
}

/** Colour of a booking on the grid: waiting for a deposit, no-show, mensalista or a regular game. */
function bookingTone(b: { status: string; subscriptionId: string | null; noShowAt?: string | null; classGroupId?: string | null }) {
  if (b.classGroupId) return { box: "border-ok/30 bg-ok-soft", text: "text-ok", note: "aula" };
  if (b.status === "PENDENTE_PAGAMENTO") return { box: "border-dashed border-warn/60 bg-warn-soft", text: "text-warn", note: "aguardando sinal" };
  if (b.noShowAt) return { box: "border-bad/30 bg-bad-soft", text: "text-bad", note: "faltou" };
  if (b.subscriptionId) return { box: "border-mens/30 bg-mens-soft", text: "text-mens", note: "" };
  return { box: "border-brand/30 bg-brand-soft", text: "text-brand", note: "" };
}

export function AgendaPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const date = params.get("data") ?? todayIso();
  const [day, setDay] = useState<AgendaDay | null>(null);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [quick, setQuick] = useState<QuickBookingDefaults | null>(null);
  // The booking just made at the counter lights up for a moment.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2600);
    return () => window.clearTimeout(t);
  }, [flash]);
  const [paying, setPaying] = useState<Booking | null>(null);
  const [mobileCourt, setMobileCourt] = useState<string>("");
  const [, setTick] = useState(0);

  const today = todayIso();
  const isToday = date === today;
  const isPast = date < today;

  function setDate(d: string) {
    setParams(d === today ? {} : { data: d });
  }

  function load() {
    api.get<AgendaDay>("/reservas/agenda", { params: { date } }).then((res) => setDay(res.data));
  }
  useEffect(() => {
    setDay(null);
    load();
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep "now" and past slots current while the page stays open at the desk.
  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (document.visibilityState === "visible") load();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const courts = day?.courts ?? [];
  const openCourts = courts.filter((c) => c.hours && !c.hours.closed);
  const range = useMemo(() => {
    if (openCourts.length === 0) return null;
    const start = Math.min(...openCourts.map((c) => toMin(c.hours!.openTime)));
    const end = Math.max(...openCourts.map((c) => toMin(c.hours!.closeTime)));
    return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
  }, [openCourts]);

  useEffect(() => {
    if (!mobileCourt && openCourts[0]) setMobileCourt(openCourts[0].id);
  }, [openCourts, mobileCourt]);

  const canBook = can("bookings.manage") && !isPast;
  const quickDefaults = useMemo(() => quick ?? { date }, [quick, date]);
  const active = (day?.bookings ?? []).filter((b) => b.status !== "CANCELADA");
  const label = formatDate(date, { weekday: "long", day: "numeric", month: "long" });

  function openQuick(courtId?: string, start?: number) {
    setQuick({ courtId, date, startTime: start !== undefined ? toTime(start) : undefined });
  }

  return (
    <div>
      <PageHeader
        title="Agenda"
        description={
          <span className="first-letter:uppercase">
            {label}
            {day && ` · ${active.length} ${active.length === 1 ? "reserva" : "reservas"}`}
          </span>
        }
        actions={
          <>
            <Link to="/tv" title="Mostra os jogos de hoje numa TV da recepção">
              <Button icon={<Tv className="h-4 w-4" />}>Modo TV</Button>
            </Link>
            {canBook && courts.length > 0 && (
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openQuick()}>
                Nova reserva
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line-strong bg-surface-raised">
          <button aria-label="Dia anterior" onClick={() => setDate(addDaysIso(date, -1))} className="flex h-10 w-10 items-center justify-center text-ink-soft hover:bg-surface-sunken">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button aria-label="Próximo dia" onClick={() => setDate(addDaysIso(date, 1))} className="flex h-10 w-10 items-center justify-center border-l border-line text-ink-soft hover:bg-surface-sunken">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <Button onClick={() => setDate(today)} disabled={isToday}>
          Hoje
        </Button>
        <input
          type="date"
          aria-label="Escolher data"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-10 rounded-lg border border-line-strong bg-surface-raised px-3 text-sm text-ink"
        />
        <div className="ml-auto hidden items-center gap-4 text-xs text-ink-muted md:flex">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-brand/30 bg-brand-soft" />Avulsa</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-mens/30 bg-mens-soft" />Mensalista</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-ok/30 bg-ok-soft" />Aula</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-dashed border-warn/60 bg-warn-soft" />Aguardando sinal</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-stripes border border-line" />Bloqueado</span>
        </div>
      </div>

      {day === null ? (
        <Card>
          <Skeleton className="h-[420px] w-full" />
        </Card>
      ) : courts.length === 0 ? (
        <EmptyState
          icon={<SquareDashedBottom className="h-5 w-5" />}
          title="Nenhuma quadra cadastrada"
          description="Cadastre as quadras para gerar a agenda."
          action={
            can("courts.manage") ? (
              <Link to="/quadras">
                <Button>Cadastrar quadra</Button>
              </Link>
            ) : undefined
          }
        />
      ) : !range ? (
        <EmptyState icon={<Ban className="h-5 w-5" />} title="Todas as quadras estão fechadas nesse dia" description="Consulte o horário de funcionamento em Quadras." />
      ) : (
        <>
          {/* Desktop: courts side by side on a shared time axis */}
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface-raised md:block">
            <div className="grid min-w-full" style={{ gridTemplateColumns: `64px repeat(${courts.length}, minmax(170px, 1fr))` }}>
              <div className="sticky left-0 z-20 border-b border-line bg-surface-raised" />
              {courts.map((c) => (
                <div key={c.id} className="border-b border-l border-line px-3 py-2.5">
                  <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                  <p className="truncate text-xs text-ink-muted">
                    {c.sport ?? `${c.slotMinutes} min`}
                    {(!c.hours || c.hours.closed) && " · fechada"}
                  </p>
                </div>
              ))}

              <div className="sticky left-0 z-10 bg-surface-raised" style={{ height: (range.end - range.start) * PX_PER_MIN }}>
                {Array.from({ length: (range.end - range.start) / 60 }, (_, i) => (
                  <span key={i} className="num absolute right-2 -translate-y-1/2 text-[11px] text-ink-muted" style={{ top: i * 60 * PX_PER_MIN + (i === 0 ? 8 : 0) }}>
                    {toTime(range.start + i * 60)}
                  </span>
                ))}
              </div>

              {courts.map((c) => (
                <div key={c.id} className="relative border-l border-line" style={{ height: (range.end - range.start) * PX_PER_MIN }}>
                  {Array.from({ length: (range.end - range.start) / 60 }, (_, i) => (
                    <div key={i} className="absolute inset-x-0 border-t border-line-soft" style={{ top: i * 60 * PX_PER_MIN }} />
                  ))}
                  {(!c.hours || c.hours.closed) && <div className="absolute inset-0 bg-stripes opacity-60" />}
                  {cellsFor(c, active, isToday, isPast).map((cell) => {
                    const style = { top: (cell.start - range.start) * PX_PER_MIN + 2, height: (cell.end - cell.start) * PX_PER_MIN - 4 };
                    if (cell.kind === "booking" && cell.booking) {
                      const b = cell.booking;
                      const tone = bookingTone(b);
                      return (
                        <button
                          key={b.id}
                          onClick={() => setSelected(b)}
                          style={style}
                          className={`absolute inset-x-1.5 overflow-hidden rounded-lg border px-2.5 py-1.5 text-left transition-shadow hover:shadow-md ${tone.box} ${flash === b.id ? "a180-glow z-10" : ""}`}
                        >
                          <span className={`flex items-center gap-1 truncate text-[13px] font-semibold ${tone.text}`}>
                            <span className="truncate">{b.customerName}</span>
                            {(b.paidAmount ?? 0) >= Number(b.totalPrice) && <CircleCheck className="h-3.5 w-3.5 shrink-0 text-ok" aria-label="Pago" />}
                          </span>
                          <span className="num block text-[11px] text-ink-muted">
                            {b.startTime}–{b.endTime}
                            {tone.note ? ` · ${tone.note}` : b.source === "BALCAO" ? " · balcão" : ""}
                          </span>
                        </button>
                      );
                    }
                    if (cell.kind === "block") {
                      return (
                        <div key={`b${cell.start}`} style={style} className="absolute inset-x-1.5 flex items-start rounded-lg border border-line bg-stripes px-2.5 py-1.5">
                          <span className="truncate text-[12px] font-medium text-ink-muted">Bloqueado{cell.reason ? ` · ${cell.reason}` : ""}</span>
                        </div>
                      );
                    }
                    if (cell.kind === "free" && canBook) {
                      return (
                        <button
                          key={`f${cell.start}`}
                          style={style}
                          onClick={() => openQuick(c.id, cell.start)}
                          aria-label={`Reservar ${c.name} às ${toTime(cell.start)}`}
                          className="group absolute inset-x-1.5 flex items-center rounded-lg border border-dashed border-line px-2.5 text-[12px] text-ink-faint transition-colors hover:border-brand/50 hover:bg-brand-soft/60 hover:text-brand"
                        >
                          <span className="num">{toTime(cell.start)}</span>
                          <span className="ml-auto flex items-center gap-1 font-semibold opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                            <Plus className="h-3.5 w-3.5" /> Reservar
                          </span>
                        </button>
                      );
                    }
                    if (cell.kind === "past") {
                      return <div key={`p${cell.start}`} style={style} className="absolute inset-x-1.5 rounded-lg bg-surface-sunken/70" />;
                    }
                    return null;
                  })}
                  {isToday && nowMinutes() > range.start && nowMinutes() < range.end && (
                    <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-bad" style={{ top: (nowMinutes() - range.start) * PX_PER_MIN }} />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Mobile: one court at a time, as a list of slots */}
          <div className="md:hidden">
            <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 no-scrollbar">
              {openCourts.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setMobileCourt(c.id)}
                  className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold ${
                    mobileCourt === c.id ? "border-navy bg-navy text-white" : "border-line-strong bg-surface-raised text-ink-soft"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            {openCourts
              .filter((c) => c.id === mobileCourt)
              .map((c) => (
                <ul key={c.id} className="space-y-2">
                  {cellsFor(c, active, isToday, isPast)
                    // On a phone, today's free slots that already passed are just noise.
                    .filter((cell) => isPast || cell.kind !== "past")
                    .map((cell) => (
                    <li key={`${cell.kind}${cell.start}`}>
                      {cell.kind === "booking" && cell.booking ? (
                        <button
                          onClick={() => setSelected(cell.booking!)}
                          className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${bookingTone(cell.booking).box} ${flash === cell.booking.id ? "a180-glow" : ""}`}
                        >
                          <span className="num w-[52px] text-sm font-bold text-ink">{toTime(cell.start)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-ink">{cell.booking.customerName}</span>
                            <span className="num block text-xs text-ink-muted">
                              até {cell.booking.endTime}
                              {bookingTone(cell.booking).note
                                ? ` · ${bookingTone(cell.booking).note}`
                                : cell.booking.subscriptionId
                                  ? " · mensalista"
                                  : cell.booking.source === "BALCAO"
                                    ? " · balcão"
                                    : ""}
                            </span>
                          </span>
                        </button>
                      ) : cell.kind === "block" ? (
                        <div className="flex items-center gap-3 rounded-xl border border-line bg-stripes p-3">
                          <span className="num w-[52px] text-sm font-bold text-ink-muted">{toTime(cell.start)}</span>
                          <span className="text-sm text-ink-muted">Bloqueado{cell.reason ? ` · ${cell.reason}` : ""}</span>
                        </div>
                      ) : cell.kind === "free" && canBook ? (
                        <button onClick={() => openQuick(c.id, cell.start)} className="flex w-full items-center gap-3 rounded-xl border border-dashed border-line-strong p-3 text-left">
                          <span className="num w-[52px] text-sm font-bold text-ink">{toTime(cell.start)}</span>
                          <span className="flex-1 text-sm text-ink-muted">Livre</span>
                          <CalendarPlus className="h-4 w-4 text-brand" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-3 rounded-xl border border-line-soft p-3 opacity-60">
                          <span className="num w-[52px] text-sm font-bold text-ink-muted">{toTime(cell.start)}</span>
                          <span className="text-sm text-ink-muted">{cell.kind === "past" ? "Já passou" : "Livre"}</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </>
      )}

      <BookingDetailModal
        booking={selected}
        courts={courts}
        onClose={() => setSelected(null)}
        onChanged={load}
        onPay={(b) => {
          setSelected(null);
          setPaying(b);
        }}
      />
      <PaymentModal
        bookingId={paying?.id ?? null}
        title={paying ? `${paying.customerName} · ${paying.startTime}–${paying.endTime}` : ""}
        onClose={() => setPaying(null)}
        onChanged={load}
      />
      <QuickBookingModal open={quick !== null} onClose={() => setQuick(null)} onCreated={(id) => {
          load();
          if (id) setFlash(id);
        }} courts={courts} defaults={quickDefaults} />
    </div>
  );
}
