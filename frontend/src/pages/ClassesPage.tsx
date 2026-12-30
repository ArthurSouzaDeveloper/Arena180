import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, GraduationCap, HandCoins, Plus, UserMinus, Users, X } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { ClassGroupDetail, ClassGroupItem, ClassStudent, Court, CustomerListItem, PaymentMethod, Teacher } from "../types";
import { errorMessage, formatDate, formatMoney, formatPhone, METHOD_LABELS, todayIso, WEEKDAYS, WEEKDAYS_SHORT } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input, Select } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { CustomerPicker } from "../components/BookingModals";
import { IntegerInput, MoneyInput, PhoneInput } from "../components/ui/NumberFields";

const METHODS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function daysLabel(days: number[]) {
  return WEEK.filter((d) => days.includes(d)).map((d) => WEEKDAYS_SHORT[d]).join(", ");
}

function MethodPicker({ value, onChange }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {METHODS.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${value === m ? "border-brand bg-brand-soft text-brand" : "border-line-strong text-ink-soft hover:bg-surface-sunken"}`}
        >
          {METHOD_LABELS[m]}
        </button>
      ))}
    </div>
  );
}

export function ClassesPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [groups, setGroups] = useState<ClassGroupItem[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [teachersOpen, setTeachersOpen] = useState(false);
  const openId = params.get("abrir");

  function load() {
    api.get<ClassGroupItem[]>("/turmas").then((res) => setGroups(res.data));
  }
  useEffect(load, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aulas e turmas"
        actions={
          can("events.manage") && (
            <div className="flex gap-2">
              <Button icon={<GraduationCap className="h-4 w-4" />} onClick={() => setTeachersOpen(true)}>
                Professores
              </Button>
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                Nova turma
              </Button>
            </div>
          )
        }
      />

      {!groups ? (
        <Card>
          <SkeletonRows rows={4} />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="Nenhuma turma ainda"
            description="Crie uma turma com os dias e o horário das aulas. A quadra é reservada na agenda, e alunos, presença e mensalidades são gerenciados nesta tela."
            action={
              can("events.manage") && (
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                  Criar a primeira turma
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <button key={g.id} onClick={() => setParams({ abrir: g.id })} className="text-left">
              <Card className="h-full p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-ink">{g.name}</p>
                    <p className="truncate text-[13px] text-ink-muted">{g.teacher ? `Prof. ${g.teacher.name}` : "Sem professor"} · {g.court.name}</p>
                  </div>
                  <Badge tone="ok">
                    {g.startTime}–{g.endTime}
                  </Badge>
                </div>
                <p className="mt-3 text-sm text-ink-soft">{daysLabel(g.weekdays)}</p>
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs text-ink-muted">
                    <span>
                      {g.students} de {g.capacity} alunos
                    </span>
                    <span className="num">{formatMoney(g.monthlyPrice)}/mês</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-sunken">
                    <div className="h-1.5 rounded-full bg-ok" style={{ width: `${Math.min(100, (g.students / g.capacity) * 100)}%` }} />
                  </div>
                </div>
                {g.nextDate && <p className="mt-3 text-xs text-ink-muted">Próxima aula: {formatDate(g.nextDate, { weekday: "short", day: "2-digit", month: "2-digit" })}</p>}
              </Card>
            </button>
          ))}
        </div>
      )}

      {creating && <NewClassModal onClose={() => setCreating(false)} onCreated={load} />}
      {teachersOpen && <TeachersModal onClose={() => setTeachersOpen(false)} />}
      {openId && (
        <ClassModal
          id={openId}
          initialSession={params.get("aula")}
          onClose={() => setParams({})}
          onChanged={load}
        />
      )}
    </div>
  );
}

function TeachersModal({ onClose }: { onClose: () => void }) {
  const { toast } = useFeedback();
  const [list, setList] = useState<Teacher[] | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  function load() {
    api.get<Teacher[]>("/turmas/professores").then((res) => setList(res.data));
  }
  useEffect(load, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post("/turmas/professores", { name, phone: phone || null });
      setName("");
      setPhone("");
      load();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function toggle(t: Teacher) {
    await api.put(`/turmas/professores/${t.id}`, { name: t.name, phone: t.phone, active: !t.active });
    load();
  }

  return (
    <Modal open onClose={onClose} size="md" title="Professores" description="Profissionais que ministram aulas na arena. Não é necessário acesso ao sistema.">
      <form onSubmit={add} className="mb-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} required />
        <PhoneInput label="Celular" value={phone} onValueChange={setPhone} />
        <Button type="submit" variant="primary" loading={saving}>
          Adicionar
        </Button>
      </form>
      {!list ? (
        <SkeletonRows rows={3} />
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-muted">Nenhum professor cadastrado.</p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-lg border border-line">
          {list.map((t) => (
            <li key={t.id} className={`flex items-center gap-3 px-3 py-2.5 text-sm ${t.active ? "" : "opacity-60"}`}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{t.name}</span>
                <span className="num block text-xs text-ink-muted">
                  {formatPhone(t.phone) || "Sem celular"} · {t._count.classes} {t._count.classes === 1 ? "turma" : "turmas"}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => toggle(t)}>
                {t.active ? "Desativar" : "Reativar"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function NewClassModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { toast } = useFeedback();
  const [courts, setCourts] = useState<Court[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [form, setForm] = useState({ name: "", teacherId: "", courtId: "", startTime: "08:00", endTime: "09:00", capacity: "8", monthlyPrice: "", classPrice: "" });
  const [days, setDays] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<Court[]>("/courts").then((res) => {
      const active = res.data.filter((c) => c.active);
      setCourts(active);
      setForm((f) => ({ ...f, courtId: f.courtId || active[0]?.id || "" }));
    });
    api.get<Teacher[]>("/turmas/professores").then((res) => setTeachers(res.data.filter((t) => t.active)));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post("/turmas", {
        name: form.name,
        teacherId: form.teacherId || null,
        courtId: form.courtId,
        weekdays: days,
        startTime: form.startTime,
        endTime: form.endTime,
        capacity: Number(form.capacity),
        monthlyPrice: Number(form.monthlyPrice || 0),
        classPrice: form.classPrice ? Number(form.classPrice) : null,
      });
      toast("Turma criada e horários reservados na agenda");
      onCreated();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível criar a turma."));
    } finally {
      setSaving(false);
    }
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <Modal open onClose={onClose} size="md" title="Nova turma" description="A quadra é reservada nos dias e horário das aulas. Caso algum horário dos próximos 30 dias esteja ocupado, a turma não será criada.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Nome da turma" placeholder="Beach tennis iniciante" value={form.name} onChange={set("name")} required />
          <Select label="Professor" value={form.teacherId} onChange={set("teacherId")}>
            <option value="">Sem professor</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Dias da semana</p>
          <div className="flex flex-wrap gap-1.5">
            {WEEK.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(d)}
                onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
                className={`w-12 rounded-lg border py-1.5 text-sm font-medium ${days.includes(d) ? "border-brand bg-brand-soft text-brand" : "border-line-strong text-ink-soft hover:bg-surface-sunken"}`}
              >
                {WEEKDAYS_SHORT[d]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Select label="Quadra" value={form.courtId} onChange={set("courtId")}>
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input label="Início" type="time" step={300} value={form.startTime} onChange={set("startTime")} required />
          <Input label="Fim" type="time" step={300} value={form.endTime} onChange={set("endTime")} required />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <IntegerInput label="Vagas" min={1} max={200} value={form.capacity} onValueChange={(capacity) => setForm({ ...form, capacity })} required />
          <MoneyInput label="Mensalidade (R$)" min={0} value={form.monthlyPrice} onValueChange={(monthlyPrice) => setForm({ ...form, monthlyPrice })} required />
          <MoneyInput label="Aula avulsa no pacote (R$)" min={0} value={form.classPrice} onValueChange={(classPrice) => setForm({ ...form, classPrice })} hint="Deixe em branco caso não haja pacote." />
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving} disabled={days.length === 0}>
            Criar turma
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ClassModal({ id, initialSession, onClose, onChanged }: { id: string; initialSession: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<ClassGroupDetail | null>(null);
  const [tab, setTab] = useState<"alunos" | "presenca">(initialSession ? "presenca" : "alunos");
  const [adding, setAdding] = useState(false);
  const [receiving, setReceiving] = useState<ClassStudent | null>(null);

  function load() {
    api.get<ClassGroupDetail>(`/turmas/${id}`).then((res) => setData(res.data));
  }
  useEffect(load, [id]);

  async function remove(s: ClassStudent) {
    const ok = await confirm({ title: `Remover ${s.customer.name} da turma?`, description: "O histórico de presença e pagamentos será preservado.", confirmLabel: "Remover da turma", danger: true });
    if (!ok) return;
    try {
      await api.delete(`/turmas/alunos/${s.id}`);
      load();
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível tirar o aluno."), { tone: "error" });
    }
  }

  async function end() {
    if (!data) return;
    const ok = await confirm({
      title: `Encerrar a turma ${data.name}?`,
      description: "As aulas a partir de amanhã serão removidas da agenda e a quadra, liberada. Alunos, presenças e pagamentos permanecem no histórico.",
      confirmLabel: "Encerrar turma",
      danger: true,
    });
    if (!ok) return;
    await api.post(`/turmas/${id}/encerrar`);
    toast("Turma encerrada");
    onChanged();
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={data?.name ?? "Turma"}
      description={data ? `${daysLabel(data.weekdays)} · ${data.startTime}–${data.endTime} · ${data.court.name}${data.teacher ? ` · Prof. ${data.teacher.name}` : ""}` : undefined}
    >
      {!data ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-5">
          <div className="inline-flex rounded-lg bg-surface-sunken p-1" role="tablist">
            {(
              [
                ["alunos", `Alunos (${data.students.length}/${data.capacity})`],
                ["presenca", "Presença"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-md px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}>
                {label}
              </button>
            ))}
          </div>

          {tab === "alunos" ? (
            <>
              {data.students.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhum aluno matriculado.</p>
              ) : (
                <ul className="divide-y divide-line-soft rounded-lg border border-line">
                  {data.students.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">{s.customer.name}</span>
                        <span className="num block text-xs text-ink-muted">
                          {formatPhone(s.customer.phone)} · {s.presences} {s.presences === 1 ? "presença" : "presenças"}
                        </span>
                      </span>
                      {s.plan === "PACOTE" ? (
                        <Badge tone={s.credits > 0 ? "info" : "warn"}>{s.credits === 1 ? "1 aula no pacote" : `${s.credits} aulas no pacote`}</Badge>
                      ) : s.paidThisMonth ? (
                        <Badge tone="ok">Mês pago</Badge>
                      ) : (
                        <Badge tone="neutral">Mês a pagar</Badge>
                      )}
                      {can("bookings.manage") && (s.plan === "PACOTE" || !s.paidThisMonth) && (
                        <Button size="sm" variant="primary" icon={<HandCoins className="h-4 w-4" />} onClick={() => setReceiving(s)}>
                          {s.plan === "PACOTE" ? "Vender pacote" : "Receber"}
                        </Button>
                      )}
                      {can("bookings.manage") && (
                        <button onClick={() => remove(s)} aria-label={`Tirar ${s.customer.name}`} className="rounded p-1.5 text-ink-muted hover:bg-bad-soft hover:text-bad">
                          <UserMinus className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {can("bookings.manage") && data.students.length < data.capacity && (
                adding ? (
                  <EnrollForm groupId={id} hasPackages={data.classPrice !== null} onDone={() => { setAdding(false); load(); onChanged(); }} onCancel={() => setAdding(false)} />
                ) : (
                  <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
                    Matricular aluno
                  </Button>
                )
              )}
              <p className="text-xs text-ink-muted">
                Mensalidade {formatMoney(data.monthlyPrice)}
                {data.classPrice !== null ? ` · aula avulsa no pacote ${formatMoney(data.classPrice)}` : " · sem pacote de aulas"}
              </p>
            </>
          ) : (
            <Attendance data={data} initialSession={initialSession} onSaved={load} />
          )}

          {can("events.manage") && (
            <div className="flex justify-end border-t border-line pt-4">
              <Button variant="danger" onClick={end}>
                Encerrar turma
              </Button>
            </div>
          )}
        </div>
      )}
      {receiving && data && <ReceiveModal student={receiving} group={data} onClose={() => setReceiving(null)} onDone={load} />}
    </Modal>
  );
}

function EnrollForm({ groupId, hasPackages, onDone, onCancel }: { groupId: string; hasPackages: boolean; onDone: () => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const [who, setWho] = useState<{ customer?: Pick<CustomerListItem, "id" | "name" | "phone">; name: string; phone: string }>({ name: "", phone: "" });
  const [plan, setPlan] = useState<"MENSAL" | "PACOTE">("MENSAL");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/turmas/${groupId}/alunos`, { ...(who.customer ? { customerId: who.customer.id } : { customerName: who.name, customerPhone: who.phone }), plan });
      toast("Aluno matriculado");
      onDone();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível matricular."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-line p-4">
      <CustomerPicker value={who} onChange={setWho} phoneRequired />
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Plano" value={plan} onChange={(e) => setPlan(e.target.value as "MENSAL" | "PACOTE")}>
          <option value="MENSAL">Mensalidade</option>
          {hasPackages && <option value="PACOTE">Pacote de aulas</option>}
        </Select>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!who.customer && who.name.trim().length < 2}>
            Matricular
          </Button>
        </div>
      </div>
    </form>
  );
}

function ReceiveModal({ student, group, onClose, onDone }: { student: ClassStudent; group: ClassGroupDetail; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [classes, setClasses] = useState("8");
  const [saving, setSaving] = useState(false);
  const isPackage = student.plan === "PACOTE";
  const amount = isPackage ? Number(group.classPrice ?? 0) * Number(classes || 0) : group.monthlyPrice;
  const monthName = new Date(`${group.month}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long" });

  async function submit() {
    setSaving(true);
    try {
      await api.post(`/turmas/alunos/${student.id}/receber`, isPackage ? { method, classes: Number(classes) } : { method, month: group.month });
      toast(isPackage ? `Pacote de ${classes} aulas registrado` : "Mensalidade recebida");
      onDone();
      onClose();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível registrar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="sm" title={isPackage ? "Vender pacote de aulas" : `Mensalidade de ${monthName}`} description={`${student.customer.name} · ${group.name}`}>
      <div className="space-y-4">
        {isPackage && <IntegerInput label="Quantas aulas" min={1} max={100} value={classes} onValueChange={setClasses} />}
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Forma de pagamento</p>
          <MethodPicker value={method} onChange={setMethod} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={saving} onClick={submit} disabled={amount <= 0}>
            Receber {formatMoney(amount)}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Attendance({ data, initialSession, onSaved }: { data: ClassGroupDetail; initialSession: string | null; onSaved: () => void }) {
  const { can } = useAuth();
  const { toast } = useFeedback();
  const today = todayIso();
  const defaultSession = useMemo(() => {
    if (initialSession && data.sessions.some((s) => s.id === initialSession)) return initialSession;
    const past = data.sessions.filter((s) => s.date <= today);
    return (past[past.length - 1] ?? data.sessions[0])?.id ?? "";
  }, [data, initialSession, today]);
  const [sessionId, setSessionId] = useState(defaultSession);
  const session = data.sessions.find((s) => s.id === sessionId);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMarks(Object.fromEntries((session?.attendances ?? []).map((a) => [a.enrollmentId, a.present])));
  }, [session]);

  if (data.sessions.length === 0) return <p className="text-sm text-ink-muted">Nenhuma aula nas últimas semanas.</p>;

  async function save() {
    setSaving(true);
    try {
      await api.put(`/turmas/aulas/${sessionId}/presenca`, { marks: data.students.map((s) => ({ enrollmentId: s.id, present: Boolean(marks[s.id]) })) });
      toast("Presença salva");
      onSaved();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Select label="Aula" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
        {data.sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {WEEKDAYS[new Date(`${s.date}T12:00:00`).getDay()]}, {formatDate(s.date, { day: "2-digit", month: "2-digit" })} · {s.startTime}
            {s.attendances.length ? " · chamada feita" : ""}
          </option>
        ))}
      </Select>
      {data.students.length === 0 ? (
        <p className="text-sm text-ink-muted">Matricule alunos para registrar a chamada.</p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-lg border border-line">
          {data.students.map((s) => {
            const present = Boolean(marks[s.id]);
            return (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 font-medium text-ink">{s.customer.name}</span>
                {s.plan === "PACOTE" && <span className="num text-xs text-ink-muted">{s.credits} no pacote</span>}
                <div className="inline-flex rounded-lg bg-surface-sunken p-0.5">
                  <button
                    type="button"
                    aria-pressed={present}
                    onClick={() => setMarks({ ...marks, [s.id]: true })}
                    className={`flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold ${present ? "bg-ok text-white" : "text-ink-muted"}`}
                  >
                    <Check className="h-3.5 w-3.5" /> Veio
                  </button>
                  <button
                    type="button"
                    aria-pressed={!present}
                    onClick={() => setMarks({ ...marks, [s.id]: false })}
                    className={`flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold ${!present ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}
                  >
                    <X className="h-3.5 w-3.5" /> Faltou
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {can("bookings.manage") && data.students.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-ink-muted">Para alunos com pacote, cada presença consome uma aula.</p>
          <Button variant="primary" loading={saving} onClick={save} disabled={!session || session.date > today}>
            Salvar chamada
          </Button>
        </div>
      )}
    </div>
  );
}
