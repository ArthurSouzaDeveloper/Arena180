import { FormEvent, useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarX } from "lucide-react";
import { api } from "../lib/api";
import { BookingWithCourt } from "../types";
import { errorMessage, todayIso } from "../lib/format";
import { usePublicArena } from "../lib/useArena";
import { PublicShell } from "../components/PublicShell";
import { PublicBookingCard } from "../components/PublicBookingCard";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";
import { Alert } from "../components/ui/Alert";
import { EmptyState } from "../components/ui/EmptyState";

export function MyBookingsPage() {
  const { slug } = useParams<{ slug: string }>();
  const { arenaName, brand } = usePublicArena(slug);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BookingWithCourt[] | null>(null);
  const [tab, setTab] = useState<"proximas" | "anteriores">("proximas");
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  async function search(event?: FormEvent) {
    event?.preventDefault();
    if (!slug || !phone) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/booking/${slug}/my-bookings`, { params: { phone } });
      setBookings(res.data);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível buscar suas reservas."));
    } finally {
      setLoading(false);
    }
  }

  async function cancel(bookingId: string) {
    if (!slug) return;
    setCancellingId(bookingId);
    setError(null);
    try {
      await api.post(`/booking/${slug}/my-bookings/${bookingId}/cancel`, { phone });
      await search();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cancelar a reserva."));
    } finally {
      setCancellingId(null);
    }
  }

  const today = todayIso();
  const upcoming = (bookings ?? []).filter((b) => b.date.slice(0, 10) >= today).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  const past = (bookings ?? []).filter((b) => b.date.slice(0, 10) < today);
  const list = tab === "proximas" ? upcoming : past;

  return (
    <PublicShell arenaName={arenaName} brand={brand} privacyTo={`/agendar/${slug}/privacidade`} subtitle="Minhas reservas" backTo={`/agendar/${slug}`}>
      <form onSubmit={search} className="space-y-3">
        <Input
          label="Celular usado na reserva"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="(11) 99999-9999"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Button type="submit" variant="primary" loading={loading} className="w-full">
          Ver minhas reservas
        </Button>
      </form>

      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {bookings && (
        <div className="mt-6">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-sunken p-1" role="tablist">
            {(
              [
                ["proximas", `Próximas (${upcoming.length})`],
                ["anteriores", `Anteriores (${past.length})`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`rounded-lg py-2 text-sm font-semibold ${tab === value ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <EmptyState
              icon={<CalendarX className="h-5 w-5" />}
              title={tab === "proximas" ? "Nenhuma reserva marcada" : "Nenhuma reserva anterior"}
              description="Verifique se o telefone informado é o mesmo utilizado na reserva."
            />
          ) : (
            <ul className="space-y-2.5">
              {list.map((booking) => (
                <li key={booking.id}>
                  <PublicBookingCard
                    courtName={booking.court.name}
                    date={booking.date}
                    startTime={booking.startTime}
                    endTime={booking.endTime}
                    totalPrice={booking.totalPrice}
                    status={booking.status}
                    isMensalista={Boolean((booking as { subscriptionId?: string | null }).subscriptionId)}
                    footer={
                      booking.status !== "CANCELADA" && tab === "proximas" ? (
                        booking.cancellable ? (
                          <Button size="sm" variant="danger" loading={cancellingId === booking.id} onClick={() => cancel(booking.id)}>
                            Cancelar reserva
                          </Button>
                        ) : (
                          <p className="text-xs text-ink-muted">Prazo de cancelamento on-line encerrado. Entre em contato com a arena.</p>
                        )
                      ) : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </PublicShell>
  );
}
