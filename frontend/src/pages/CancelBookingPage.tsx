import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";
import { api } from "../lib/api";
import { BookingWithCourt } from "../types";
import { errorMessage } from "../lib/format";
import { usePublicArena } from "../lib/useArena";
import { PublicShell } from "../components/PublicShell";
import { PublicBookingCard } from "../components/PublicBookingCard";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Alert";
import { Skeleton } from "../components/ui/Skeleton";

export function CancelBookingPage() {
  const { slug, bookingId } = useParams<{ slug: string; bookingId: string }>();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { arenaName, brand } = usePublicArena(slug);
  const [booking, setBooking] = useState<BookingWithCourt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    if (!slug || !bookingId || !token) {
      setError("Link de cancelamento inválido.");
      setLoading(false);
      return;
    }
    api
      .get(`/booking/${slug}/bookings/${bookingId}`, { params: { token } })
      .then((res) => setBooking(res.data))
      .catch((err) => setError(errorMessage(err, "Reserva não encontrada.")))
      .finally(() => setLoading(false));
  }, [slug, bookingId, token]);

  async function handleCancel() {
    if (!slug || !bookingId) return;
    setCancelling(true);
    setError(null);
    try {
      await api.post(`/booking/${slug}/bookings/${bookingId}/cancel`, { token });
      setCancelled(true);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cancelar a reserva."));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <PublicShell arenaName={arenaName} brand={brand} privacyTo={`/agendar/${slug}/privacidade`} subtitle="Cancelar reserva" backTo={`/agendar/${slug}`}>
      {loading ? (
        <Skeleton className="h-32" />
      ) : cancelled ? (
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-ok-soft text-ok">
            <Check className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-xl font-bold">Reserva cancelada</h1>
          <p className="mt-1 text-sm text-ink-muted">O horário foi liberado.</p>
          <Link to={`/agendar/${slug}`} className="mt-6 inline-block">
            <Button variant="primary">Reservar outro horário</Button>
          </Link>
        </div>
      ) : !booking ? (
        <Alert tone="error">{error}</Alert>
      ) : (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Cancelar esta reserva?</h1>
          <PublicBookingCard
            courtName={booking.court.name}
            date={booking.date}
            startTime={booking.startTime}
            endTime={booking.endTime}
            totalPrice={booking.totalPrice}
            status={booking.status}
          />
          {error && <Alert tone="error">{error}</Alert>}
          {booking.status !== "CONFIRMADA" ? (
            <Alert tone="info">Esta reserva já está cancelada.</Alert>
          ) : booking.cancellable ? (
            <Button variant="danger" loading={cancelling} onClick={handleCancel} className="h-12 w-full">
              Sim, cancelar reserva
            </Button>
          ) : (
            <Alert tone="warn">
              O cancelamento pelo link é permitido até {booking.cancelMinHoursBefore} horas antes do jogo. Para cancelar agora, entre em
              contato diretamente com a arena.
            </Alert>
          )}
        </div>
      )}
    </PublicShell>
  );
}
