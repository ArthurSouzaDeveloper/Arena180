import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { api } from "../lib/api";
import { ReportOverview } from "../types";
import { addDaysIso, formatDate, formatMoney, todayIso, WEEKDAYS_SHORT } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";
import { Skeleton } from "../components/ui/Skeleton";

type PeriodKey = "30d" | "mes" | "anterior" | "90d" | "custom";

function periodFor(key: PeriodKey, custom: { from: string; to: string }) {
  const today = todayIso();
  if (key === "30d") return { from: addDaysIso(today, -29), to: today };
  if (key === "90d") return { from: addDaysIso(today, -89), to: today };
  if (key === "mes") return { from: `${today.slice(0, 8)}01`, to: today };
  if (key === "anterior") {
    const last = addDaysIso(`${today.slice(0, 8)}01`, -1);
    return { from: `${last.slice(0, 8)}01`, to: last };
  }
  return custom;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[13px] font-medium text-ink-muted">{label}</p>
      <p className="num mt-1.5 text-[22px] font-bold tracking-tight text-ink sm:text-[26px]">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </Card>
  );
}

/** Horizontal bars for one measure; the value is written next to each bar. */
function Bars({ rows }: { rows: { label: string; value: number; display: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="mb-1 flex justify-between gap-3">
            <span className="truncate text-ink">{r.label}</span>
            <span className="num shrink-0 font-semibold text-ink">{r.display}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-sunken">
            <div className="h-2 rounded-full bg-brand" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value > 0 ? 4 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const BUCKETS = [0.06, 0.2, 0.4, 0.65, 0.9];
const bucket = (rate: number) => (rate === 0 ? 0 : rate < 25 ? 1 : rate < 50 ? 2 : rate < 75 ? 3 : 4);

/** Busy hours: one hue, lighter to darker. Hover shows the exact number. */
function Heatmap({ cells }: { cells: ReportOverview["heatmap"] }) {
  const [hover, setHover] = useState<ReportOverview["heatmap"][number] | null>(null);
  const hours = [...new Set(cells.map((c) => c.hour))].sort((a, b) => a - b);
  const days = [1, 2, 3, 4, 5, 6, 0];
  const at = (wd: number, h: number) => cells.find((c) => c.weekday === wd && c.hour === h);
  if (cells.length === 0) return <p className="text-sm text-ink-muted">Nenhum horário aberto no período.</p>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        <span>Menos cheio</span>
        {BUCKETS.map((a) => (
          <span key={a} className="h-3 w-5 rounded-sm border border-line" style={{ background: `rgb(var(--c-brand) / ${a})` }} />
        ))}
        <span>Mais cheio</span>
        <span className="num ml-auto text-ink-soft" aria-live="polite">
          {hover ? `${WEEKDAYS_SHORT[hover.weekday]} às ${String(hover.hour).padStart(2, "0")}h: ${hover.rate}% ocupado` : "Passe o mouse para ver cada horário"}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate" style={{ borderSpacing: 2 }} onMouseLeave={() => setHover(null)}>
          <thead>
            <tr>
              <th className="w-10" />
              {hours.map((h) => (
                <th key={h} className="num px-0.5 text-[11px] font-medium text-ink-muted">
                  {String(h).padStart(2, "0")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((wd) => (
              <tr key={wd}>
                <th className="pr-2 text-left text-xs font-medium text-ink-muted">{WEEKDAYS_SHORT[wd]}</th>
                {hours.map((h) => {
                  const c = at(wd, h);
                  if (!c) return <td key={h} className="h-8 min-w-[28px] rounded bg-stripes opacity-50" title="Fechado" />;
                  const b = bucket(c.rate);
                  return (
                    <td
                      key={h}
                      tabIndex={0}
                      onMouseEnter={() => setHover(c)}
                      onFocus={() => setHover(c)}
                      title={`${c.rate}%`}
                      className={`num h-8 min-w-[28px] cursor-default rounded text-center text-[10px] font-semibold ${b >= 3 ? "text-white" : "text-ink-soft"} ${hover === c ? "ring-2 ring-ink" : ""}`}
                      style={{ background: `rgb(var(--c-brand) / ${BUCKETS[b]})` }}
                    >
                      {c.rate >= 50 ? c.rate : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function toCsv(r: ReportOverview) {
  const lines = [
    ["Período", `${formatDate(r.from)} a ${formatDate(r.to)}`],
    ["Ocupação (%)", r.occupancy],
    ["Jogos", r.games],
    ["Receita das quadras", r.bookedRevenue],
    ["Vendas do bar", r.barRevenue],
    ["Cancelamentos", r.cancellations],
    ["Faltas", r.noShows],
    [],
    ["Quadra", "Jogos", "Receita", "Ocupação (%)"],
    ...r.courts.map((c) => [c.name, c.games, c.revenue, c.occupancy]),
    [],
    ["Cliente", "Jogos", "Total"],
    ...r.topCustomers.map((c) => [c.name, c.games, c.total]),
    [],
    ["Produto", "Quantidade", "Total"],
    ...r.topProducts.map((p) => [p.name, p.quantity, p.total]),
  ];
  return lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
}

export function ReportsPage() {
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [custom, setCustom] = useState({ from: addDaysIso(todayIso(), -29), to: todayIso() });
  const range = useMemo(() => periodFor(period, custom), [period, custom]);
  const [data, setData] = useState<ReportOverview | null>(null);

  useEffect(() => {
    setData(null);
    api.get<ReportOverview>("/relatorios", { params: range }).then((res) => setData(res.data));
  }, [range]);

  function download() {
    if (!data) return;
    const blob = new Blob(["\ufeff" + toCsv(data)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `relatorio-${data.from}-a-${data.to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Relatórios"
        description="Como as quadras estão sendo usadas e de onde vem o dinheiro. Valores vendidos no período; o que já entrou no caixa fica no Financeiro."
        actions={
          <Button icon={<Download className="h-4 w-4" />} onClick={download} disabled={!data}>
            Baixar planilha
          </Button>
        }
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className="inline-flex flex-wrap rounded-lg bg-surface-sunken p-1">
          {(
            [
              ["30d", "Últimos 30 dias"],
              ["mes", "Este mês"],
              ["anterior", "Mês passado"],
              ["90d", "90 dias"],
              ["custom", "Escolher"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setPeriod(k)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${period === k ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <div className="flex gap-2">
            <Input aria-label="De" type="date" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            <Input aria-label="Até" type="date" value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          </div>
        )}
      </div>

      {!data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Ocupação" value={`${data.occupancy}%`} hint={`${data.games} jogos no período`} />
            <Stat label="Receita das quadras" value={formatMoney(data.bookedRevenue)} hint="Reservas e mensalistas" />
            <Stat label="Vendas do bar" value={formatMoney(data.barRevenue)} hint="Comandas e rachas" />
            <Stat
              label="Faltas"
              value={`${data.noShowRate.toLocaleString("pt-BR")}%`}
              hint={`${data.noShows} ${data.noShows === 1 ? "falta" : "faltas"} · ${data.cancellations} ${data.cancellations === 1 ? "cancelamento" : "cancelamentos"}`}
            />
          </div>

          <Card>
            <CardHeader title="Horários mais cheios" description="Porcentagem das quadras ocupadas em cada dia da semana e hora." />
            <Heatmap cells={data.heatmap} />
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="De onde vêm as reservas" />
              <Bars
                rows={[
                  { label: "Pelo link", value: data.bySource.online, display: formatMoney(data.bySource.online) },
                  { label: "No balcão", value: data.bySource.balcao, display: formatMoney(data.bySource.balcao) },
                  { label: "Mensalistas", value: data.bySource.mensalistas, display: formatMoney(data.bySource.mensalistas) },
                ]}
              />
              <p className="mt-4 text-xs text-ink-muted">{data.newCustomers} clientes novos no período.</p>
            </Card>
            <Card>
              <CardHeader title="Por quadra" />
              {data.courts.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhuma quadra cadastrada.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-muted">
                      <th className="pb-2 font-semibold">Quadra</th>
                      <th className="pb-2 text-right font-semibold">Jogos</th>
                      <th className="pb-2 text-right font-semibold">Receita</th>
                      <th className="pb-2 text-right font-semibold">Ocupação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.courts.map((c) => (
                      <tr key={c.courtId} className="border-t border-line-soft">
                        <td className="py-2.5 text-ink">{c.name}</td>
                        <td className="num py-2.5 text-right">{c.games}</td>
                        <td className="num py-2.5 text-right">{formatMoney(c.revenue)}</td>
                        <td className="num py-2.5 text-right font-semibold">{c.occupancy}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Clientes que mais jogaram" />
              {data.topCustomers.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhum jogo no período.</p>
              ) : (
                <ol className="divide-y divide-line-soft text-sm">
                  {data.topCustomers.map((c, i) => (
                    <li key={c.customerId} className="flex items-center gap-3 py-2.5">
                      <span className="num w-5 text-ink-muted">{i + 1}</span>
                      <Link to={`/clientes?abrir=${c.customerId}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-brand">
                        {c.name}
                      </Link>
                      <span className="num text-ink-muted">{c.games} jogos</span>
                      <span className="num w-24 text-right font-semibold text-ink">{formatMoney(c.total)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
            <Card>
              <CardHeader title="Mais vendidos no bar" />
              {data.topProducts.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhuma venda no período.</p>
              ) : (
                <Bars rows={data.topProducts.map((p) => ({ label: `${p.name} · ${p.quantity} un`, value: p.total, display: formatMoney(p.total) }))} />
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
