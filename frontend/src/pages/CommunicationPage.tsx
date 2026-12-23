import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, Check, HandCoins, HeartHandshake, MessageCircle, PencilLine } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { CommunicationOverview, TemplateKey } from "../types";
import { errorMessage, formatDate, formatMoney, formatPhone, todayIso } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

const TEMPLATE_INFO: Record<TemplateKey, { title: string; vars: string }> = {
  lembrete: { title: "Lembrete do jogo de amanhã", vars: "{nome} {data} {hora} {quadra} {arena}" },
  cobranca: { title: "Cobrança de mensalidade", vars: "{nome} {mes} {valor} {arena}" },
  saudade: { title: "Cliente sumido", vars: "{nome} {arena}" },
};

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (m, k) => values[k] ?? m);
}

/** Opened messages are remembered on this device for the day, so the team sees who is left. */
function useSent(day: string) {
  const key = `arena180.enviados.${day}`;
  const [sent, setSent] = useState<string[]>(() => JSON.parse(localStorage.getItem(key) ?? "[]"));
  const mark = (id: string) => {
    const next = [...new Set([...sent, id])];
    setSent(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return { sent: new Set(sent), mark };
}

function SendButton({ id, phone, text, sent, onSent }: { id: string; phone: string; text: string; sent: boolean; onSent: (id: string) => void }) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return <span className="text-xs text-ink-muted">Sem celular</span>;
  return (
    <a href={`https://wa.me/55${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => onSent(id)}>
      <Button size="sm" variant={sent ? "ghost" : "primary"} icon={sent ? <Check className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}>
        {sent ? "Aberto" : "WhatsApp"}
      </Button>
    </a>
  );
}

export function CommunicationPage() {
  const { can } = useAuth();
  const [data, setData] = useState<CommunicationOverview | null>(null);
  const [editing, setEditing] = useState<TemplateKey | null>(null);
  const today = todayIso();
  const { sent, mark } = useSent(today);

  function load() {
    api.get<CommunicationOverview>("/comunicacao").then((res) => setData(res.data));
  }
  useEffect(load, []);

  const monthName = data ? new Date(`${data.month}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long" }) : "";

  const section = (key: TemplateKey, icon: JSX.Element, description: string, count: number, body: JSX.Element) => (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {icon}
            {TEMPLATE_INFO[key].title}
            <Badge tone={count ? "info" : "neutral"}>{count}</Badge>
          </span>
        }
        description={description}
        actions={
          can("settings.manage") && (
            <Button size="sm" variant="ghost" icon={<PencilLine className="h-4 w-4" />} onClick={() => setEditing(key)}>
              Editar mensagem
            </Button>
          )
        }
      />
      <p className="mb-4 rounded-lg bg-surface-sunken px-3 py-2 text-[13px] italic text-ink-soft">“{data!.templates[key]}”</p>
      {body}
    </Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Comunicação"
        description="Mensagens prontas para o WhatsApp. O botão abre a conversa com o texto preenchido; você confere e envia pelo seu celular ou computador."
      />

      {!data ? (
        <Card>
          <SkeletonRows rows={5} />
        </Card>
      ) : (
        <>
          {section(
            "lembrete",
            <BellRing className="h-4 w-4 text-brand" />,
            `Quem joga amanhã, ${formatDate(data.tomorrow, { weekday: "long", day: "2-digit", month: "2-digit" })}. Lembrar evita falta.`,
            data.reminders.length,
            data.reminders.length === 0 ? (
              <EmptyState title="Nenhum jogo amanhã" description="Quando houver reservas para amanhã, elas aparecem aqui." />
            ) : (
              <ul className="divide-y divide-line-soft">
                {data.reminders.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="num w-12 font-bold text-ink">{r.startTime}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{r.customerName}</span>
                      <span className="num block text-xs text-ink-muted">
                        {r.courtName} · {formatPhone(r.customerPhone) || "sem telefone"}
                        {r.subscriptionId ? " · mensalista" : ""}
                      </span>
                    </span>
                    <SendButton
                      id={`l-${r.id}`}
                      phone={r.customerPhone}
                      sent={sent.has(`l-${r.id}`)}
                      onSent={mark}
                      text={fill(data.templates.lembrete, {
                        nome: r.customerName.split(" ")[0],
                        data: formatDate(data.tomorrow, { day: "2-digit", month: "2-digit" }),
                        hora: r.startTime,
                        quadra: r.courtName,
                        arena: data.arenaName,
                      })}
                    />
                  </li>
                ))}
              </ul>
            ),
          )}

          {section(
            "cobranca",
            <HandCoins className="h-4 w-4 text-warn" />,
            `Mensalistas com jogos de ${monthName} já jogados e ainda não pagos.`,
            data.dues.length,
            data.dues.length === 0 ? (
              <EmptyState title="Nenhuma mensalidade atrasada" description="Todos os mensalistas estão em dia com os jogos deste mês." />
            ) : (
              <ul className="divide-y divide-line-soft">
                {data.dues.map((d) => (
                  <li key={d.subscriptionId} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{d.customerName}</span>
                      <span className="num block text-xs text-ink-muted">
                        {d.games} {d.games === 1 ? "jogo" : "jogos"} em aberto · {formatPhone(d.customerPhone)}
                      </span>
                    </span>
                    <span className="num font-semibold text-warn">{formatMoney(d.remaining)}</span>
                    <SendButton
                      id={`c-${d.subscriptionId}`}
                      phone={d.customerPhone}
                      sent={sent.has(`c-${d.subscriptionId}`)}
                      onSent={mark}
                      text={fill(data.templates.cobranca, { nome: d.customerName.split(" ")[0], mes: monthName, valor: formatMoney(d.remaining), arena: data.arenaName })}
                    />
                  </li>
                ))}
              </ul>
            ),
          )}

          {section(
            "saudade",
            <HeartHandshake className="h-4 w-4 text-mens" />,
            "Clientes que jogaram entre 30 e 120 dias atrás e não voltaram. Mensalistas ativos não entram.",
            data.inactive.length,
            data.inactive.length === 0 ? (
              <EmptyState title="Ninguém sumido" description="Quem parar de jogar por mais de 30 dias aparece aqui." />
            ) : (
              <ul className="divide-y divide-line-soft">
                {data.inactive.map((c) => (
                  <li key={c.customerId} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <Link to={`/clientes?abrir=${c.customerId}`} className="block truncate font-medium text-ink hover:text-brand">
                        {c.name}
                      </Link>
                      <span className="num block text-xs text-ink-muted">Último jogo em {formatDate(c.lastGame)}</span>
                    </span>
                    <SendButton
                      id={`s-${c.customerId}`}
                      phone={c.phone}
                      sent={sent.has(`s-${c.customerId}`)}
                      onSent={mark}
                      text={fill(data.templates.saudade, { nome: c.name.split(" ")[0], arena: data.arenaName })}
                    />
                  </li>
                ))}
              </ul>
            ),
          )}
        </>
      )}

      {editing && data && (
        <TemplateModal
          templateKey={editing}
          value={data.templates[editing]}
          fallback={data.defaults[editing]}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}

function TemplateModal({ templateKey, value, fallback, onClose, onSaved }: { templateKey: TemplateKey; value: string; fallback: string; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [text, setText] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await api.put("/comunicacao/modelos", { [templateKey]: text });
      toast("Mensagem salva");
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível salvar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="md" title={TEMPLATE_INFO[templateKey].title} description="Vale para toda a equipe.">
      <div className="space-y-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={600}
          aria-label="Mensagem"
          className="w-full rounded-lg border border-line-strong bg-surface-raised px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-ring/40"
        />
        <p className="text-xs text-ink-muted">
          Palavras entre chaves são trocadas pelos dados de cada cliente: <span className="num">{TEMPLATE_INFO[templateKey].vars}</span>
        </p>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={() => setText(fallback)}>
            Voltar ao texto padrão
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={save}>
              Salvar
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
