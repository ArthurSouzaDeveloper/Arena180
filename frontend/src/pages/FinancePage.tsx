import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, HandCoins, Plus, ReceiptText, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useFeedback } from "../context/FeedbackContext";
import { CashSessionSummary, FinanceEntry, FinanceSummary, PaymentMethod } from "../types";
import { addDaysIso, errorMessage, formatDate, formatDateTime, formatMoney, METHOD_LABELS, todayIso } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input, Select } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { Skeleton, SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { PaymentModal } from "../components/PaymentModal";

type PeriodKey = "mes" | "anterior" | "7d" | "custom";

const EXPENSE_CATEGORIES = ["Aluguel", "Energia", "Água", "Internet", "Salários", "Manutenção", "Limpeza", "Bar e estoque", "Impostos", "Marketing", "Outros"];
const INCOME_CATEGORIES = ["Patrocínio", "Aluguel de espaço", "Evento", "Aula", "Outros"];

function periodFor(key: PeriodKey, custom: { from: string; to: string }) {
  const today = todayIso();
  if (key === "mes") return { from: `${today.slice(0, 8)}01`, to: today };
  if (key === "7d") return { from: addDaysIso(today, -6), to: today };
  if (key === "anterior") {
    const firstThis = `${today.slice(0, 8)}01`;
    const lastPrev = addDaysIso(firstThis, -1);
    return { from: `${lastPrev.slice(0, 8)}01`, to: lastPrev };
  }
  return custom;
}

function Stat({ label, value, tone, hint }: { label: string; value: string; tone?: "ok" | "bad" | "warn"; hint?: string }) {
  const color = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[13px] font-medium text-ink-muted">{label}</p>
      <p className={`num mt-1.5 text-[22px] font-bold tracking-tight sm:text-[26px] ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </Card>
  );
}

/** Daily money in and out, as paired thin bars on one axis, with a hover readout. */
function DailyChart({ series }: { series: FinanceSummary["series"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...series.map((d) => Math.max(d.received, d.expenses)));
  const h = 160;
  const shown = hover !== null ? series[hover] : null;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-ink-soft">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand" />
          Entradas
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-ink-faint" />
          Despesas
        </span>
        <span className="ml-auto num text-ink-muted" aria-live="polite">
          {shown
            ? `${formatDate(shown.date, { day: "2-digit", month: "2-digit" })}: entradas ${formatMoney(shown.received)} · despesas ${formatMoney(shown.expenses)}`
            : `Máximo no dia: ${formatMoney(max)}`}
        </span>
      </div>
      <div className="relative flex items-end gap-[2px] border-b border-line" style={{ height: h }} onMouseLeave={() => setHover(null)}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-line-soft" />
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line-soft" style={{ top: h / 2 }} />
        {series.map((d, i) => (
          <button
            key={d.date}
            type="button"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            aria-label={`${formatDate(d.date)}: entradas ${formatMoney(d.received)}, despesas ${formatMoney(d.expenses)}`}
            className={`relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t ${hover === i ? "bg-surface-sunken" : ""}`}
          >
            <span className="w-full max-w-[10px] rounded-t-[4px] bg-brand" style={{ height: `${(d.received / max) * 100}%` }} />
            <span className="w-full max-w-[10px] rounded-t-[4px] bg-ink-faint" style={{ height: `${(d.expenses / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-ink-muted">
        <span className="num">{series[0] && formatDate(series[0].date, { day: "2-digit", month: "2-digit" })}</span>
        <span className="num">{series.length > 0 && formatDate(series[series.length - 1].date, { day: "2-digit", month: "2-digit" })}</span>
      </div>
    </div>
  );
}

function EntryModal({ open, onClose, onSaved, initialType }: { open: boolean; onClose: () => void; onSaved: () => void; initialType: "DESPESA" | "RECEITA" }) {
  const { toast } = useFeedback();
  const today = todayIso();
  const [form, setForm] = useState({ type: initialType, category: "", description: "", amount: "", dueDate: today, paid: true, method: "PIX" as PaymentMethod, notes: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm({ type: initialType, category: "", description: "", amount: "", dueDate: today, paid: true, method: "PIX", notes: "" });
      setError("");
    }
  }, [open, initialType, today]);

  const categories = form.type === "DESPESA" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post("/financeiro/lancamentos", {
        type: form.type,
        category: form.category,
        description: form.description,
        amount: Number(form.amount),
        dueDate: form.dueDate,
        paidAt: form.paid ? (form.dueDate > today ? today : form.dueDate) : null,
        method: form.paid ? form.method : null,
        notes: form.notes || null,
      });
      toast(form.type === "DESPESA" ? "Despesa lançada" : "Receita lançada");
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível salvar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={form.type === "DESPESA" ? "Nova despesa" : "Nova receita"} description="Contas da arena e entradas que não são reservas nem rachas.">
      <form onSubmit={submit} className="space-y-4">
        <div className="inline-flex rounded-lg bg-surface-sunken p-1" role="radiogroup" aria-label="Tipo">
          {(["DESPESA", "RECEITA"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={form.type === t}
              onClick={() => setForm({ ...form, type: t, category: "" })}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold ${form.type === t ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}
            >
              {t === "DESPESA" ? "Despesa" : "Receita"}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Descrição" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required minLength={2} placeholder={form.type === "DESPESA" ? "Conta de luz de dezembro" : "Patrocínio da placa"} className="sm:col-span-2" />
          <Select label="Categoria" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required>
            <option value="">Escolha</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Input label="Valor (R$)" type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          <Input label="Vencimento" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} required />
          <Select label="Situação" value={form.paid ? "pago" : "pendente"} onChange={(e) => setForm({ ...form, paid: e.target.value === "pago" })}>
            <option value="pago">{form.type === "DESPESA" ? "Já paga" : "Já recebida"}</option>
            <option value="pendente">{form.type === "DESPESA" ? "A pagar" : "A receber"}</option>
          </Select>
          {form.paid && (
            <Select label="Forma" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>
              {Object.entries(METHOD_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function FinancePage() {
  const { toast, confirm } = useFeedback();
  const [periodKey, setPeriodKey] = useState<PeriodKey>("mes");
  const [custom, setCustom] = useState({ from: `${todayIso().slice(0, 8)}01`, to: todayIso() });
  const period = useMemo(() => periodFor(periodKey, custom), [periodKey, custom]);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [entries, setEntries] = useState<FinanceEntry[] | null>(null);
  const [tab, setTab] = useState<"receber" | "lancamentos">("receber");
  const [entryModal, setEntryModal] = useState<null | "DESPESA" | "RECEITA">(null);
  const [paying, setPaying] = useState<FinanceSummary["receivables"][number] | null>(null);
  const [closings, setClosings] = useState<CashSessionSummary[] | null>(null);
  useEffect(() => {
    api.get<CashSessionSummary[]>("/caixa/historico").then((res) => setClosings(res.data));
  }, []);

  function load() {
    setSummary(null);
    api.get<FinanceSummary>("/financeiro/resumo", { params: period }).then((res) => setSummary(res.data));
    api.get<FinanceEntry[]>("/financeiro/lancamentos", { params: period }).then((res) => setEntries(res.data));
  }
  useEffect(load, [period]); // eslint-disable-line react-hooks/exhaustive-deps

  async function markPaid(entry: FinanceEntry) {
    try {
      const today = todayIso();
      await api.put(`/financeiro/lancamentos/${entry.id}`, { paidAt: entry.dueDate.slice(0, 10) > today ? today : entry.dueDate.slice(0, 10) });
      toast("Marcado como pago");
      load();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível alterar."), { tone: "error" });
    }
  }

  async function remove(entry: FinanceEntry) {
    const ok = await confirm({ title: "Excluir este lançamento?", description: `${entry.description} · ${formatMoney(entry.amount)}. A exclusão será registrada na atividade.`, confirmLabel: "Excluir", danger: true });
    if (!ok) return;
    await api.delete(`/financeiro/lancamentos/${entry.id}`);
    toast("Lançamento excluído");
    load();
  }

  const s = summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financeiro"
        description="Entradas, despesas e o que os clientes ainda devem."
        actions={
          <>
            <Button onClick={() => setEntryModal("RECEITA")}>Nova receita</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEntryModal("DESPESA")}>
              Nova despesa
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg bg-surface-sunken p-1" role="tablist" aria-label="Período">
          {(
            [
              ["mes", "Este mês"],
              ["anterior", "Mês passado"],
              ["7d", "7 dias"],
              ["custom", "Escolher"],
            ] as [PeriodKey, string][]
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              aria-selected={periodKey === k}
              onClick={() => setPeriodKey(k)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-semibold ${periodKey === k ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}
            >
              {l}
            </button>
          ))}
        </div>
        {periodKey === "custom" && (
          <div className="flex gap-2">
            <Input aria-label="De" type="date" value={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            <Input aria-label="Até" type="date" value={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {s ? (
          <>
            <Stat label="Entradas" value={formatMoney(s.received)} hint={[
                ["reservas", s.receivedBreakdown.bookings],
                ["bar", s.receivedBreakdown.tabs],
                ["aulas", s.receivedBreakdown.classes],
                ["torneios", s.receivedBreakdown.tournaments],
                ["rachas", s.receivedBreakdown.rachas],
              ]
                .filter(([label, v]) => Number(v) > 0 || label === "reservas")
                .map(([label, v]) => `${formatMoney(v as number)} ${label}`)
                .join(" · ")} />
            <Stat label="Despesas" value={formatMoney(s.expenses)} />
            <Stat label="Saldo do período" value={formatMoney(s.balance)} tone={s.balance < 0 ? "bad" : "ok"} />
            <Stat label="A receber" value={formatMoney(s.receivablesTotal)} tone={s.receivablesTotal > 0 ? "warn" : undefined} hint={`${s.receivables.length} ${s.receivables.length === 1 ? "jogo" : "jogos"} sem pagamento completo`} />
          </>
        ) : (
          Array.from({ length: 4 }, (_, i) => (
            <Card key={i} className="p-4 sm:p-5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="mt-3 h-8 w-28" />
            </Card>
          ))
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title="Dia a dia" description={`${formatDate(period.from)} a ${formatDate(period.to)}`} />
          {s ? s.series.length > 0 ? <DailyChart series={s.series} /> : null : <Skeleton className="h-[180px] w-full" />}
        </Card>
        <Card>
          <CardHeader title="Por forma de pagamento" />
          {!s ? (
            <SkeletonRows rows={3} />
          ) : s.byMethod.length === 0 && s.receivedBreakdown.rachas === 0 ? (
            <p className="text-sm text-ink-muted">Nenhum recebimento registrado no período.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {s.byMethod.map((m) => (
                <li key={m.method} className="flex items-center justify-between">
                  <span className="text-ink-soft">{METHOD_LABELS[m.method]}</span>
                  <span className="num font-semibold text-ink">{formatMoney(m.total)}</span>
                </li>
              ))}
              {s.receivedBreakdown.rachas > 0 && (
                <li className="flex items-center justify-between">
                  <span className="text-ink-soft">Rachas fechadas</span>
                  <span className="num font-semibold text-ink">{formatMoney(s.receivedBreakdown.rachas)}</span>
                </li>
              )}
            </ul>
          )}
          {s && s.expensesByCategory.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-sm font-semibold text-ink">Despesas por categoria</h3>
              <ul className="space-y-2.5 text-sm">
                {s.expensesByCategory.map((c) => (
                  <li key={c.category} className="flex items-center justify-between">
                    <span className="text-ink-soft">{c.category}</span>
                    <span className="num font-semibold text-ink">{formatMoney(c.total)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      {s && s.upcomingBills.length > 0 && (
        <Card className="border-warn/40">
          <CardHeader title="Contas a pagar nos próximos 7 dias" description="Inclui as vencidas que ainda não foram marcadas como pagas." />
          <ul className="divide-y divide-line-soft">
            {s.upcomingBills.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                  <span className={`num block text-xs sm:w-24 sm:text-sm ${b.dueDate.slice(0, 10) < todayIso() ? "font-semibold text-bad" : "text-ink-muted"}`}>
                    {b.dueDate.slice(0, 10) < todayIso() ? "Venceu " : "Vence "}
                    {formatDate(b.dueDate, { day: "2-digit", month: "2-digit" })}
                  </span>
                  <span className="block truncate text-ink">{b.description}</span>
                </span>
                <span className="num font-semibold">{formatMoney(b.amount)}</span>
                <Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => markPaid(b as FinanceEntry)}>
                  Paguei
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="p-0">
        <div className="flex gap-1 border-b border-line px-5 pt-3" role="tablist">
          {(
            [
              ["receber", `A receber${s ? ` (${s.receivables.length})` : ""}`],
              ["lancamentos", "Despesas e receitas"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === k ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="p-5">
          {tab === "receber" ? (
            !s ? (
              <SkeletonRows rows={4} />
            ) : s.receivables.length === 0 ? (
              <EmptyState
                icon={<HandCoins className="h-5 w-5" />}
                title="Nenhum valor pendente"
                description={`Todos os jogos já realizados desde ${formatDate(s.financeStartDate)} estão pagos. Registre o pagamento pela agenda ou pela lista de reservas.`}
              />
            ) : (
              <ul className="divide-y divide-line-soft">
                {s.receivables.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 py-3 text-sm">
                    <span className="num hidden w-24 text-ink-muted sm:block">{formatDate(b.date)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-ink">{b.customerName}</span>
                        {b.subscriptionId && <Badge tone="mens">Mensalista</Badge>}
                        {b.noShowAt && <Badge tone="bad">Faltou</Badge>}
                      </span>
                      <span className="block text-xs text-ink-muted">
                        <span className="sm:hidden">{formatDate(b.date, { day: "2-digit", month: "2-digit" })} · </span>
                        {b.court.name} · {b.startTime}
                        {b.paidAmount > 0 ? ` · pagou ${formatMoney(b.paidAmount)}` : ""}
                      </span>
                    </span>
                    <span className="num font-semibold text-warn">{formatMoney(b.remaining)}</span>
                    <Button size="sm" variant="primary" onClick={() => setPaying(b)}>
                      Receber
                    </Button>
                  </li>
                ))}
              </ul>
            )
          ) : entries === null ? (
            <SkeletonRows rows={4} />
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="h-5 w-5" />}
              title="Nenhuma despesa ou receita lançada no período"
              description="Registre aluguel, energia, salários e demais despesas para acompanhar o saldo real da arena."
              action={<Button onClick={() => setEntryModal("DESPESA")}>Lançar despesa</Button>}
            />
          ) : (
            <ul className="divide-y divide-line-soft">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 text-sm">
                  <span className="num hidden w-24 text-ink-muted sm:block">{formatDate(e.dueDate)}</span>
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block truncate font-medium text-ink">{e.description}</span>
                    <span className="block text-xs text-ink-muted">
                      <span className="sm:hidden">{formatDate(e.dueDate, { day: "2-digit", month: "2-digit" })} · </span>
                      {e.category}
                      {e.method ? ` · ${METHOD_LABELS[e.method]}` : ""}
                    </span>
                  </span>
                  {e.paidAt ? <Badge tone="ok">{e.type === "DESPESA" ? "Paga" : "Recebida"}</Badge> : <Badge tone="warn">{e.type === "DESPESA" ? "A pagar" : "A receber"}</Badge>}
                  <span className={`num text-right font-semibold sm:w-28 ${e.type === "DESPESA" ? "text-ink" : "text-ok"}`}>
                    {e.type === "DESPESA" ? "− " : "+ "}
                    {formatMoney(e.amount)}
                  </span>
                  {!e.paidAt && (
                    <Button size="sm" onClick={() => markPaid(e)}>
                      {e.type === "DESPESA" ? "Paguei" : "Recebi"}
                    </Button>
                  )}
                  <button onClick={() => remove(e)} aria-label="Excluir lançamento" className="rounded p-1.5 text-ink-muted hover:bg-bad-soft hover:text-bad">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {closings && closings.length > 0 && (
        <Card>
          <CardHeader title="Fechamentos de caixa" description="Valor esperado em caixa e valor conferido em cada turno." />
          <ul className="divide-y divide-line-soft">
            {closings.slice(0, 10).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                <span className="num text-ink-muted">{formatDateTime(c.closedAt)}</span>
                <span className="min-w-0 flex-1 text-ink">{c.closedBy ?? ""}</span>
                <span className="num text-ink-soft">
                  esperado {formatMoney(c.expectedAmount)} · contado {formatMoney(c.countedAmount)}
                </span>
                {c.difference === 0 ? (
                  <Badge tone="ok">Bateu</Badge>
                ) : (
                  <Badge tone={c.difference < 0 ? "bad" : "warn"}>
                    {c.difference < 0 ? "Falta" : "Sobra"} {formatMoney(Math.abs(c.difference))}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-ink-muted">
        O Arena180 não recebe dinheiro por você: os pagamentos são feitos na arena e aqui fica o registro. Recebimentos de reservas entram pela{" "}
        <Link to="/agenda" className="font-semibold text-brand">
          agenda
        </Link>{" "}
        ou pela lista de reservas.
      </p>

      <EntryModal open={entryModal !== null} initialType={entryModal ?? "DESPESA"} onClose={() => setEntryModal(null)} onSaved={load} />
      <PaymentModal
        bookingId={paying?.id ?? null}
        title={paying ? `${paying.customerName} · ${paying.court.name} · ${formatDate(paying.date)} ${paying.startTime}` : ""}
        onClose={() => setPaying(null)}
        onChanged={load}
      />
    </div>
  );
}
