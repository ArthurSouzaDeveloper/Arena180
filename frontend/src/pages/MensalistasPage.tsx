import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarRange, ChevronLeft, ChevronRight, HandCoins, MessageCircle, MoreHorizontal, Pencil, Plus, UserRound, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { Court, CustomerListItem, MensalistaOverview, MensalistaRow, PaymentMethod } from "../types";
import { errorMessage, formatDate, formatMoney, formatPhone, METHOD_LABELS, todayIso, WEEKDAYS } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input, Select } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { CustomerPicker } from "../components/BookingModals";

const METHODS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"];

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function monthLabel(month: string) {
  const label = new Date(`${month}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function statusBadge(r: MensalistaRow) {
  if (r.games === 0) return <Badge tone="neutral">Sem jogos no mês</Badge>;
  if (r.remaining <= 0) return <Badge tone="ok">Mês pago</Badge>;
  if (r.paid > 0) return <Badge tone="warn">Falta {formatMoney(r.remaining)}</Badge>;
  return <Badge tone="neutral">A pagar {formatMoney(r.remaining)}</Badge>;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[13px] font-medium text-ink-muted">{label}</p>
      <p className={`num mt-1.5 text-[22px] font-bold tracking-tight sm:text-[26px] ${tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-ink"}`}>{value}</p>
    </Card>
  );
}

export function MensalistasPage() {
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [data, setData] = useState<MensalistaOverview | null>(null);
  const [courts, setCourts] = useState<Court[]>([]);
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<MensalistaRow | null>(null);
  const [pricing, setPricing] = useState<MensalistaRow | null>(null);
  const [menu, setMenu] = useState<string | null>(null);

  function load() {
    setData(null);
    api.get<MensalistaOverview>("/mensalistas", { params: { mes: month } }).then((res) => setData(res.data));
  }

  useEffect(load, [month]);
  useEffect(() => {
    api.get<Court[]>("/courts").then((res) => setCourts(res.data.filter((c) => c.active)));
  }, []);

  const groups = useMemo(() => {
    const byDay = new Map<number, MensalistaRow[]>();
    for (const r of data?.subscriptions ?? []) byDay.set(r.weekday, [...(byDay.get(r.weekday) ?? []), r]);
    // Monday first, Sunday last: how arenas think about the week.
    return [1, 2, 3, 4, 5, 6, 0].filter((d) => byDay.has(d)).map((d) => ({ weekday: d, rows: byDay.get(d)! }));
  }, [data]);

  async function cancel(r: MensalistaRow) {
    setMenu(null);
    const ok = await confirm({
      title: `Encerrar o horário fixo de ${r.customerName}?`,
      description: `${r.courtName} · ${WEEKDAYS[r.weekday]} às ${r.startTime}. Os jogos a partir de hoje serão cancelados e o horário, liberado. Os jogos já realizados permanecem no histórico.`,
      confirmLabel: "Encerrar horário fixo",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post(`/mensalistas/${r.id}/cancelar`);
      toast("Horário fixo encerrado");
      load();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível encerrar."), { tone: "error" });
    }
  }

  const t = data?.totals;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mensalistas"
        description="Horários fixos toda semana e a mensalidade de cada um."
        actions={
          can("bookings.manage") && (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              Novo mensalista
            </Button>
          )
        }
      />

      <div className="flex items-center gap-2">
        <Button size="sm" variant="ghost" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))} icon={<ChevronLeft className="h-4 w-4" />} />
        <span className="min-w-[150px] text-center text-[15px] font-semibold text-ink">{monthLabel(month)}</span>
        <Button size="sm" variant="ghost" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))} icon={<ChevronRight className="h-4 w-4" />} />
        {month !== todayIso().slice(0, 7) && (
          <Button size="sm" variant="ghost" onClick={() => setMonth(todayIso().slice(0, 7))}>
            Este mês
          </Button>
        )}
      </div>

      {t && t.expected !== undefined && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Mensalistas ativos" value={String(t.active)} />
          <Stat label="Previsto no mês" value={formatMoney(t.expected)} />
          <Stat label="Recebido" value={formatMoney(t.paid ?? 0)} tone="ok" />
          <Stat label="Falta receber" value={formatMoney(t.remaining ?? 0)} tone={(t.remaining ?? 0) > 0 ? "warn" : undefined} />
        </div>
      )}

      {!data ? (
        <Card>
          <SkeletonRows rows={5} />
        </Card>
      ) : data.subscriptions.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarRange className="h-6 w-6" />}
            title="Nenhum mensalista ainda"
            description="Mensalistas possuem horário fixo semanal. O cadastro pode ser feito aqui ou pelo próprio cliente no link de agendamento, e os jogos são lançados automaticamente na agenda."
            action={
              can("bookings.manage") && (
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                  Cadastrar o primeiro
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.weekday}>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-ink-muted">{WEEKDAYS[g.weekday]}</h2>
              <Card className="divide-y divide-line-soft p-0">
                {g.rows.map((r) => {
                  const phone = r.customerPhone.replace(/\D/g, "");
                  return (
                    <div key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="num flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-mens-soft text-mens">
                          <span className="text-[15px] font-bold leading-none">{r.startTime}</span>
                          <span className="mt-0.5 text-[10px] leading-none opacity-80">até {r.endTime}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">{r.customerName}</p>
                          <p className="truncate text-[13px] text-ink-muted">
                            {r.courtName} · <span className="num">{formatMoney(r.pricePerOccurrence)}</span> por jogo
                            {r.nextDate && <> · próximo {formatDate(r.nextDate, { day: "2-digit", month: "2-digit" })}</>}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <span className="num text-[13px] text-ink-muted">
                          {r.games} {r.games === 1 ? "jogo" : "jogos"} no mês
                        </span>
                        {r.noShows > 0 && <Badge tone="bad">{r.noShows === 1 ? "1 falta" : `${r.noShows} faltas`}</Badge>}
                        {statusBadge(r)}
                        {can("bookings.manage") && r.remaining > 0 && (
                          <Button size="sm" variant="primary" icon={<HandCoins className="h-4 w-4" />} onClick={() => setReceiving(r)}>
                            Receber mês
                          </Button>
                        )}
                        <div className="relative">
                          <Button size="sm" variant="ghost" aria-label="Mais ações" onClick={() => setMenu(menu === r.id ? null : r.id)} icon={<MoreHorizontal className="h-4 w-4" />} />
                          {menu === r.id && (
                            <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-xl border border-line bg-surface-raised py-1 shadow-lg" onMouseLeave={() => setMenu(null)}>
                              {r.customerId && can("customers.manage") && (
                                <Link to={`/clientes?abrir=${r.customerId}`} className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-surface-sunken">
                                  <UserRound className="h-4 w-4" /> Ficha do cliente
                                </Link>
                              )}
                              {phone.length >= 10 && (
                                <a href={`https://wa.me/55${phone}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-surface-sunken">
                                  <MessageCircle className="h-4 w-4" /> WhatsApp {formatPhone(r.customerPhone)}
                                </a>
                              )}
                              {can("courts.manage") && (
                                <button onClick={() => { setMenu(null); setPricing(r); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-surface-sunken">
                                  <Pencil className="h-4 w-4" /> Mudar valor por jogo
                                </button>
                              )}
                              {can("bookings.manage") && (
                                <button onClick={() => cancel(r)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-bad hover:bg-bad-soft">
                                  <XCircle className="h-4 w-4" /> Encerrar horário fixo
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
      )}

      {creating && <NewMensalistaModal courts={courts} onClose={() => setCreating(false)} onCreated={load} />}
      {receiving && <ReceiveMonthModal row={receiving} month={month} onClose={() => setReceiving(null)} onDone={load} />}
      {pricing && <PriceModal row={pricing} onClose={() => setPricing(null)} onDone={load} />}
    </div>
  );
}

function NewMensalistaModal({ courts, onClose, onCreated }: { courts: Court[]; onClose: () => void; onCreated: () => void }) {
  const { can } = useAuth();
  const { toast } = useFeedback();
  const [courtId, setCourtId] = useState(courts[0]?.id ?? "");
  const [weekday, setWeekday] = useState(new Date().getDay());
  const [startTime, setStartTime] = useState("");
  const [startDate, setStartDate] = useState(todayIso());
  const [price, setPrice] = useState("");
  const [who, setWho] = useState<{ customer?: Pick<CustomerListItem, "id" | "name" | "phone">; name: string; phone: string }>({ name: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const court = courts.find((c) => c.id === courtId);
  const hours = court?.hours.find((h) => h.weekday === weekday);
  const slots = useMemo(() => {
    if (!court || !hours || hours.closed) return [];
    const out: string[] = [];
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    for (let m = toMin(hours.openTime); m + court.slotMinutes <= toMin(hours.closeTime); m += court.slotMinutes) out.push(fmt(m));
    return out;
  }, [court, hours]);
  const defaultPrice = Number(court?.mensalistaHourlyRate ?? court?.hourlyRate ?? 0);

  useEffect(() => {
    if (!slots.includes(startTime)) setStartTime(slots[Math.floor(slots.length * 0.7)] ?? "");
  }, [slots, startTime]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post("/mensalistas", {
        courtId,
        weekday,
        startTime,
        startDate,
        ...(who.customer ? { customerId: who.customer.id } : { customerName: who.name, customerPhone: who.phone }),
        ...(can("courts.manage") && price ? { price: Number(price) } : {}),
      });
      toast(`${who.customer?.name ?? who.name} agora é mensalista`);
      onCreated();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cadastrar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="md" title="Novo mensalista" description="Os jogos dos próximos 30 dias são lançados imediatamente na agenda, e os seguintes são gerados automaticamente.">
      <form onSubmit={submit} className="space-y-4">
        <CustomerPicker value={who} onChange={setWho} phoneRequired />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Quadra" value={courtId} onChange={(e) => setCourtId(e.target.value)}>
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select label="Dia da semana" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <option key={d} value={d}>
                {WEEKDAYS[d]}
              </option>
            ))}
          </Select>
          <Select label="Horário" value={startTime} onChange={(e) => setStartTime(e.target.value)} disabled={slots.length === 0}>
            {slots.length === 0 ? (
              <option value="">Quadra fechada nesse dia</option>
            ) : (
              slots.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))
            )}
          </Select>
          <Input label="Começa em" type="date" min={todayIso()} value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          {can("courts.manage") && (
            <Input
              label="Valor por jogo (R$)"
              type="number"
              min={0}
              step="0.01"
              placeholder={defaultPrice ? String(defaultPrice) : ""}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              hint={`Se em branco, será aplicado o valor de mensalista da quadra (${formatMoney(defaultPrice)}).`}
            />
          )}
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!startTime || (!who.customer && who.name.trim().length < 2)}>
            Cadastrar mensalista
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReceiveMonthModal({ row, month, onClose, onDone }: { row: MensalistaRow; month: string; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setSaving(true);
    setError("");
    try {
      const res = await api.post<{ received: number }>(`/mensalistas/${row.id}/receber`, { month, method });
      toast(`Recebido ${formatMoney(res.data.received)} de ${row.customerName}`);
      onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível registrar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="sm" title="Receber mensalidade" description={`${row.customerName} · ${monthLabel(month)}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ["Jogos", String(row.games)],
            ["Pago", formatMoney(row.paid)],
            ["Falta", formatMoney(row.remaining)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-surface-sunken px-2 py-2">
              <p className="text-xs text-ink-muted">{label}</p>
              <p className={`num text-[15px] font-bold ${label === "Falta" ? "text-warn" : "text-ink"}`}>{value}</p>
            </div>
          ))}
        </div>
        {row.noShows > 0 && <p className="text-sm text-ink-muted">Os jogos com falta também são incluídos na mensalidade.</p>}
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Forma de pagamento</p>
          <div className="flex flex-wrap gap-1.5">
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${method === m ? "border-brand bg-brand-soft text-brand" : "border-line-strong text-ink-soft hover:bg-surface-sunken"}`}
              >
                {METHOD_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={saving} onClick={submit}>
            Receber {formatMoney(row.remaining)}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function PriceModal({ row, onClose, onDone }: { row: MensalistaRow; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [price, setPrice] = useState(String(row.pricePerOccurrence));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.put(`/mensalistas/${row.id}/valor`, { price: Number(price) });
      toast("Valor atualizado");
      onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível salvar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="sm" title="Alterar valor por jogo" description={`${row.customerName} · ${row.courtName}`}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Novo valor (R$)" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required autoFocus />
        <p className="text-sm text-ink-muted">Aplica-se aos jogos a partir de hoje. Jogos com pagamento registrado mantêm o valor anterior.</p>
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
