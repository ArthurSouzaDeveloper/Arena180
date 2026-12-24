import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, CheckCircle2, Circle, Link2, Package, Palette, SquareDashedBottom, UserPlus, Users } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { DashboardSummary, ReservationRow } from "../types";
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
interface FirstSteps {
  slug: string;
  steps: { key: "quadra" | "reserva" | "marca" | "clientes" | "equipe"; done: boolean }[];
}

const STEP_INFO: Record<FirstSteps["steps"][number]["key"], { label: string; hint: string; to: string; cta: string; icon: typeof Package }> = {
  quadra: { label: "Cadastre suas quadras", hint: "Defina nome, valor por horário e horário de funcionamento.", to: "/quadras", cta: "Cadastrar quadra", icon: SquareDashedBottom },
  marca: { label: "Defina a identidade visual da arena", hint: "Logotipo e cor exibidos na página pública de reservas.", to: "/configuracoes", cta: "Personalizar", icon: Palette },
  clientes: { label: "Importe seus clientes", hint: "Importação por planilha ou cadastro individual no balcão.", to: "/clientes?importar=1", cta: "Importar planilha", icon: Users },
  equipe: { label: "Convide sua equipe", hint: "Acesso individual, com perfil de gerente ou recepção.", to: "/configuracoes", cta: "Convidar", icon: UserPlus },
  reserva: { label: "Divulgue o link de agendamento", hint: "Os clientes realizam reservas on-line, sem necessidade de login.", to: "/configuracoes", cta: "Ver link", icon: Link2 },
};

const HIDE_KEY = "arena180:primeiros-passos-ocultos";

/** Checklist for a new arena, built from what the arena already has. */
function SetupGuide() {
  const [data, setData] = useState<FirstSteps | null>(null);
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === "1");

  useEffect(() => {
    if (!hidden) api.get<FirstSteps>("/arena/primeiros-passos").then((res) => setData(res.data)).catch(() => undefined);
  }, [hidden]);

  if (hidden || !data || data.steps.every((s) => s.done)) return null;
  const order: FirstSteps["steps"][number]["key"][] = ["quadra", "marca", "clientes", "equipe", "reserva"];
  const steps = order.map((key) => ({ key, done: data.steps.find((s) => s.key === key)?.done ?? false, ...STEP_INFO[key] }));
  const next = steps.find((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <Card>
      <CardHeader
        title="Primeiros passos"
        description={`${doneCount} de ${steps.length} etapas concluídas. Conclua a configuração para começar a receber reservas.`}
        actions={
          <button
            onClick={() => {
              localStorage.setItem(HIDE_KEY, "1");
              setHidden(true);
            }}
            className="text-xs font-medium text-ink-muted hover:text-ink"
          >
            Ocultar
          </button>
        }
      />
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
        <div className="h-full rounded-full bg-ok" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="space-y-2">
        {steps.map((step) => (
          <li key={step.key} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-4 py-3">
            {step.done ? <CheckCircle2 className="h-5 w-5 text-ok" aria-label="Feito" /> : <Circle className="h-5 w-5 text-ink-faint" aria-label="A fazer" />}
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${step.done ? "text-ink-muted line-through" : "text-ink"}`}>{step.label}</p>
              <p className="text-xs text-ink-muted">{step.hint}</p>
            </div>
            {!step.done && (
              <Link to={step.to}>
                <Button size="sm" variant={step === next ? "primary" : "secondary"} icon={<step.icon className="h-4 w-4" />}>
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

  useEffect(() => {
    const day = todayIso();
    if (seesRevenue) api.get("/dashboard/summary").then((res) => setSummary(res.data));
    api.get("/reservas", { params: { dateFrom: day, dateTo: day } }).then((res) => setToday(res.data));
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
          <Link to="/agenda">
            <Button variant="primary" icon={<CalendarCheck className="h-4 w-4" />}>
              Abrir agenda
            </Button>
          </Link>
        }
      />

      {can("settings.manage") && <SetupGuide />}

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
            <Link to="/agenda" className="text-sm font-semibold text-brand hover:text-brand-hover">
              Ver na agenda
            </Link>
          }
        />
        {today === null ? (
          <SkeletonRows rows={3} />
        ) : activeToday.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck className="h-5 w-5" />}
            title="Nenhum jogo marcado para hoje"
            description="As reservas realizadas pelo link de agendamento são exibidas aqui automaticamente."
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
