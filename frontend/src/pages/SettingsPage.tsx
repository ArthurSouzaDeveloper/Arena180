import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, ImagePlus, Moon, Sun, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { copyText } from "../lib/clipboard";
import { useTheme } from "../lib/theme";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { ActivityLog, TeamSettings } from "../components/TeamSettings";
import { SubscriptionCard } from "../components/Billing";
import { errorMessage, formatPhone, initials, ROLE_LABELS } from "../lib/format";
import { api, fileUrl } from "../lib/api";
import { BRAND_PRESETS, brandTheme, isLightColor } from "../lib/brand";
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
      <PageHeader title="Configurações" description="Dados da arena e preferências deste dispositivo." />

      <Card>
        <CardHeader
          title="Link de agendamento"
          description="Compartilhe com seus clientes ou divulgue nas redes sociais. As reservas são feitas sem necessidade de login, e o pagamento é realizado na arena."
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
        <p className="mt-4 text-xs text-ink-muted">Para alterar o nome ou o endereço da arena, entre em contato com o suporte do Arena180.</p>
      </Card>

      <PublicPageSettings editable={can("settings.manage")} />
      <ArenaRules editable={can("settings.manage")} />

      {can("users.manage") && <TeamSettings />}
      {can("settings.manage") && <SubscriptionCard />}
      {can("audit.view") && <ActivityLog />}

      <Card>
        <CardHeader title="Aparência" description="Aplica-se somente a este dispositivo." />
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
      <CardHeader title="Contato e faltas" description="Telefone exibido aos clientes e regras para faltas sem aviso prévio." />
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
              hint="Exibido ao cliente para contato com a arena."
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
              A falta é registrada na agenda após o horário do jogo. O cliente que atingir o limite ainda poderá reservar pelo link, mas o horário
              será confirmado somente após o pagamento do sinal na arena. Caso não haja pagamento em até 2 horas, o horário será liberado automaticamente.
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
            <p className="text-xs text-ink-muted">Somente o proprietário ou o gerente podem alterar estas regras.</p>
          )}
        </form>
      )}
    </Card>
  );
}

const textareaClass =
  "w-full rounded-lg border border-line-strong bg-surface-raised px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-ring/40 disabled:opacity-60";

/** The arena's logo, colour, cover photo and description on its booking page, with a live preview. */
function PublicPageSettings({ editable }: { editable: boolean }) {
  const { toast } = useFeedback();
  const [settings, setSettings] = useState<ArenaSettings | null>(null);
  const [form, setForm] = useState({ brandColor: "", about: "", address: "", instagram: "", privacyEmail: "" });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "capa" | null>(null);

  function fill(data: ArenaSettings) {
    setSettings(data);
    setForm({
      brandColor: data.brandColor ?? "",
      about: data.about ?? "",
      address: data.address ?? "",
      instagram: data.instagram ? `@${data.instagram}` : "",
      privacyEmail: data.privacyEmail ?? "",
    });
  }

  useEffect(() => {
    api.get<ArenaSettings>("/arena").then((res) => fill(res.data));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put<ArenaSettings>("/arena", {
        brandColor: form.brandColor || null,
        about: form.about,
        address: form.address,
        instagram: form.instagram,
        privacyEmail: form.privacyEmail,
      });
      fill(res.data);
      toast("Página pública atualizada");
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function upload(kind: "logo" | "capa", file: File) {
    setUploading(kind);
    try {
      const body = new FormData();
      body.append("image", file);
      const res = await api.post<ArenaSettings>(`/arena/imagem/${kind}`, body);
      setSettings(res.data);
      toast(kind === "logo" ? "Logo atualizado" : "Foto de capa atualizada");
    } catch (err) {
      toast(errorMessage(err, "Não foi possível enviar a imagem."), { tone: "error" });
    } finally {
      setUploading(null);
    }
  }

  async function removeImage(kind: "logo" | "capa") {
    try {
      const res = await api.delete<ArenaSettings>(`/arena/imagem/${kind}`);
      setSettings(res.data);
    } catch (err) {
      toast(errorMessage(err, "Não foi possível tirar a imagem."), { tone: "error" });
    }
  }

  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Card>
      <CardHeader title="Página pública" description="Apresentação da arena na página pública de agendamento." />
      {!settings ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <form onSubmit={save} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <ImageField
                label="Logo"
                hint="Formato quadrado, PNG ou JPG, até 5 MB."
                url={settings.logoUrl}
                square
                editable={editable}
                busy={uploading === "logo"}
                onPick={(f) => upload("logo", f)}
                onRemove={() => removeImage("logo")}
              />
              <ImageField
                label="Foto de capa"
                hint="Formato horizontal, preferencialmente 1600 × 800."
                url={settings.coverUrl}
                editable={editable}
                busy={uploading === "capa"}
                onPick={(f) => upload("capa", f)}
                onRemove={() => removeImage("capa")}
              />
            </div>

            <fieldset disabled={!editable}>
              <legend className="mb-1.5 block text-[13px] font-medium text-ink-soft">Cor da arena</legend>
              <div className="flex flex-wrap items-center gap-2">
                <ColorSwatch color={null} active={!form.brandColor} onClick={() => setForm((f) => ({ ...f, brandColor: "" }))} />
                {BRAND_PRESETS.map((c) => (
                  <ColorSwatch key={c} color={c} active={form.brandColor.toUpperCase() === c} onClick={() => setForm((f) => ({ ...f, brandColor: c }))} />
                ))}
                <label className="ml-1 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-medium text-ink">
                  <input
                    type="color"
                    value={form.brandColor || "#1E4FD8"}
                    onChange={(e) => setForm((f) => ({ ...f, brandColor: e.target.value.toUpperCase() }))}
                    className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  Outra cor
                </label>
              </div>
              {form.brandColor && isLightColor(form.brandColor) && (
                <p className="mt-2 text-xs text-ink-muted">Cor clara: o cabeçalho utiliza texto escuro, e os botões, um tom mais escuro, para garantir a legibilidade.</p>
              )}
            </fieldset>

            <div>
              <label htmlFor="arena-about" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
                Sobre a arena
              </label>
              <textarea
                id="arena-about"
                rows={3}
                maxLength={600}
                value={form.about}
                onChange={set("about")}
                disabled={!editable}
                placeholder="Ex.: 3 quadras de areia com iluminação, vestiário e bar. Estacionamento grátis."
                className={textareaClass}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Endereço" value={form.address} onChange={set("address")} disabled={!editable} maxLength={160} placeholder="Rua, número, bairro, cidade" />
              <Input label="Instagram" value={form.instagram} onChange={set("instagram")} disabled={!editable} placeholder="@suaarena" />
            </div>
            <div className="max-w-sm">
              <Input
                label="E-mail para pedidos de privacidade"
                type="email"
                value={form.privacyEmail}
                onChange={set("privacyEmail")}
                disabled={!editable}
                placeholder="Opcional"
                hint="Exibido no aviso de privacidade para solicitações de cópia ou exclusão de dados (LGPD)."
              />
            </div>
            {editable ? (
              <Button type="submit" variant="primary" loading={saving}>
                Salvar página pública
              </Button>
            ) : (
              <p className="text-xs text-ink-muted">Somente o proprietário ou o gerente podem alterar a página pública.</p>
            )}
          </form>
          <PublicPreview name={settings.name} color={form.brandColor || null} logoUrl={settings.logoUrl} coverUrl={settings.coverUrl} about={form.about} />
        </div>
      )}
    </Card>
  );
}

function ColorSwatch({ color, active, onClick }: { color: string | null; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={color ? `Cor ${color}` : "Cor padrão do Arena180"}
      title={color ?? "Padrão do Arena180"}
      className={`flex h-9 w-9 items-center justify-center rounded-full ring-offset-2 ring-offset-surface-raised ${active ? "ring-2 ring-ink" : ""}`}
      style={{ background: color ?? "#0B1A30" }}
    >
      {active && <Check className="h-4 w-4 text-white" />}
    </button>
  );
}

function ImageField({
  label,
  hint,
  url,
  square,
  editable,
  busy,
  onPick,
  onRemove,
}: {
  label: string;
  hint: string;
  url: string | null;
  square?: boolean;
  editable: boolean;
  busy: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-ink-soft">{label}</p>
      <div className="flex items-center gap-3">
        <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-sunken ${square ? "h-16 w-16" : "h-16 w-28"}`}>
          {url ? <img src={fileUrl(url)} alt="" className={`h-full w-full ${square ? "object-contain" : "object-cover"}`} /> : <ImagePlus className="h-5 w-5 text-ink-faint" />}
        </div>
        {editable && (
          <div className="flex flex-col items-start gap-1">
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onPick(file);
                e.target.value = "";
              }}
            />
            <Button size="sm" loading={busy} onClick={() => input.current?.click()}>
              {url ? "Trocar" : "Enviar"}
            </Button>
            {url && (
              <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-bad">
                <Trash2 className="h-3 w-3" /> Tirar
              </button>
            )}
          </div>
        )}
      </div>
      <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>
    </div>
  );
}

/** A small phone-sized preview of the top of the booking page. */
function PublicPreview({ name, color, logoUrl, coverUrl, about }: { name: string; color: string | null; logoUrl: string | null; coverUrl: string | null; about: string }) {
  const theme = brandTheme(color);
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-ink-soft">Prévia</p>
      <div className="force-light overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" style={theme?.style} aria-hidden>
        <div className={`flex items-center gap-2.5 px-4 py-3 ${theme ? "" : "bg-navy text-white"}`} style={theme ? { background: theme.header.background, color: theme.header.color } : undefined}>
          {logoUrl ? (
            <img src={fileUrl(logoUrl)} alt="" className="h-8 w-8 rounded-lg bg-white object-contain p-0.5" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[11px] font-bold text-navy">{initials(name)}</span>
          )}
          <span className="truncate text-sm font-bold">{name}</span>
        </div>
        {coverUrl && <img src={fileUrl(coverUrl)} alt="" className="aspect-[2/1] w-full object-cover" />}
        <div className="space-y-3 p-4">
          {about && <p className="line-clamp-3 text-xs text-ink-soft">{about}</p>}
          <div className="flex gap-1.5">
            <span className="rounded-full bg-brand px-3 py-1 text-[11px] font-semibold text-brand-on">Quadra 1</span>
            <span className="rounded-full border border-line-strong px-3 py-1 text-[11px] font-semibold text-ink">Quadra 2</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {["18:00", "19:00", "20:00"].map((t, i) => (
              <span key={t} className={`num rounded-lg border py-1.5 text-center text-[11px] font-semibold ${i === 1 ? "border-brand bg-brand text-brand-on" : "border-line-strong text-ink"}`}>
                {t}
              </span>
            ))}
          </div>
          <span className="block rounded-lg bg-brand py-2 text-center text-xs font-semibold text-brand-on">Continuar</span>
        </div>
      </div>
    </div>
  );
}
