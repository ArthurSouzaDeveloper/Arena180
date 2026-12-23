import { FormEvent, useEffect, useState } from "react";
import { Copy, ExternalLink, Moon, Sun } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { copyText } from "../lib/clipboard";
import { useTheme } from "../lib/theme";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { ActivityLog, TeamSettings } from "../components/TeamSettings";
import { errorMessage, formatPhone, ROLE_LABELS } from "../lib/format";
import { api } from "../lib/api";
import { ArenaSettings } from "../types";
import { Checkbox, Input, Select } from "../components/ui/Field";
import { Skeleton } from "../components/ui/Skeleton";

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

      <ArenaRules editable={can("settings.manage")} />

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

/** Contact phone shown to players and the deposit rule for players who often miss games. */
function ArenaRules({ editable }: { editable: boolean }) {
  const { toast } = useFeedback();
  const [settings, setSettings] = useState<ArenaSettings | null>(null);
  const [phone, setPhone] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [after, setAfter] = useState(2);
  const [percent, setPercent] = useState(50);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get<ArenaSettings>("/arena").then((res) => {
      setSettings(res.data);
      setPhone(formatPhone(res.data.contactPhone));
      setEnabled(res.data.noShowDepositAfter !== null);
      setAfter(res.data.noShowDepositAfter ?? 2);
      setPercent(res.data.noShowDepositPercent);
    });
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put<ArenaSettings>("/arena", {
        contactPhone: phone.trim() || null,
        noShowDepositAfter: enabled ? after : null,
        noShowDepositPercent: percent,
      });
      setSettings(res.data);
      toast("Configurações salvas");
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Contato e faltas" description="Telefone que os clientes veem e o que acontece com quem falta sem avisar." />
      {!settings ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <form onSubmit={save} className="space-y-5">
          <div className="max-w-sm">
            <Input
              label="WhatsApp ou telefone da arena"
              type="tel"
              placeholder="(11) 99999-9999"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!editable}
              hint="Aparece para o cliente quando ele precisa falar com a arena."
            />
          </div>
          <div className="space-y-3 rounded-lg border border-line p-4">
            <Checkbox
              label={<span className="font-medium text-ink">Pedir sinal de quem falta muito</span>}
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              disabled={!editable}
            />
            <p className="text-sm text-ink-muted">
              A falta é marcada na agenda, depois do horário do jogo. Quem chegar ao limite ainda consegue reservar pelo link, mas o horário só fica
              confirmado depois que pagar o sinal na arena. Se não pagar em até 2 horas, o horário é liberado sozinho.
            </p>
            {enabled && (
              <div className="grid max-w-md gap-3 sm:grid-cols-2">
                <Select label="A partir de" value={after} onChange={(e) => setAfter(Number(e.target.value))} disabled={!editable}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? "1 falta" : `${n} faltas`} em 90 dias
                    </option>
                  ))}
                </Select>
                <Select label="Valor do sinal" value={percent} onChange={(e) => setPercent(Number(e.target.value))} disabled={!editable}>
                  {[30, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n === 100 ? "Valor inteiro do jogo" : `${n}% do valor do jogo`}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>
          {editable ? (
            <Button type="submit" variant="primary" loading={saving}>
              Salvar
            </Button>
          ) : (
            <p className="text-xs text-ink-muted">Só o dono ou o gerente podem mudar essas regras.</p>
          )}
        </form>
      )}
    </Card>
  );
}
