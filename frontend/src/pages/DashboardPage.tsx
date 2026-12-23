import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, CheckCircle2, Circle, Link2, Package, SquareDashedBottom } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Court, DashboardSummary, Product, ReservationRow } from "../types";
import { formatDate, formatMoney, todayIso } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Skeleton, SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { Button } from "../components/ui/Button";
import { bookingStatusBadge } from "../components/ui/Badge";

function StatCard({ label, value, detail, loading }: { label: string; value: string; detail?: string; loading: boolean }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[13px] font-medium text-ink-muted">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-32" />
      ) : (
        <p className="num mt-1.5 text-[22px] font-bold tracking-tight text-ink sm:text-[28px]">{value}</p>
      )}
      {detail && !loading && <p className="mt-1 hidden text-xs text-ink-muted sm:block">{detail}</p>}
    </Card>
  );
}

function revenueDetail(b?: { bookings: number; rachas: number }) {
  if (!b) return undefined;
  return `${formatMoney(b.bookings)} em reservas · ${formatMoney(b.rachas)} em rachas`;
}

/** First-run guide: shown until the arena has a court and the link was shared. */
function SetupGuide({ courts, products }: { courts: Court[]; products: Product[] }) {
  const steps = [
    { done: courts.length > 0, label: "Cadastre sua primeira quadra", hint: "Nome, preço por horário e horário de funcionamento.", to: "/quadras", cta: "Cadastrar quadra", icon: SquareDashedBottom },
    { done: products.length > 0, label: "Cadastre os produtos do bar", hint: "Opcional. Eles aparecem na hora de fechar a racha.", to: "/produtos", cta: "Cadastrar produtos", icon: Package },
    { done: false, label: "Envie o link de agendamento", hint: "Seus clientes reservam sozinhos, sem precisar de login.", to: "/configuracoes", cta: "Ver link", icon: Link2 },
  ];
  return (
    <Card>
      <CardHeader title="Primeiros passos" description="Deixe a arena pronta para receber reservas." />
      <ol className="space-y-2">
        {steps.map((step) => (
          <li key={step.label} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-4 py-3">
            {step.done ? <CheckCircle2 className="h-5 w-5 text-ok" aria-label="Feito" /> : <Circle className="h-5 w-5 text-ink-faint" aria-label="A fazer" />}
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${step.done ? "text-ink-muted line-through" : "text-ink"}`}>{step.label}</p>
              <p className="text-xs text-ink-muted">{step.hint}</p>
            </div>
            {!step.done && (
              <Link to={step.to}>
                <Button size="sm" variant={step === steps.find((s) => !s.done) ? "primary" : "secondary"} icon={<step.icon className="h-4 w-4" />}>
                  {step.cta}
                </Button>
              </Link>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function DashboardPage() {
  const { quadra, user, can } = useAuth();
  const seesRevenue = can("revenue.view");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [today, setToday] = useState<ReservationRow[] | null>(null);
  const [courts, setCourts] = useState<Court[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    const day = todayIso();
    if (seesRevenue) api.get("/dashboard/summary").then((res) => setSummary(res.data));
    api.get("/reservas", { params: { dateFrom: day, dateTo: day } }).then((res) => setToday(res.data));
    api.get("/courts").then((res) => setCourts(res.data));
    api.get("/products").then((res) => setProducts(res.data));
  }, [seesRevenue]);

  const loading = summary === null;
  const activeToday = (today ?? [])
    .filter((b) => b.status !== "CANCELADA")
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const firstName = user?.name.split(" ")[0] ?? "";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Olá, ${firstName}`}
        description={`${quadra?.name ?? ""} · ${formatDate(todayIso(), { weekday: "long", day: "numeric", month: "long" })}`}
        actions={
          <Link to="/reservas">
            <Button variant="primary" icon={<CalendarCheck className="h-4 w-4" />}>
              Ver reservas
            </Button>
          </Link>
        }
      />

      {courts !== null && courts.length === 0 && can("courts.manage") && <SetupGuide courts={courts} products={products} />}

      {seesRevenue && (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Faturamento hoje" value={formatMoney(summary?.revenueToday)} detail={revenueDetail(summary?.breakdown.today)} loading={loading} />
        <StatCard label="Nesta semana" value={formatMoney(summary?.revenueWeek)} detail={revenueDetail(summary?.breakdown.week)} loading={loading} />
        <StatCard label="Neste mês" value={formatMoney(summary?.revenueMonth)} detail={revenueDetail(summary?.breakdown.month)} loading={loading} />
        <StatCard
          label="Reservas hoje"
          value={String(activeToday.length)}
          detail={summary ? `${summary.totalRachas} rachas fechadas no total` : undefined}
          loading={today === null}
        />
      </div>
      )}

      <Card>
        <CardHeader
          title="Jogos de hoje"
          description="Reservas confirmadas e mensalistas do dia, em ordem de horário."
          actions={
            <Link to="/reservas" className="text-sm font-semibold text-brand hover:text-brand-hover">
              Todas as reservas
            </Link>
          }
        />
        {today === null ? (
          <SkeletonRows rows={3} />
        ) : activeToday.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck className="h-5 w-5" />}
            title="Nenhum jogo marcado para hoje"
            description="As reservas feitas pelo link de agendamento aparecem aqui automaticamente."
            action={
              <Link to="/configuracoes">
                <Button size="sm" icon={<Link2 className="h-4 w-4" />}>
                  Copiar link de agendamento
                </Button>
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-line-soft">
            {activeToday.map((b) => (
              <li key={b.id} className="flex items-center gap-4 py-3">
                <span className="num w-12 shrink-0 text-sm font-semibold text-ink sm:w-[92px]">
                  {b.startTime}
                  <span className="hidden sm:inline">–{b.endTime}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{b.customerName}</span>
                  <span className="block truncate text-xs text-ink-muted">{b.court.name}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-4">
                  {seesRevenue && <span className="num text-sm text-ink-soft">{formatMoney(b.totalPrice)}</span>}
                  {bookingStatusBadge(b.status, Boolean(b.subscriptionId))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
