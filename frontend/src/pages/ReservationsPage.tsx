import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, Search, SlidersHorizontal, X } from "lucide-react";
import { api } from "../lib/api";
import { Court, ReservationRow } from "../types";
import { errorMessage, formatDate, formatMoney, todayIso } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Input, Select } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { bookingStatusBadge } from "../components/ui/Badge";
import { useFeedback } from "../context/FeedbackContext";
import { useAuth } from "../context/AuthContext";
import { PaymentModal, paymentBadge } from "../components/PaymentModal";

type Range = "proximas" | "anteriores" | "todas";

export function ReservationsPage() {
  const { toast, confirm } = useFeedback();
  const { can } = useAuth();
  const [paying, setPaying] = useState<ReservationRow | null>(null);
  const [params, setParams] = useSearchParams();
  const [courts, setCourts] = useState<Court[]>([]);
  const [courtId, setCourtId] = useState("");
  const [status, setStatus] = useState("");
  const [range, setRange] = useState<Range>("proximas");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [reservations, setReservations] = useState<ReservationRow[] | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    api.get("/courts").then((res) => setCourts(res.data));
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const q = params.get("q") ?? "";
    if (q !== query) {
      setQuery(q);
      setRange("todas");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  function effectiveDates() {
    if (dateFrom || dateTo) return { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined };
    const today = todayIso();
    if (range === "proximas") return { dateFrom: today };
    if (range === "anteriores") return { dateTo: today };
    return {};
  }

  function load() {
    setReservations(null);
    api
      .get<ReservationRow[]>("/reservas", {
        params: {
          courtId: courtId || undefined,
          status: status || undefined,
          q: debouncedQuery || undefined,
          ...effectiveDates(),
        },
      })
      .then((res) => {
        const rows = res.data;
        // Upcoming games read best in calendar order; history newest first.
        if (range === "proximas" && !dateFrom && !dateTo) {
          rows.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
        }
        setReservations(rows);
      })
      .catch(() => setReservations([]));
  }

  useEffect(load, [courtId, status, range, dateFrom, dateTo, debouncedQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancelReservation(row: ReservationRow) {
    const ok = await confirm({
      title: "Cancelar esta reserva?",
      description: (
        <>
          {row.customerName} · {row.court.name} · {formatDate(row.date)} às {row.startTime}. O horário volta a ficar livre
          na página de agendamento.
        </>
      ),
      confirmLabel: "Cancelar reserva",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.put(`/reservas/${row.courtId}/${row.id}/cancel`);
      toast("Reserva cancelada");
      load();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível cancelar a reserva."), { tone: "error" });
    }
  }

  const filtered = Boolean(courtId || status || dateFrom || dateTo || query);
  function clear() {
    setCourtId("");
    setStatus("");
    setDateFrom("");
    setDateTo("");
    setQuery("");
    setParams({});
  }

  return (
    <div>
      <PageHeader title="Reservas" description="Reservas avulsas e jogos de mensalistas de todas as quadras." />

      <Card className="mb-4 p-4">
        <div className="mb-4 flex flex-wrap gap-1 rounded-lg bg-surface-sunken p-1 sm:inline-flex" role="tablist" aria-label="Período">
          {(
            [
              ["proximas", "Próximas"],
              ["anteriores", "Anteriores"],
              ["todas", "Todas"],
            ] as [Range, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              role="tab"
              aria-selected={range === value && !dateFrom && !dateTo}
              onClick={() => {
                setRange(value);
                setDateFrom("");
                setDateTo("");
              }}
              className={`flex-1 rounded-md px-4 py-1.5 text-sm font-semibold transition-colors sm:flex-none ${
                range === value && !dateFrom && !dateTo ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
          <div className="relative">
            <Input label="Cliente" placeholder="Nome ou telefone" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Search className="pointer-events-none absolute right-3 top-[38px] h-4 w-4 text-ink-faint" aria-hidden />
          </div>
          <Button className="lg:hidden" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
            {showFilters ? "Esconder filtros" : "Mais filtros"}
          </Button>
          <div className={`${showFilters ? "grid" : "hidden"} grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2 lg:contents`}>
          <Select label="Quadra" value={courtId} onChange={(e) => setCourtId(e.target.value)}>
            <option value="">Todas</option>
            {courts.map((court) => (
              <option key={court.id} value={court.id}>
                {court.name}
              </option>
            ))}
          </Select>
          <Select label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="CONFIRMADA">Confirmada</option>
            <option value="CANCELADA">Cancelada</option>
          </Select>
          <Input label="De" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <Input label="Até" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          {filtered && (
            <Button variant="ghost" onClick={clear} icon={<X className="h-4 w-4" />}>
              Limpar
            </Button>
          )}
        </div>
      </Card>

      {reservations === null ? (
        <Card>
          <SkeletonRows rows={6} />
        </Card>
      ) : reservations.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-5 w-5" />}
          title={filtered ? "Nenhuma reserva com esses filtros" : range === "proximas" ? "Nenhuma reserva marcada daqui para frente" : "Nenhuma reserva ainda"}
          description={filtered ? "Tente outro período ou limpe os filtros." : "Quando um cliente reservar pelo link, a reserva aparece aqui."}
          action={filtered ? <Button onClick={clear}>Limpar filtros</Button> : undefined}
        />
      ) : (
        <>
          <p className="mb-2 text-[13px] text-ink-muted">
            {reservations.length} {reservations.length === 1 ? "reserva" : "reservas"}
          </p>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-xl border border-line bg-surface-raised md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-sunken text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <th scope="col" className="px-4 py-3">Data</th>
                  <th scope="col" className="px-4 py-3">Horário</th>
                  <th scope="col" className="px-4 py-3">Quadra</th>
                  <th scope="col" className="px-4 py-3">Cliente</th>
                  <th scope="col" className="px-4 py-3 text-right">Valor</th>
                  <th scope="col" className="px-4 py-3">Situação</th>
                  <th scope="col" className="px-4 py-3">Pagamento</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((row) => (
                  <tr key={row.id} className="border-t border-line-soft">
                    <td className="num whitespace-nowrap px-4 py-3">{formatDate(row.date)}</td>
                    <td className="num whitespace-nowrap px-4 py-3">
                      {row.startTime}–{row.endTime}
                    </td>
                    <td className="px-4 py-3">{row.court.name}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{row.customerName}</div>
                      <div className="text-xs text-ink-muted">{row.customerPhone}</div>
                    </td>
                    <td className="num whitespace-nowrap px-4 py-3 text-right">{formatMoney(row.totalPrice)}</td>
                    <td className="px-4 py-3">{bookingStatusBadge(row.status, Boolean(row.subscriptionId))}</td>
                    <td className="px-4 py-3">{row.status === "CONFIRMADA" && paymentBadge(row.totalPrice, row.paidAmount)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {row.status === "CONFIRMADA" && can("bookings.manage") && (row.paidAmount ?? 0) < Number(row.totalPrice) && (
                        <Button size="sm" className="mr-2" onClick={() => setPaying(row)}>
                          Receber
                        </Button>
                      )}
                      {row.status !== "CANCELADA" && (
                        <Button size="sm" variant="danger" onClick={() => cancelReservation(row)}>
                          Cancelar
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile cards */}
          <ul className="space-y-2 md:hidden">
            {reservations.map((row) => (
              <li key={row.id} className="rounded-xl border border-line bg-surface-raised p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{row.customerName}</p>
                    <p className="num text-[13px] text-ink-muted first-letter:uppercase">
                      {formatDate(row.date, { weekday: "short", day: "2-digit", month: "2-digit" })} · {row.startTime}–{row.endTime}
                    </p>
                    <p className="text-[13px] text-ink-muted">{row.court.name}</p>
                  </div>
                  {bookingStatusBadge(row.status, Boolean(row.subscriptionId))}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="num text-sm font-semibold">{formatMoney(row.totalPrice)}</span>
                    {row.status === "CONFIRMADA" && paymentBadge(row.totalPrice, row.paidAmount)}
                  </span>
                  <span className="flex gap-2">
                    {row.status === "CONFIRMADA" && can("bookings.manage") && (row.paidAmount ?? 0) < Number(row.totalPrice) && (
                      <Button size="sm" onClick={() => setPaying(row)}>
                        Receber
                      </Button>
                    )}
                    {row.status !== "CANCELADA" && (
                      <Button size="sm" variant="danger" onClick={() => cancelReservation(row)}>
                        Cancelar
                      </Button>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <PaymentModal
        bookingId={paying?.id ?? null}
        title={paying ? `${paying.customerName} · ${paying.court.name} · ${formatDate(paying.date)} ${paying.startTime}` : ""}
        onClose={() => setPaying(null)}
        onChanged={load}
      />
    </div>
  );
}
