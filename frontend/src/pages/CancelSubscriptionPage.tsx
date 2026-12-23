import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Check, Repeat } from "lucide-react";
import { api } from "../lib/api";
import { Subscription } from "../types";
import { errorMessage, formatMoney, WEEKDAYS } from "../lib/format";
import { usePublicArena } from "../lib/useArena";
import { PublicShell } from "../components/PublicShell";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { Alert } from "../components/ui/Alert";
import { Skeleton } from "../components/ui/Skeleton";

export function CancelSubscriptionPage() {
  const { slug, subscriptionId } = useParams<{ slug: string; subscriptionId: string }>();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { arenaName, brand } = usePublicArena(slug);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    if (!slug || !subscriptionId || !token) {
      setError("Link de cancelamento inválido.");
      setLoading(false);
      return;
    }
    api
      .get(`/booking/${slug}/subscriptions/${subscriptionId}`, { params: { token } })
      .then((res) => setSubscription(res.data))
      .catch((err) => setError(errorMessage(err, "Horário fixo não encontrado.")))
      .finally(() => setLoading(false));
  }, [slug, subscriptionId, token]);

  async function handleCancel() {
    if (!slug || !subscriptionId) return;
    setCancelling(true);
    setError(null);
    try {
      await api.post(`/booking/${slug}/subscriptions/${subscriptionId}/cancel`, { token });
      setCancelled(true);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cancelar."));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <PublicShell arenaName={arenaName} brand={brand} privacyTo={`/agendar/${slug}/privacidade`} subtitle="Horário fixo" backTo={`/agendar/${slug}`}>
      {loading ? (
        <Skeleton className="h-32" />
      ) : cancelled ? (
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-ok-soft text-ok">
            <Check className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-xl font-bold">Horário fixo cancelado</h1>
          <p className="mt-1 text-sm text-ink-muted">Os próximos jogos foram liberados.</p>
          <Link to={`/agendar/${slug}`} className="mt-6 inline-block">
            <Button variant="primary">Voltar para a arena</Button>
          </Link>
        </div>
      ) : !subscription ? (
        <Alert tone="error">{error}</Alert>
      ) : (
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Cancelar seu horário fixo?</h1>
          <div className="flex items-center gap-4 rounded-xl border border-line bg-surface-raised p-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-mens-soft text-mens">
              <Repeat className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                Toda {WEEKDAYS[subscription.weekday].toLowerCase()} · {subscription.startTime}–{subscription.endTime}
              </p>
              <p className="num text-[13px] text-ink-muted">{formatMoney(subscription.pricePerOccurrence)} por jogo</p>
            </div>
            {subscription.status === "CANCELADA" ? <Badge>Cancelado</Badge> : <Badge tone="mens">Ativo</Badge>}
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          {subscription.status === "CANCELADA" ? (
            <Alert tone="info">Este horário fixo já está cancelado.</Alert>
          ) : (
            <Button variant="danger" loading={cancelling} onClick={handleCancel} className="h-12 w-full">
              Sim, cancelar horário fixo
            </Button>
          )}
        </div>
      )}
    </PublicShell>
  );
}
