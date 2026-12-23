import { useState } from "react";
import { Copy, ExternalLink, Moon, Sun } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { copyText } from "../lib/clipboard";
import { useTheme } from "../lib/theme";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { ActivityLog, TeamSettings } from "../components/TeamSettings";
import { ROLE_LABELS } from "../lib/format";

export function SettingsPage() {
  const { quadra, user, can } = useAuth();
  const { toast } = useFeedback();
  const { theme, toggle } = useTheme();
  const [copied, setCopied] = useState(false);
  const bookingUrl = quadra ? `${window.location.origin}/agendar/${quadra.slug}` : "";

  async function copy() {
    try {
      await copyText(bookingUrl);
      setCopied(true);
      toast("Link copiado");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Não foi possível copiar. Selecione o link e copie manualmente.", { tone: "error" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" description="Dados da arena e preferências deste aparelho." />

      <Card>
        <CardHeader
          title="Link de agendamento"
          description="Envie para seus clientes ou coloque na bio do Instagram. Eles reservam sem precisar de login, e o pagamento é feito na arena."
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={bookingUrl}
            aria-label="Link de agendamento"
            onFocus={(e) => e.target.select()}
            className="h-10 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-sunken px-3 text-sm text-ink"
          />
          <div className="flex gap-2">
            <Button variant="primary" onClick={copy} icon={<Copy className="h-4 w-4" />}>
              {copied ? "Copiado" : "Copiar link"}
            </Button>
            <a href={bookingUrl} target="_blank" rel="noreferrer">
              <Button icon={<ExternalLink className="h-4 w-4" />}>Abrir</Button>
            </a>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Arena" />
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">Nome</dt>
            <dd className="mt-0.5 font-medium text-ink">{quadra?.name}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Endereço da página</dt>
            <dd className="mt-0.5 font-medium text-ink">/agendar/{quadra?.slug}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Você</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {user?.name} · {ROLE_LABELS[user?.role ?? ""]}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">E-mail de acesso</dt>
            <dd className="mt-0.5 font-medium text-ink">{user?.email}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-ink-muted">Para mudar o nome ou o endereço da arena, fale com o suporte do Arena180.</p>
      </Card>

      {can("users.manage") && <TeamSettings />}
      {can("audit.view") && <ActivityLog />}

      <Card>
        <CardHeader title="Aparência" description="Vale só para este aparelho." />
        <div className="inline-flex rounded-lg bg-surface-sunken p-1" role="radiogroup" aria-label="Tema">
          {(
            [
              ["light", "Claro", Sun],
              ["dark", "Escuro", Moon],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              role="radio"
              aria-checked={theme === value}
              onClick={() => theme !== value && toggle()}
              className={`flex items-center gap-2 rounded-md px-4 py-1.5 text-sm font-semibold ${
                theme === value ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
