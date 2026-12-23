import { FormEvent, useEffect, useState } from "react";
import { Building2, LogOut, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { Arena } from "../types";
import { errorMessage } from "../lib/format";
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
        description: "A equipe da arena deixa de conseguir entrar e a página de agendamento sai do ar. Nenhum dado é apagado.",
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
              <Input label="Senha inicial" required type="password" minLength={6} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} hint="Mínimo de 6 caracteres." />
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
                    <td className="px-4 py-3">{arena.active ? <Badge tone="ok">Ativa</Badge> : <Badge tone="bad">Desativada</Badge>}</td>
                    <td className="px-4 py-3 text-right">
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
    </div>
  );
}
