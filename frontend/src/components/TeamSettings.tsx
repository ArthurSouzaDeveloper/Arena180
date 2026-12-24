import { FormEvent, useEffect, useState } from "react";
import { History, KeyRound, UserPlus } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { AuditEvent, StaffRole, StaffUser } from "../types";
import { errorMessage, formatDateTime, initials, ROLE_HINTS, ROLE_LABELS } from "../lib/format";
import { Card, CardHeader } from "./ui/Card";
import { Button } from "./ui/Button";
import { Input, Select } from "./ui/Field";
import { Modal } from "./ui/Modal";
import { Badge } from "./ui/Badge";
import { SkeletonRows } from "./ui/Skeleton";
import { EmptyState } from "./ui/EmptyState";

const ROLES: StaffRole[] = ["OWNER", "MANAGER", "RECEPTION"];

function NewUserModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState({ name: "", email: "", role: "RECEPTION" as StaffRole, password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post("/usuarios", form);
      toast(`${form.name.split(" ")[0]} já pode entrar com o e-mail e a senha informados`);
      setForm({ name: "", email: "", role: "RECEPTION", password: "" });
      onCreated();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cadastrar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Adicionar pessoa à equipe" description="O acesso ao painel é feito com e-mail e senha próprios.">
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
        <Input label="E-mail de acesso" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <Select label="Perfil" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })} hint={ROLE_HINTS[form.role]}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
        <Input
          label="Senha inicial"
          type="text"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
          minLength={8}
          autoComplete="new-password"
          hint="Mínimo de 8 caracteres. Informe a senha diretamente ao colaborador."
        />
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Adicionar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordModal({ user, onClose }: { user: StaffUser | null; onClose: () => void }) {
  const { toast } = useFeedback();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await api.put(`/usuarios/${user.id}/senha`, { password });
      toast("Senha alterada");
      setPassword("");
      onClose();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível alterar a senha."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(user)} onClose={onClose} size="sm" title={`Nova senha para ${user?.name ?? ""}`}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nova senha" type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" hint="Mínimo de 8 caracteres." />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Salvar senha
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function TeamSettings() {
  const { user: me } = useAuth();
  const { toast, confirm } = useFeedback();
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [passwordFor, setPasswordFor] = useState<StaffUser | null>(null);

  function load() {
    api.get<StaffUser[]>("/usuarios").then((res) => setUsers(res.data));
  }
  useEffect(load, []);

  async function update(u: StaffUser, data: Partial<Pick<StaffUser, "role" | "active">>, message: string) {
    try {
      await api.put(`/usuarios/${u.id}`, data);
      toast(message);
      load();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível alterar."), { tone: "error" });
      load();
    }
  }

  async function toggleActive(u: StaffUser) {
    if (u.active) {
      const ok = await confirm({
        title: `Desativar o acesso de ${u.name}?`,
        description: "O acesso ao painel é encerrado imediatamente. O histórico de ações permanece registrado.",
        confirmLabel: "Desativar",
        danger: true,
      });
      if (!ok) return;
    }
    update(u, { active: !u.active }, u.active ? "Acesso desativado" : "Acesso reativado");
  }

  return (
    <Card>
      <CardHeader
        title="Equipe"
        description="Cada colaborador possui acesso individual. O perfil define as permissões de cada um."
        actions={
          <Button size="sm" variant="primary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setAdding(true)}>
            Adicionar
          </Button>
        }
      />
      {users === null ? (
        <SkeletonRows rows={2} />
      ) : (
        <ul className="divide-y divide-line-soft">
          {users.map((u) => {
            const isMe = u.id === me?.id;
            return (
              <li key={u.id} className={`flex flex-wrap items-center gap-3 py-3 ${u.active ? "" : "opacity-60"}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand">{initials(u.name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {u.name} {isMe && <span className="font-normal text-ink-muted">(você)</span>}
                  </p>
                  <p className="truncate text-xs text-ink-muted">{u.email}</p>
                </div>
                {!u.active && <Badge tone="neutral">Desativado</Badge>}
                <Select
                  aria-label={`Perfil de ${u.name}`}
                  value={u.role}
                  disabled={isMe || !u.active}
                  onChange={(e) => update(u, { role: e.target.value as StaffRole }, "Perfil alterado")}
                  className="w-36"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="ghost" icon={<KeyRound className="h-4 w-4" />} onClick={() => setPasswordFor(u)} title="Definir nova senha">
                  <span className="sr-only sm:not-sr-only">Senha</span>
                </Button>
                {!isMe && (
                  <Button size="sm" variant={u.active ? "danger" : "secondary"} onClick={() => toggleActive(u)}>
                    {u.active ? "Desativar" : "Reativar"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <dl className="mt-4 grid gap-2 rounded-lg bg-surface-sunken p-3 text-xs sm:grid-cols-3">
        {ROLES.map((r) => (
          <div key={r}>
            <dt className="font-semibold text-ink-soft">{ROLE_LABELS[r]}</dt>
            <dd className="text-ink-muted">{ROLE_HINTS[r]}</dd>
          </div>
        ))}
      </dl>
      <NewUserModal open={adding} onClose={() => setAdding(false)} onCreated={load} />
      <PasswordModal user={passwordFor} onClose={() => setPasswordFor(null)} />
    </Card>
  );
}

export function ActivityLog() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [limit, setLimit] = useState(20);

  useEffect(() => {
    api.get<AuditEvent[]>("/auditoria", { params: { limit } }).then((res) => setEvents(res.data));
  }, [limit]);

  return (
    <Card>
      <CardHeader title="Atividade recente" description="Cancelamentos, alterações em quadras e na equipe e solicitações de LGPD, com responsável e data." />
      {events === null ? (
        <SkeletonRows rows={3} />
      ) : events.length === 0 ? (
        <EmptyState icon={<History className="h-5 w-5" />} title="Nenhuma atividade registrada" description="As ações relevantes da equipe serão exibidas aqui." />
      ) : (
        <>
          <ul className="divide-y divide-line-soft">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <span className="num w-24 shrink-0 text-xs text-ink-muted">{formatDateTime(e.createdAt)}</span>
                <span className="min-w-0 flex-1 text-ink">{e.summary}</span>
                <span className="text-xs font-medium text-ink-muted">{e.userName ?? "Sistema"}</span>
              </li>
            ))}
          </ul>
          {events.length >= limit && limit < 200 && (
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setLimit((l) => Math.min(l + 40, 200))}>
              Ver mais
            </Button>
          )}
        </>
      )}
    </Card>
  );
}
