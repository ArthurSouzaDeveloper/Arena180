import { FormEvent, useEffect, useState } from "react";
import { Ban, CalendarCheck, Clock, Plus, Repeat, Settings2, SquareDashedBottom, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { Booking, Court, CourtHours, Subscription } from "../types";
import { errorMessage, formatDate, formatMoney, WEEKDAYS } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Checkbox, Input, Select } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { Modal } from "../components/ui/Modal";
import { Skeleton, SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { Alert } from "../components/ui/Alert";
import { useFeedback } from "../context/FeedbackContext";
import { ImageField } from "../components/ui/ImageField";
import { IntegerInput, MoneyInput } from "../components/ui/NumberFields";

export const SPORTS = ["Futebol society", "Futsal", "Beach tennis", "Vôlei de praia", "Futevôlei", "Padel", "Tênis", "Vôlei", "Basquete", "Poliesportiva"];

interface CourtForm {
  name: string;
  hourlyRate: string;
  slotMinutes: string;
  extraBlockMinutes: string;
  extraBlockPrice: string;
  mensalistaHourlyRate: string;
  sport: string;
  description: string;
}

const EMPTY_FORM: CourtForm = { description: "", sport: "", name: "", hourlyRate: "", slotMinutes: "60", extraBlockMinutes: "", extraBlockPrice: "", mensalistaHourlyRate: "" };

function formFromCourt(court: Court): CourtForm {
  return {
    name: court.name,
    hourlyRate: String(Number(court.hourlyRate)),
    slotMinutes: String(court.slotMinutes),
    extraBlockMinutes: court.extraBlockMinutes ? String(court.extraBlockMinutes) : "",
    extraBlockPrice: court.extraBlockPrice ? String(Number(court.extraBlockPrice)) : "",
    mensalistaHourlyRate: court.mensalistaHourlyRate ? String(Number(court.mensalistaHourlyRate)) : "",
    sport: court.sport ?? "",
    description: court.description ?? "",
  };
}

function payloadFromForm(form: CourtForm) {
  return {
    name: form.name.trim(),
    hourlyRate: Number(form.hourlyRate),
    slotMinutes: Number(form.slotMinutes),
    extraBlockMinutes: form.extraBlockMinutes ? Number(form.extraBlockMinutes) : 0,
    extraBlockPrice: form.extraBlockPrice ? Number(form.extraBlockPrice) : undefined,
    mensalistaHourlyRate: form.mensalistaHourlyRate ? Number(form.mensalistaHourlyRate) : null,
    sport: form.sport || null,
    description: form.description.trim() || null,
  };
}

function CourtFormFields({ form, onChange }: { form: CourtForm; onChange: (f: CourtForm) => void }) {
  const set = (key: keyof CourtForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...form, [key]: e.target.value });
  const custom = form.sport !== "" && !SPORTS.includes(form.sport);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input label="Nome" required value={form.name} onChange={set("name")} placeholder="Society 1" />
      <Select label="Modalidade" value={form.sport} onChange={set("sport")} hint="Exibida na agenda e na página de agendamento.">
        <option value="">Não informar</option>
        {SPORTS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
        {custom && <option value={form.sport}>{form.sport}</option>}
      </Select>
      <Input
        label="Descrição curta"
        value={form.description}
        onChange={set("description")}
        maxLength={60}
        placeholder="Ex.: Areia · coberta · iluminada"
        hint="Exibida abaixo do nome na página de agendamento."
        className="sm:col-span-2"
      />
      <MoneyInput label="Preço por horário (R$)" required min={0.01} value={form.hourlyRate} onValueChange={(v) => onChange({ ...form, hourlyRate: v })} hint="Valor cobrado por cada horário reservado." />
      <IntegerInput label="Duração do horário (min)" required min={5} max={480} value={form.slotMinutes} onValueChange={(v) => onChange({ ...form, slotMinutes: v })} hint="Ex.: 60 = 1 hora, 90 = 1h30." />
      <IntegerInput label="Tempo extra opcional (min)" min={0} max={480} value={form.extraBlockMinutes} onValueChange={(v) => onChange({ ...form, extraBlockMinutes: v })} hint="Tempo adicional opcional para o cliente. Deixe em branco para não oferecer." />
      <MoneyInput label="Preço do tempo extra (R$)" min={0} value={form.extraBlockPrice} onValueChange={(v) => onChange({ ...form, extraBlockPrice: v })} />
      <MoneyInput
        label="Valor por jogo do mensalista (R$)"
        min={0.01}
        value={form.mensalistaHourlyRate}
        onValueChange={(v) => onChange({ ...form, mensalistaHourlyRate: v })}
        hint="Deixe em branco caso a quadra não aceite mensalistas."
        className="sm:col-span-2"
      />
    </div>
  );
}

function CreateCourtModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (court: Court) => void }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState<CourtForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(EMPTY_FORM);
      setError("");
    }
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = payloadFromForm(form);
      const res = await api.post("/courts", { ...payload, mensalistaHourlyRate: payload.mensalistaHourlyRate ?? undefined });
      toast(`${form.name} cadastrada. Funcionamento padrão das 08h às 23h, todos os dias, ajustável em Horários.`);
      onCreated(res.data);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cadastrar a quadra."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova quadra"
      description="Horários de funcionamento e bloqueios podem ser configurados após o cadastro."
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="create-court" loading={saving}>
            Cadastrar quadra
          </Button>
        </>
      }
    >
      <form id="create-court" onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <CourtFormFields form={form} onChange={setForm} />
      </form>
    </Modal>
  );
}

type Tab = "config" | "horarios" | "bloqueios" | "reservas" | "mensalistas";
const TABS: { id: Tab; label: string; icon: typeof Settings2 }[] = [
  { id: "config", label: "Configuração", icon: Settings2 },
  { id: "horarios", label: "Horários", icon: Clock },
  { id: "bloqueios", label: "Bloqueios", icon: Ban },
  { id: "reservas", label: "Próximas reservas", icon: CalendarCheck },
  { id: "mensalistas", label: "Mensalistas", icon: Repeat },
];

function ConfigTab({ court, onChanged, onDeleted }: { court: Court; onChanged: () => void; onDeleted: () => void }) {
  const { toast, confirm } = useFeedback();
  const [form, setForm] = useState(formFromCourt(court));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => setForm(formFromCourt(court)), [court]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await api.put(`/courts/${court.id}`, payloadFromForm(form));
      toast("Quadra atualizada");
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive() {
    try {
      await api.put(`/courts/${court.id}`, { active: !court.active });
      toast(court.active ? "Quadra pausada: ela sai da página de agendamento" : "Quadra reaberta para reservas");
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível alterar a quadra."), { tone: "error" });
    }
  }

  async function remove() {
    const ok = await confirm({
      title: `Excluir ${court.name}?`,
      description: "Quadras com reservas anteriores são arquivadas, preservando todo o histórico. Quadras com reservas futuras ou mensalistas ativos não podem ser excluídas.",
      confirmLabel: "Excluir quadra",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api.delete(`/courts/${court.id}`);
      toast(res.data?.archived ? "Quadra arquivada. O histórico foi mantido." : "Quadra excluída");
      onDeleted();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível excluir a quadra."), { tone: "error" });
    }
  }

  async function uploadPhoto(file: File) {
    setUploading(true);
    try {
      const body = new FormData();
      body.append("image", file);
      await api.post(`/courts/${court.id}/foto`, body);
      toast("Foto da quadra atualizada");
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível enviar a imagem."), { tone: "error" });
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    try {
      await api.delete(`/courts/${court.id}/foto`);
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível tirar a imagem."), { tone: "error" });
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <ImageField
        label="Foto da quadra"
        hint="Exibida no card da quadra na página de agendamento. Use uma foto horizontal."
        url={court.photoUrl}
        editable
        busy={uploading}
        onPick={uploadPhoto}
        onRemove={removePhoto}
      />
      <CourtFormFields form={form} onChange={setForm} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex flex-wrap gap-2">
          <Button onClick={toggleActive}>{court.active ? "Pausar reservas" : "Reabrir reservas"}</Button>
          <Button variant="danger" onClick={remove} icon={<Trash2 className="h-4 w-4" />}>
            Excluir
          </Button>
        </div>
        <Button type="submit" variant="primary" loading={saving}>
          Salvar alterações
        </Button>
      </div>
    </form>
  );
}

function HoursTab({ court, onChanged }: { court: Court; onChanged: () => void }) {
  const { toast } = useFeedback();
  const initial = () =>
    Array.from({ length: 7 }, (_, weekday) => court.hours.find((h) => h.weekday === weekday) ?? { id: "", weekday, openTime: "08:00", closeTime: "23:00", closed: false });
  const [hours, setHours] = useState<CourtHours[]>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setHours(initial()), [court]); // eslint-disable-line react-hooks/exhaustive-deps

  function update(weekday: number, patch: Partial<CourtHours>) {
    setHours((prev) => prev.map((h) => (h.weekday === weekday ? { ...h, ...patch } : h)));
  }

  function copyMondayToWeekdays() {
    const monday = hours[1];
    setHours((prev) => prev.map((h) => (h.weekday >= 2 && h.weekday <= 5 ? { ...h, openTime: monday.openTime, closeTime: monday.closeTime, closed: monday.closed } : h)));
  }

  async function save() {
    setSaving(true);
    try {
      await api.put(`/courts/${court.id}/hours`, hours.map(({ weekday, openTime, closeTime, closed }) => ({ weekday, openTime, closeTime, closed })));
      toast("Horários salvos");
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar os horários."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <ul className="divide-y divide-line-soft">
        {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
          const h = hours[weekday];
          return (
            <li key={weekday} className="flex flex-wrap items-center gap-3 py-2.5">
              <span className="w-24 text-sm font-medium text-ink">{WEEKDAYS[weekday]}</span>
              <Checkbox label="Fechado" checked={h.closed} onChange={(e) => update(weekday, { closed: e.target.checked })} />
              {!h.closed && (
                <span className="flex items-center gap-2 text-sm text-ink-muted">
                  <input type="time" aria-label={`Abre ${WEEKDAYS[weekday]}`} value={h.openTime} onChange={(e) => update(weekday, { openTime: e.target.value })} className="h-9 rounded-lg border border-line-strong bg-surface-raised px-2 text-ink" />
                  às
                  <input type="time" aria-label={`Fecha ${WEEKDAYS[weekday]}`} value={h.closeTime} onChange={(e) => update(weekday, { closeTime: e.target.value })} className="h-9 rounded-lg border border-line-strong bg-surface-raised px-2 text-ink" />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={copyMondayToWeekdays}>
          Copiar segunda para terça a sexta
        </Button>
        <Button variant="primary" onClick={save} loading={saving}>
          Salvar horários
        </Button>
      </div>
    </div>
  );
}

function BlocksTab({ court, onChanged }: { court: Court; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await api.post(`/courts/${court.id}/blocks`, { date, startTime: start || undefined, endTime: end || undefined, reason: reason || undefined });
      toast("Bloqueio criado");
      setDate("");
      setStart("");
      setEnd("");
      setReason("");
      onChanged();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível criar o bloqueio."));
    } finally {
      setSaving(false);
    }
  }

  async function remove(blockId: string) {
    const ok = await confirm({ title: "Remover bloqueio?", description: "O horário voltará a ficar disponível para reserva.", confirmLabel: "Remover" });
    if (!ok) return;
    await api.delete(`/courts/${court.id}/blocks/${blockId}`);
    toast("Bloqueio removido");
    onChanged();
  }

  return (
    <div className="space-y-5">
      <form onSubmit={add} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_0.8fr_0.8fr_1.4fr_auto] lg:items-end">
        <Input label="Data" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        <Input label="Das" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        <Input label="Até" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        <Input label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Feriado, manutenção..." />
        <Button type="submit" variant="primary" loading={saving}>
          Bloquear
        </Button>
      </form>
      <p className="text-xs text-ink-muted">Deixe os campos "Das" e "Até" em branco para bloquear o dia inteiro. Horários com reserva não podem ser bloqueados.</p>
      {error && <Alert tone="error">{error}</Alert>}
      {court.blocks.length === 0 ? (
        <p className="rounded-lg bg-surface-sunken px-4 py-3 text-sm text-ink-muted">Nenhum bloqueio programado.</p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-lg border border-line">
          {court.blocks.map((block) => (
            <li key={block.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium text-ink">{formatDate(block.date, { weekday: "short", day: "2-digit", month: "2-digit" })}</span>
                <span className="text-ink-muted">
                  {block.startTime && block.endTime ? ` · ${block.startTime}–${block.endTime}` : " · dia inteiro"}
                  {block.reason ? ` · ${block.reason}` : ""}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => remove(block.id)}>
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BookingsTab({ court }: { court: Court }) {
  const { toast, confirm } = useFeedback();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const load = () => {
    api.get(`/courts/${court.id}/bookings`).then((res) => setBookings(res.data));
  };
  useEffect(load, [court.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancel(booking: Booking) {
    const ok = await confirm({
      title: "Cancelar esta reserva?",
      description: `${booking.customerName} · ${formatDate(booking.date)} às ${booking.startTime}.`,
      confirmLabel: "Cancelar reserva",
      danger: true,
    });
    if (!ok) return;
    await api.put(`/courts/${court.id}/bookings/${booking.id}/cancel`);
    toast("Reserva cancelada");
    load();
  }

  if (bookings === null) return <SkeletonRows rows={3} />;
  if (bookings.length === 0) return <p className="rounded-lg bg-surface-sunken px-4 py-3 text-sm text-ink-muted">Nenhuma reserva futura.</p>;
  return (
    <ul className="divide-y divide-line-soft rounded-lg border border-line">
      {bookings.map((b) => (
        <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
          <span className="num w-40 font-medium text-ink">
            {formatDate(b.date, { weekday: "short", day: "2-digit", month: "2-digit" })} · {b.startTime}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-ink">{b.customerName}</span>
            <span className="text-xs text-ink-muted">{b.customerPhone}</span>
          </span>
          <span className="num text-ink-soft">{formatMoney(b.totalPrice)}</span>
          <Button size="sm" variant="danger" onClick={() => cancel(b)}>
            Cancelar
          </Button>
        </li>
      ))}
    </ul>
  );
}

function SubscriptionsTab({ court }: { court: Court }) {
  const { toast, confirm } = useFeedback();
  const [subs, setSubs] = useState<Subscription[] | null>(null);
  const load = () => {
    api.get(`/courts/${court.id}/subscriptions`).then((res) => setSubs(res.data));
  };
  useEffect(load, [court.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancel(sub: Subscription) {
    const ok = await confirm({
      title: `Cancelar o horário fixo de ${sub.customerName}?`,
      description: "Os jogos futuros serão cancelados e os horários, liberados.",
      confirmLabel: "Cancelar horário fixo",
      danger: true,
    });
    if (!ok) return;
    await api.put(`/courts/${court.id}/subscriptions/${sub.id}/cancel`);
    toast("Horário fixo cancelado");
    load();
  }

  if (!court.mensalistaHourlyRate) {
    return <Alert tone="info">Esta quadra não aceita mensalistas. Defina o valor por jogo em Configuração para liberar.</Alert>;
  }
  if (subs === null) return <SkeletonRows rows={2} />;
  if (subs.length === 0) return <p className="rounded-lg bg-surface-sunken px-4 py-3 text-sm text-ink-muted">Nenhum mensalista ativo. O cliente pode solicitar horário fixo pela página de agendamento.</p>;
  return (
    <ul className="divide-y divide-line-soft rounded-lg border border-line">
      {subs.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
          <span className="w-40 font-medium text-ink">
            {WEEKDAYS[s.weekday]} · {s.startTime}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-ink">{s.customerName}</span>
            <span className="text-xs text-ink-muted">{s.customerPhone}</span>
          </span>
          <Badge tone="mens">Mensalista</Badge>
          <Button size="sm" variant="danger" onClick={() => cancel(s)}>
            Cancelar
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function CourtsPage() {
  const [courts, setCourts] = useState<Court[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("config");
  const [creating, setCreating] = useState(false);

  function loadCourts(selectId?: string) {
    api.get<Court[]>("/courts").then((res) => {
      setCourts(res.data);
      setSelectedId((current) => selectId ?? (res.data.some((c) => c.id === current) ? current : res.data[0]?.id ?? null));
    });
  }

  useEffect(() => loadCourts(), []);

  const selected = courts?.find((c) => c.id === selectedId) ?? null;
  const newButton = (
    <Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" />}>
      Nova quadra
    </Button>
  );

  return (
    <div>
      <PageHeader title="Quadras" actions={newButton} />

      {courts === null ? (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <Skeleton className="h-40" />
          <Skeleton className="h-80" />
        </div>
      ) : courts.length === 0 ? (
        <EmptyState
          icon={<SquareDashedBottom className="h-5 w-5" />}
          title="Cadastre sua primeira quadra"
          description="Após o cadastro, a quadra é disponibilizada na página de agendamento."
          action={newButton}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
          <nav aria-label="Quadras" className="flex gap-2 overflow-x-auto no-scrollbar lg:flex-col lg:overflow-visible">
            {courts.map((court) => (
              <button
                key={court.id}
                onClick={() => setSelectedId(court.id)}
                aria-current={court.id === selectedId ? "true" : undefined}
                className={`min-w-[200px] rounded-xl border p-4 text-left transition-colors lg:min-w-0 ${
                  court.id === selectedId ? "border-brand bg-brand-soft" : "border-line bg-surface-raised hover:border-line-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-ink">{court.name}</span>
                  {!court.active && <Badge tone="warn">Pausada</Badge>}
                </div>
                <p className="num mt-1 text-[13px] text-ink-muted">
                  {court.sport ? `${court.sport} · ` : ""}
                  {formatMoney(court.hourlyRate)} · {court.slotMinutes} min
                </p>
              </button>
            ))}
          </nav>

          {selected && (
            <Card className="min-w-0 p-0">
              <div className="border-b border-line px-5 pt-5">
                <CardHeader
                  title={selected.name}
                  description={`${formatMoney(selected.hourlyRate)} por horário de ${selected.slotMinutes} min${
                    selected.mensalistaHourlyRate ? ` · mensalista ${formatMoney(selected.mensalistaHourlyRate)} por jogo` : ""
                  }`}
                />
                <div role="tablist" className="-mb-px flex gap-1 overflow-x-auto no-scrollbar">
                  {TABS.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={tab === id}
                      onClick={() => setTab(id)}
                      className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${
                        tab === id ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="p-5" role="tabpanel">
                {tab === "config" && <ConfigTab court={selected} onChanged={() => loadCourts()} onDeleted={() => loadCourts()} />}
                {tab === "horarios" && <HoursTab court={selected} onChanged={() => loadCourts()} />}
                {tab === "bloqueios" && <BlocksTab court={selected} onChanged={() => loadCourts()} />}
                {tab === "reservas" && <BookingsTab court={selected} />}
                {tab === "mensalistas" && <SubscriptionsTab court={selected} />}
              </div>
            </Card>
          )}
        </div>
      )}

      <CreateCourtModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(court) => {
          setCreating(false);
          setTab("config");
          loadCourts(court.id);
        }}
      />
    </div>
  );
}
