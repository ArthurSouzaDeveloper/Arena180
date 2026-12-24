import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, MessageCircle, Plus, Trash2, Trophy } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { PaymentMethod, TournamentDetail, TournamentItem, TournamentMatch, TournamentStatus } from "../types";
import { errorMessage, formatDate, formatMoney, formatPhone, METHOD_LABELS, todayIso } from "../lib/format";
import { PageHeader } from "../components/ui/PageHeader";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input, Select } from "../components/ui/Field";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { SkeletonRows } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

const STATUS: Record<TournamentStatus, { label: string; tone: "info" | "ok" | "neutral" }> = {
  INSCRICOES: { label: "Inscrições abertas", tone: "info" },
  EM_ANDAMENTO: { label: "Em andamento", tone: "ok" },
  ENCERRADO: { label: "Encerrado", tone: "neutral" },
};
const FORMAT = { MATA_MATA: "Mata-mata", PONTOS_CORRIDOS: "Pontos corridos" };
const METHODS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"];

function roundName(round: number, total: number) {
  const left = total - round;
  return left === 0 ? "Final" : left === 1 ? "Semifinal" : left === 2 ? "Quartas de final" : left === 3 ? "Oitavas de final" : `Rodada ${round}`;
}

export function TournamentsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState<TournamentItem[] | null>(null);
  const [creating, setCreating] = useState(false);
  const openId = params.get("abrir");

  function load() {
    api.get<TournamentItem[]>("/torneios").then((res) => setList(res.data));
  }
  useEffect(load, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Torneios"
        description="Inscrição dos times, chaveamento ou tabela, e placar de cada jogo."
        actions={
          can("events.manage") && (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              Novo torneio
            </Button>
          )
        }
      />
      {!list ? (
        <Card>
          <SkeletonRows rows={3} />
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Trophy className="h-6 w-6" />}
            title="Nenhum torneio ainda"
            description="Crie um torneio e inscreva os times. O sistema gera os jogos em formato mata-mata ou pontos corridos."
            action={
              can("events.manage") && (
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                  Criar torneio
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((t) => (
            <button key={t.id} onClick={() => setParams({ abrir: t.id })} className="text-left">
              <Card className="h-full p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15px] font-semibold text-ink">{t.name}</p>
                  <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                </div>
                <p className="mt-1 text-[13px] text-ink-muted">
                  {FORMAT[t.format]}
                  {t.sport ? ` · ${t.sport}` : ""} · começa {formatDate(t.startDate, { day: "2-digit", month: "2-digit" })}
                </p>
                <p className="mt-4 text-sm text-ink-soft">
                  {t.teams} {t.teams === 1 ? "time" : "times"}
                  {t.entryFee ? ` · inscrição ${formatMoney(t.entryFee)}` : ""}
                </p>
              </Card>
            </button>
          ))}
        </div>
      )}
      {creating && <NewTournamentModal onClose={() => setCreating(false)} onCreated={(id) => { load(); setParams({ abrir: id }); }} />}
      {openId && <TournamentModal id={openId} onClose={() => setParams({})} onChanged={load} />}
    </div>
  );
}

function NewTournamentModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [form, setForm] = useState({ name: "", sport: "", format: "MATA_MATA", startDate: todayIso(), entryFee: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api.post<{ id: string }>("/torneios", { ...form, sport: form.sport || null, entryFee: form.entryFee ? Number(form.entryFee) : null });
      onClose();
      onCreated(res.data.id);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível criar."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="md" title="Novo torneio">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Nome" placeholder="Copa de Verão" value={form.name} onChange={set("name")} required />
          <Input label="Modalidade" placeholder="Futebol society" value={form.sport} onChange={set("sport")} />
          <Select label="Formato" value={form.format} onChange={set("format")} hint={form.format === "MATA_MATA" ? "Quem perde sai. Sem empate." : "Todos contra todos; vitória vale 3, empate 1."}>
            <option value="MATA_MATA">Mata-mata</option>
            <option value="PONTOS_CORRIDOS">Pontos corridos</option>
          </Select>
          <Input label="Começa em" type="date" value={form.startDate} onChange={set("startDate")} required />
          <Input label="Inscrição por time (R$)" type="number" min={0} step="0.01" value={form.entryFee} onChange={set("entryFee")} hint="Deixe em branco para inscrição gratuita." />
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Criar e inscrever times
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TournamentModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<TournamentDetail | null>(null);
  const [team, setTeam] = useState({ name: "", contactName: "", contactPhone: "" });
  const [paying, setPaying] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [editing, setEditing] = useState<TournamentMatch | null>(null);

  function load() {
    api.get<TournamentDetail>(`/torneios/${id}`).then((res) => setData(res.data));
  }
  useEffect(load, [id]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      toast(ok);
      load();
      onChanged();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    }
  }

  async function addTeam(e: FormEvent) {
    e.preventDefault();
    await run(() => api.post(`/torneios/${id}/times`, { name: team.name, contactName: team.contactName || null, contactPhone: team.contactPhone || null }), "Time inscrito");
    setTeam({ name: "", contactName: "", contactPhone: "" });
  }

  async function start() {
    if (!data) return;
    const ok = await confirm({
      title: "Fechar inscrições e montar os jogos?",
      description: `${data.teams.length} times. Após esta etapa, não será possível incluir ou remover times.`,
      confirmLabel: "Montar os jogos",
    });
    if (ok) await run(() => api.post(`/torneios/${id}/iniciar`), "Jogos montados");
  }

  const teamName = (tid: string | null) => data?.teams.find((t) => t.id === tid)?.name ?? null;
  const rounds = data ? Math.max(0, ...data.matches.map((m) => m.round)) : 0;

  return (
    <Modal open onClose={onClose} size="lg" title={data?.name ?? "Torneio"} description={data ? `${FORMAT[data.format]} · ${STATUS[data.status].label}` : undefined}>
      {!data ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="space-y-6">
          {data.champion && (
            <div className="flex items-center gap-3 rounded-xl bg-warn-soft px-4 py-3">
              <Trophy className="h-6 w-6 text-warn" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-warn">Campeão</p>
                <p className="text-lg font-bold text-ink">{data.champion}</p>
              </div>
            </div>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink">
              Times ({data.teams.length}){data.entryFee ? ` · inscrição ${formatMoney(data.entryFee)}` : ""}
            </h3>
            {data.teams.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhum time inscrito.</p>
            ) : (
              <ul className="divide-y divide-line-soft rounded-lg border border-line">
                {data.teams.map((t) => {
                  const digits = (t.contactPhone ?? "").replace(/\D/g, "");
                  return (
                    <li key={t.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">{t.name}</span>
                        {(t.contactName || t.contactPhone) && (
                          <span className="num block text-xs text-ink-muted">{[t.contactName, formatPhone(t.contactPhone)].filter(Boolean).join(" · ")}</span>
                        )}
                      </span>
                      {data.entryFee ? (
                        t.paid ? (
                          <Badge tone="ok">Inscrição paga</Badge>
                        ) : paying === t.id ? (
                          <span className="flex flex-wrap items-center gap-1.5">
                            <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} aria-label="Forma de pagamento" className="h-8 rounded-lg border border-line-strong bg-surface-raised px-2 text-sm">
                              {METHODS.map((m) => (
                                <option key={m} value={m}>
                                  {METHOD_LABELS[m]}
                                </option>
                              ))}
                            </select>
                            <Button size="sm" variant="primary" onClick={() => run(() => api.post(`/torneios/times/${t.id}/inscricao`, { method }), "Inscrição recebida").then(() => setPaying(null))}>
                              Confirmar
                            </Button>
                          </span>
                        ) : (
                          can("bookings.manage") && (
                            <Button size="sm" onClick={() => setPaying(t.id)}>
                              Receber inscrição
                            </Button>
                          )
                        )
                      ) : null}
                      {digits.length >= 10 && (
                        <a href={`https://wa.me/55${digits}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${t.name}`} className="rounded p-1.5 text-ink-muted hover:bg-surface-sunken">
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                      {data.status === "INSCRICOES" && can("bookings.manage") && (
                        <button onClick={() => run(() => api.delete(`/torneios/times/${t.id}`), "Time removido")} aria-label={`Tirar ${t.name}`} className="rounded p-1.5 text-ink-muted hover:bg-bad-soft hover:text-bad">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {data.status === "INSCRICOES" && can("bookings.manage") && (
              <form onSubmit={addTeam} className="mt-3 grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-end">
                <Input label="Time" value={team.name} onChange={(e) => setTeam({ ...team, name: e.target.value })} required />
                <Input label="Responsável" value={team.contactName} onChange={(e) => setTeam({ ...team, contactName: e.target.value })} />
                <Input label="Celular" inputMode="tel" value={team.contactPhone} onChange={(e) => setTeam({ ...team, contactPhone: e.target.value })} />
                <Button type="submit" icon={<Plus className="h-4 w-4" />}>
                  Inscrever
                </Button>
              </form>
            )}
          </section>

          {data.status === "INSCRICOES" ? (
            can("events.manage") && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken px-4 py-3">
                <p className="text-sm text-ink-soft">Quando todos os times estiverem inscritos, monte os jogos. A ordem de inscrição define o chaveamento.</p>
                <Button variant="primary" onClick={start} disabled={data.teams.length < 2}>
                  Montar os jogos
                </Button>
              </div>
            )
          ) : data.format === "MATA_MATA" ? (
            <section>
              <h3 className="mb-3 text-sm font-semibold text-ink">Chaveamento</h3>
              <div className="flex gap-4 overflow-x-auto pb-2">
                {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => (
                  <div key={r} className="flex min-w-[200px] flex-1 flex-col">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{roundName(r, rounds)}</p>
                    <div className="flex flex-1 flex-col justify-around gap-3">
                      {data.matches
                        .filter((m) => m.round === r)
                        .map((m) => (
                          <MatchCard key={m.id} match={m} teamName={teamName} onEdit={can("bookings.manage") && data.status !== "ENCERRADO" ? setEditing : undefined} />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-ink">Classificação</h3>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-surface-sunken text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Time</th>
                        {["P", "J", "V", "E", "D", "SG"].map((h) => (
                          <th key={h} className="px-2 py-2 text-right">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.standings!.map((s, i) => (
                        <tr key={s.teamId} className="border-t border-line-soft">
                          <td className="num px-3 py-2 text-ink-muted">{i + 1}</td>
                          <td className="px-3 py-2 font-medium text-ink">{s.name}</td>
                          <td className="num px-2 py-2 text-right font-bold">{s.points}</td>
                          <td className="num px-2 py-2 text-right">{s.played}</td>
                          <td className="num px-2 py-2 text-right">{s.wins}</td>
                          <td className="num px-2 py-2 text-right">{s.draws}</td>
                          <td className="num px-2 py-2 text-right">{s.losses}</td>
                          <td className="num px-2 py-2 text-right">{s.goalDiff > 0 ? `+${s.goalDiff}` : s.goalDiff}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-ink">Jogos</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => (
                    <div key={r}>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">Rodada {r}</p>
                      <div className="space-y-2">
                        {data.matches
                          .filter((m) => m.round === r)
                          .map((m) => (
                            <MatchCard key={m.id} match={m} teamName={teamName} onEdit={can("bookings.manage") && data.status !== "ENCERRADO" ? setEditing : undefined} />
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              {data.status === "EM_ANDAMENTO" && can("events.manage") && (
                <div className="flex justify-end">
                  <Button icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => run(() => api.post(`/torneios/${id}/encerrar`), "Torneio encerrado")}>
                    Encerrar torneio
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {editing && data && (
        <ScoreModal
          match={editing}
          teamName={teamName}
          knockout={data.format === "MATA_MATA"}
          onClose={() => setEditing(null)}
          onSaved={() => {
            load();
            onChanged();
          }}
        />
      )}
    </Modal>
  );
}

function MatchCard({ match, teamName, onEdit }: { match: TournamentMatch; teamName: (id: string | null) => string | null; onEdit?: (m: TournamentMatch) => void }) {
  const ready = Boolean(match.teamAId && match.teamBId);
  const bye = !ready && match.round === 1 && match.winnerId;
  const row = (id: string | null, score: number | null) => (
    <div className={`flex items-center justify-between gap-2 px-3 py-1.5 ${match.winnerId && match.winnerId === id ? "font-semibold text-ink" : "text-ink-soft"}`}>
      <span className="truncate">{teamName(id) ?? (bye ? "Folga" : "A definir")}</span>
      <span className="num w-6 text-right">{score ?? ""}</span>
    </div>
  );
  const body = (
    <div className={`overflow-hidden rounded-lg border text-sm ${match.winnerId ? "border-line" : ready ? "border-brand/40" : "border-dashed border-line"} bg-surface-raised`}>
      {row(match.teamAId, match.scoreA)}
      <div className="border-t border-line-soft" />
      {row(match.teamBId, match.scoreB)}
      {(match.courtName || match.scheduledAt) && (
        <p className="num border-t border-line-soft px-3 py-1 text-[11px] text-ink-muted">
          {[match.scheduledAt && new Date(match.scheduledAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), match.courtName].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
  return onEdit && ready ? (
    <button onClick={() => onEdit(match)} className="block w-full text-left transition-shadow hover:shadow-md">
      {body}
    </button>
  ) : (
    body
  );
}

function ScoreModal({ match, teamName, knockout, onClose, onSaved }: { match: TournamentMatch; teamName: (id: string | null) => string | null; knockout: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [a, setA] = useState(match.scoreA?.toString() ?? "");
  const [b, setB] = useState(match.scoreB?.toString() ?? "");
  const [court, setCourt] = useState(match.courtName ?? "");
  const [when, setWhen] = useState(match.scheduledAt ? new Date(new Date(match.scheduledAt).getTime() - 3 * 3600_000).toISOString().slice(0, 16) : "");
  const [saving, setSaving] = useState(false);

  async function save(clear = false) {
    setSaving(true);
    try {
      await api.put(`/torneios/jogos/${match.id}/agenda`, { courtName: court || null, scheduledAt: when ? `${when}:00-03:00` : null });
      if (clear || (a !== "" && b !== "")) {
        await api.put(`/torneios/jogos/${match.id}/placar`, clear ? { scoreA: null, scoreB: null } : { scoreA: Number(a), scoreB: Number(b) });
      }
      toast("Jogo salvo");
      onSaved();
      onClose();
    } catch (err) {
      toast(errorMessage(err, "Não foi possível salvar."), { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} size="sm" title={`${teamName(match.teamAId)} x ${teamName(match.teamBId)}`} description={knockout ? "No mata-mata não tem empate: lance o placar com o desempate." : undefined}>
      <div className="space-y-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
          <Input label={teamName(match.teamAId) ?? ""} type="number" min={0} value={a} onChange={(e) => setA(e.target.value)} className="text-center" />
          <span className="pb-2.5 text-ink-muted">x</span>
          <Input label={teamName(match.teamBId) ?? ""} type="number" min={0} value={b} onChange={(e) => setB(e.target.value)} className="text-center" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Quadra" value={court} onChange={(e) => setCourt(e.target.value)} />
          <Input label="Dia e hora" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          {match.scoreA !== null ? (
            <Button variant="ghost" onClick={() => save(true)}>
              Apagar placar
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={() => save()}>
              Salvar
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
