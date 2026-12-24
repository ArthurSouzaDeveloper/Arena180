import { FormEvent, useEffect, useState } from "react";
import { Building2, LogOut, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { Arena } from "../types";
import { BILLING_BADGE, BillingInfo } from "../components/Billing";
import { Modal } from "../components/ui/Modal";
import { errorMessage, formatDate, formatMoney } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Input } from "../components/ui/Field";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { Alert } from "../components/ui/Alert";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function SuperadminPage() {
  const { user, logout } = useAuth();
  const { toast, confirm } = useFeedback();
  const [arenas, setArenas] = useState<Arena[] | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [billingOf, setBillingOf] = useState<Arena | null>(null);

  function loadArenas() {
    api.get("/superadmin/arenas").then((res) => setArenas(res.data));
  }

  useEffect(loadArenas, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post("/superadmin/arenas", { name, slug, adminName, adminEmail, adminPassword });
      toast(`${name} criada`);
      setName("");
      setSlug("");
      setSlugTouched(false);
      setAdminName("");
      setAdminEmail("");
      setAdminPassword("");
      loadArenas();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível criar a arena."));
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(arena: Arena) {
    if (arena.active) {
      const ok = await confirm({
        title: `Desativar ${arena.name}?`,
        description: "A equipe da arena perderá o acesso e a página de agendamento será desativada. Nenhum dado será excluído.",
        confirmLabel: "Desativar",
        danger: true,
      });
      if (!ok) return;
    }
    await api.put(`/superadmin/arenas/${arena.id}/active`, { active: !arena.active });
    toast(arena.active ? "Arena desativada" : "Arena reativada");
    loadArenas();
  }

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between bg-navy px-4 py-3 text-white sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2F6BFF] text-[13px] font-extrabold">180</span>
          <div>
            <p className="text-sm font-semibold">Arena180 · Administração</p>
            <p className="text-xs text-[#8FA0BA]">{user?.name}</p>
          </div>
        </div>
        <button onClick={logout} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#C9D3E3] hover:bg-navy-700 hover:text-white">
          <LogOut className="h-4 w-4" /> Sair
        </button>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-8">
        <PageHeader title="Arenas" description="Clientes do Arena180, com o responsável de cada uma." />

        <Card>
          <CardHeader title="Nova arena" description="Cria a arena e o acesso do responsável." />
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nome da arena"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
              />
              <Input
                label="Endereço da página"
                required
                value={slug}
                hint={slug ? `/agendar/${slug}` : "Gerado a partir do nome"}
                onChange={(e) => {
                  setSlug(e.target.value);
                  setSlugTouched(true);
                }}
              />
              <Input label="Nome do responsável" required value={adminName} onChange={(e) => setAdminName(e.target.value)} />
              <Input label="E-mail do responsável" required type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
              <Input label="Senha inicial" required type="password" minLength={10} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} hint="Mínimo de 10 caracteres." />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" loading={submitting} icon={<Plus className="h-4 w-4" />}>
                Criar arena
              </Button>
            </div>
          </form>
        </Card>

        {arenas === null ? (
          <Card>
            <SkeletonRows />
          </Card>
        ) : arenas.length === 0 ? (
          <EmptyState icon={<Building2 className="h-5 w-5" />} title="Nenhuma arena cadastrada" description="Crie a primeira arena no formulário acima." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface-raised">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="bg-surface-sunken text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <th scope="col" className="px-4 py-3">Arena</th>
                  <th scope="col" className="px-4 py-3">Responsável</th>
                  <th scope="col" className="px-4 py-3">Quadras</th>
                  <th scope="col" className="px-4 py-3">Mensalidade</th>
                  <th scope="col" className="px-4 py-3">Situação</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {arenas.map((arena) => (
                  <tr key={arena.id} className="border-t border-line-soft">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{arena.name}</p>
                      <p className="text-xs text-ink-muted">/agendar/{arena.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">
                      {arena.users[0] ? (
                        <>
                          <p>{arena.users[0].name}</p>
                          <p className="text-xs text-ink-muted">{arena.users[0].email}</p>
                        </>
                      ) : (
                        "Sem responsável"
                      )}
                    </td>
                    <td className="num px-4 py-3 text-ink-soft">{arena._count.courts}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => setBillingOf(arena)} className="text-left">
                        <Badge tone={BILLING_BADGE[arena.billing.status].tone}>{BILLING_BADGE[arena.billing.status].label}</Badge>
                        {arena.billing.dueDate && <p className="num mt-1 text-xs text-ink-muted">até {formatDate(arena.billing.dueDate)}</p>}
                      </button>
                    </td>
                    <td className="px-4 py-3">{arena.active ? <Badge tone="ok">Ativa</Badge> : <Badge tone="bad">Desativada</Badge>}</td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                      <Button size="sm" onClick={() => setBillingOf(arena)}>
                        Cobrança
                      </Button>
                      <Button size="sm" variant={arena.active ? "danger" : "secondary"} onClick={() => toggleActive(arena)}>
                        {arena.active ? "Desativar" : "Reativar"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {billingOf && (
        <BillingModal
          arena={billingOf}
          onClose={() => setBillingOf(null)}
          onChanged={loadArenas}
        />
      )}
    </div>
  );
}

/** Superadmin: an arena's fee, the payments registered and a form to register a new one. */
function BillingModal({ arena, onClose, onChanged }: { arena: Arena; onClose: () => void; onChanged: () => void }) {
  const { toast } = useFeedback();
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const [fee, setFee] = useState(String(arena.billing.fee));
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(String(arena.billing.fee));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"fee" | "pay" | null>(null);

  function load() {
    api.get<BillingInfo>(`/superadmin/arenas/${arena.id}/assinatura`).then((res) => setInfo(res.data));
  }
  useEffect(load, [arena.id]);

  async function saveFee() {
    setBusy("fee");
    try {
      await api.put(`/superadmin/arenas/${arena.id}/mensalidade`, { monthlyFee: Number(fee.replace(",", ".")) });
      toast("Mensalidade atualizada");
      load();
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function pay(e: FormEvent) {
    e.preventDefault();
    setBusy("pay");
    try {
      const res = await api.post(`/superadmin/arenas/${arena.id}/pagamentos`, { months, amount: Number(amount.replace(",", ".")), note: note || undefined });
      toast(`Pago até ${formatDate(res.data.coversUntil)}`);
      setNote("");
      load();
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível registrar."), { tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  const badge = info ? BILLING_BADGE[info.status] : null;
  return (
    <Modal open onClose={onClose} title={`Cobrança · ${arena.name}`} description="Registre aqui o que a arena pagou por Pix ou transferência." size="lg">
      <div className="space-y-5 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Input label="Mensalidade (R$)" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} hint="Informe 0 para isentar." />
          </div>
          <Button loading={busy === "fee"} onClick={saveFee} className="mb-6">
            Salvar valor
          </Button>
          {badge && (
            <div className="mb-6 ml-auto text-right">
              <Badge tone={badge.tone}>{badge.label}</Badge>
              {info?.dueDate && <p className="num mt-1 text-xs text-ink-muted">até {formatDate(info.dueDate)}</p>}
            </div>
          )}
        </div>
        <form onSubmit={pay} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-[120px_140px_1fr_auto] sm:items-end">
          <Input label="Meses" type="number" min={1} max={12} value={months} onChange={(e) => setMonths(Number(e.target.value))} />
          <Input label="Valor pago (R$)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label="Observação" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: Pix de 10/01" />
          <Button type="submit" variant="primary" loading={busy === "pay"}>
            Registrar pagamento
          </Button>
        </form>
        {info && info.payments.length > 0 && (
          <ul className="divide-y divide-line-soft rounded-lg border border-line">
            {info.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-2 px-4 py-2.5">
                <span className="text-ink-soft">
                  {formatDate(p.coversFrom)} a {formatDate(p.coversUntil)}
                </span>
                <span className="num font-semibold text-ink">{formatMoney(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
