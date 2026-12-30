import { FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, FileSpreadsheet, Pencil, Plus, Search, ShieldOff, UserRound, Users } from "lucide-react";
import { ImportCustomersModal } from "../components/ImportCustomers";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { Customer, CustomerDetail, CustomerListItem } from "../types";
import { errorMessage, formatDate, formatMoney, formatPhone, initials, WEEKDAYS } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { Badge, bookingStatusBadge } from "../components/ui/Badge";
import { PhoneInput } from "../components/ui/NumberFields";

const PAGE_SIZE = 50;

interface FormState {
  name: string;
  phone: string;
  email: string;
  notes: string;
}

const emptyForm: FormState = { name: "", phone: "", email: "", notes: "" };

function CustomerForm({
  initial,
  onSaved,
  onCancel,
  customerId,
}: {
  initial: FormState;
  customerId?: string;
  onSaved: (customer: Customer) => void;
  onCancel: () => void;
}) {
  const { toast } = useFeedback();
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const body = { name: form.name, phone: form.phone || null, email: form.email || null, notes: form.notes || null };
    try {
      const res = customerId ? await api.put(`/clientes/${customerId}`, body) : await api.post("/clientes", body);
      toast(customerId ? "Cliente atualizado" : "Cliente cadastrado");
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível salvar o cliente."));
    } finally {
      setSaving(false);
    }
  }

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <form onSubmit={submit} className="space-y-4">
      <Input label="Nome" value={form.name} onChange={set("name")} required minLength={2} autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <PhoneInput label="Telefone (WhatsApp)" value={form.phone} onValueChange={(phone) => setForm({ ...form, phone })} />
        <Input label="E-mail" type="email" value={form.email} onChange={set("email")} placeholder="Opcional" />
      </div>
      <div>
        <label htmlFor="customer-notes" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
          Observações
        </label>
        <textarea
          id="customer-notes"
          value={form.notes}
          onChange={set("notes")}
          rows={3}
          maxLength={1000}
          placeholder="Ex.: prefere a quadra 2, joga às quintas."
          className="w-full rounded-lg border border-line-strong bg-surface-raised px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-ring/40"
        />
        <p className="mt-1 text-xs text-ink-muted">Registre apenas informações relevantes para o atendimento. Não inclua dados sensíveis.</p>
      </div>
      {error && <p className="text-sm text-bad">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={saving}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

function CustomerDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const seesRevenue = can("revenue.view");

  function load() {
    api.get<CustomerDetail>(`/clientes/${id}`).then((res) => setDetail(res.data));
  }
  useEffect(load, [id]);

  async function exportData() {
    try {
      const res = await api.get(`/clientes/${id}/exportar`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dados-${(detail?.name ?? "cliente").toLowerCase().replace(/\s+/g, "-")}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast("Arquivo com os dados baixado");
    } catch (err) {
      toast(errorMessage(err, "Não foi possível exportar."), { tone: "error" });
    }
  }

  async function anonymize() {
    const ok = await confirm({
      title: "Anonimizar este cliente?",
      description:
        "Nome, telefone, e-mail e observações serão apagados do cadastro e das reservas. Os valores e datas permanecem no histórico da arena. Esta ação não pode ser desfeita.",
      confirmLabel: "Anonimizar",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post(`/clientes/${id}/anonimizar`);
      toast("Dados pessoais removidos");
      onChanged();
      onClose();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível anonimizar."), { tone: "error" });
    }
  }

  const anonymized = Boolean(detail?.anonymizedAt);
  const activeSubs = detail?.subscriptions.filter((s) => s.status === "ATIVA") ?? [];

  return (
    <Modal open onClose={onClose} size="lg" title={detail?.name ?? "Cliente"} description={detail?.phone ? formatPhone(detail.phone) : undefined}>
      {!detail ? (
        <SkeletonRows rows={5} />
      ) : editing ? (
        <CustomerForm
          customerId={id}
          initial={{ name: detail.name, phone: formatPhone(detail.phone), email: detail.email ?? "", notes: detail.notes ?? "" }}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
            onChanged();
          }}
        />
      ) : (
        <div className="space-y-6">
          {detail.noShowCount > 0 && (
            <div className={`rounded-lg px-3 py-2.5 text-sm ${detail.depositRequired ? "bg-warn-soft text-ink" : "bg-surface-sunken text-ink-soft"}`}>
              <strong>{detail.noShowCount === 1 ? "1 falta" : `${detail.noShowCount} faltas`}</strong> nos últimos 90 dias.
              {detail.depositRequired && " Para reservar pelo link, ele precisa pagar um sinal na arena."}
            </div>
          )}
          <div className={`grid gap-2 sm:gap-3 ${seesRevenue ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
            <div className="rounded-lg bg-surface-sunken px-3 py-2.5">
              <p className="text-xs text-ink-muted">Jogos feitos</p>
              <p className="num text-lg font-bold text-ink">{detail.stats.playedCount}</p>
            </div>
            {seesRevenue && (
              <div className="rounded-lg bg-surface-sunken px-3 py-2.5">
                <p className="text-xs text-ink-muted">Total gasto</p>
                <p className="num text-base font-bold text-ink sm:text-lg">{formatMoney(detail.stats.totalSpent)}</p>
              </div>
            )}
            <div className={`rounded-lg bg-surface-sunken px-3 py-2.5 ${seesRevenue ? "col-span-2 sm:col-span-1" : ""}`}>
              <p className="text-xs text-ink-muted">Horário fixo</p>
              <p className="text-lg font-bold text-ink">{activeSubs.length > 0 ? "Sim" : "Não"}</p>
            </div>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-ink-muted">E-mail</dt>
              <dd className="mt-0.5 text-ink">{detail.email || "Não informado"}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Cliente desde</dt>
              <dd className="mt-0.5 text-ink">{formatDate(detail.createdAt)}</dd>
            </div>
            {detail.notes && (
              <div className="sm:col-span-2">
                <dt className="text-ink-muted">Observações</dt>
                <dd className="mt-0.5 whitespace-pre-line text-ink">{detail.notes}</dd>
              </div>
            )}
          </dl>

          {activeSubs.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-ink">Horário fixo</h3>
              <ul className="space-y-1.5">
                {activeSubs.map((s) => (
                  <li key={s.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm">
                    <span>
                      {WEEKDAYS[s.weekday]}, {s.startTime}–{s.endTime} · {s.court.name}
                    </span>
                    <Badge tone="mens">Mensalista</Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink">Reservas</h3>
            {detail.bookings.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhuma reserva ainda.</p>
            ) : (
              <ul className="divide-y divide-line-soft rounded-lg border border-line">
                {detail.bookings.slice(0, 30).map((b) => (
                  <li key={b.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                      <span className="num block text-ink sm:w-24 sm:shrink-0">{formatDate(b.date)}</span>
                      <span className="num block text-xs text-ink-muted sm:w-24 sm:shrink-0 sm:text-sm">
                        {b.startTime}–{b.endTime}
                        <span className="sm:hidden"> · {b.court.name}</span>
                      </span>
                      <span className="hidden min-w-0 flex-1 truncate text-ink-soft sm:block">{b.court.name}</span>
                    </span>
                    {seesRevenue && <span className="num hidden text-ink-soft sm:inline">{formatMoney(b.totalPrice)}</span>}
                    {b.noShowAt ? <Badge tone="bad">Faltou</Badge> : bookingStatusBadge(b.status, Boolean(b.subscriptionId))}
                  </li>
                ))}
              </ul>
            )}
            {detail.bookings.length > 30 && (
              <Link to={`/reservas?q=${encodeURIComponent(detail.phone ?? detail.name)}`} className="mt-2 inline-block text-sm font-semibold text-brand">
                Ver todas as {detail.bookings.length} reservas
              </Link>
            )}
          </section>

          {!anonymized && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>
                Editar dados
              </Button>
              {can("customers.privacy") && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" icon={<Download className="h-4 w-4" />} onClick={exportData} title="LGPD: entregar ao cliente os dados que a arena tem dele">
                    Exportar dados
                  </Button>
                  <Button variant="danger" icon={<ShieldOff className="h-4 w-4" />} onClick={anonymize} title="LGPD: apagar os dados pessoais a pedido do cliente">
                    Anonimizar
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function CustomersPage() {
  const { can } = useAuth();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [data, setData] = useState<{ total: number; customers: CustomerListItem[] } | null>(null);
  const [page, setPage] = useState(0);
  const [params, setParams] = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(params.get("abrir"));
  const [creating, setCreating] = useState(false);
  const seesRevenue = can("revenue.view");

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(0);
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  function load() {
    setData(null);
    api
      .get("/clientes", { params: { q: debounced || undefined, limit: PAGE_SIZE, offset: page * PAGE_SIZE } })
      .then((res) => setData(res.data))
      .catch(() => setData({ total: 0, customers: [] }));
  }
  const [importing, setImporting] = useState(false);
  useEffect(load, [debounced, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (params.get("importar")) {
      setImporting(true);
      setParams({}, { replace: true });
    }
    const id = params.get("abrir");
    if (id) {
      setOpenId(id);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

    const pages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div>
      <PageHeader
        title="Clientes"
        description="Clientes que reservam pelo link são cadastrados automaticamente pelo telefone."
        actions={
          <>
            <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => setImporting(true)}>
              Importar planilha
            </Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              Novo cliente
            </Button>
          </>
        }
      />
      <ImportCustomersModal open={importing} onClose={() => setImporting(false)} onDone={load} />

      <Card className="mb-4 p-4">
        <div className="relative max-w-md">
          <Input label="Buscar" placeholder="Nome, telefone ou e-mail" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Search className="pointer-events-none absolute right-3 top-[38px] h-4 w-4 text-ink-faint" aria-hidden />
        </div>
      </Card>

      {data === null ? (
        <Card>
          <SkeletonRows rows={6} />
        </Card>
      ) : data.customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={debounced ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"}
          description={
            debounced
              ? "Confira o nome ou busque pelo telefone."
              : "Cada pessoa que reservar pelo link de agendamento vira um cliente aqui, com o histórico de jogos."
          }
          action={
            !debounced ? (
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                Cadastrar cliente
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="mb-2 text-[13px] text-ink-muted">
            {data.total} {data.total === 1 ? "cliente" : "clientes"}
          </p>
          <div className="hidden overflow-hidden rounded-xl border border-line bg-surface-raised md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-sunken text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <th scope="col" className="px-4 py-3">Cliente</th>
                  <th scope="col" className="px-4 py-3">Telefone</th>
                  <th scope="col" className="px-4 py-3 text-right">Reservas</th>
                  {seesRevenue && <th scope="col" className="px-4 py-3 text-right">Total</th>}
                  <th scope="col" className="px-4 py-3">Última reserva</th>
                </tr>
              </thead>
              <tbody>
                {data.customers.map((c) => (
                  <tr key={c.id} onClick={() => setOpenId(c.id)} className="cursor-pointer border-t border-line-soft hover:bg-surface-sunken/60">
                    <td className="px-4 py-3">
                      <button className="flex items-center gap-3 text-left" onClick={() => setOpenId(c.id)}>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
                          {initials(c.name)}
                        </span>
                        <span className="font-medium text-ink">{c.name}</span>
                        {c.noShowCount > 0 && <Badge tone="bad">{c.noShowCount === 1 ? "1 falta" : `${c.noShowCount} faltas`}</Badge>}
                      </button>
                    </td>
                    <td className="num px-4 py-3 text-ink-soft">{formatPhone(c.phone)}</td>
                    <td className="num px-4 py-3 text-right">{c.bookingsCount}</td>
                    {seesRevenue && <td className="num px-4 py-3 text-right">{formatMoney(c.totalSpent)}</td>}
                    <td className="num px-4 py-3 text-ink-soft">{c.lastBookingDate ? formatDate(c.lastBookingDate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {data.customers.map((c) => (
              <li key={c.id}>
                <button onClick={() => setOpenId(c.id)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface-raised p-4 text-left">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
                    {initials(c.name) || <UserRound className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{c.name}</span>
                    <span className="num block text-[13px] text-ink-muted">
                      {formatPhone(c.phone)}
                      {c.noShowCount > 0 && <span className="text-bad"> · {c.noShowCount === 1 ? "1 falta" : `${c.noShowCount} faltas`}</span>}
                    </span>
                  </span>
                  <span className="num text-right text-[13px] text-ink-muted">
                    {c.bookingsCount} {c.bookingsCount === 1 ? "reserva" : "reservas"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between">
              <Button size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <span className="text-[13px] text-ink-muted">
                Página {page + 1} de {pages}
              </span>
              <Button size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </>
      )}

      {openId && <CustomerDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
      <Modal open={creating} onClose={() => setCreating(false)} title="Novo cliente">
        <CustomerForm
          initial={emptyForm}
          onCancel={() => setCreating(false)}
          onSaved={(c) => {
            setCreating(false);
            load();
            setOpenId(c.id);
          }}
        />
      </Modal>
    </div>
  );
}
