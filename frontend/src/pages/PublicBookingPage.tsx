import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CalendarClock, CalendarDays, Check, ChevronLeft, Hourglass, Repeat, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { Availability, Booking, MensalistaHours, MensalistaQuote, Subscription } from "../types";
import { addDaysIso, errorMessage, formatDate, formatMoney, todayIso, WEEKDAYS, WEEKDAYS_SHORT } from "../lib/format";
import { usePublicArena } from "../lib/useArena";
import { ArenaIntro, PublicShell, StickyBar } from "../components/PublicShell";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";
import { Alert } from "../components/ui/Alert";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

const CANCEL_HOURS = 24;
const DAYS_AHEAD = 14;

function formatDuration(minutes?: number) {
  if (!minutes) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

function Chip({ active, children, onClick, label }: { active: boolean; children: React.ReactNode; onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
        active ? "border-brand bg-brand text-brand-on" : "border-line-strong bg-surface-raised text-ink hover:border-ink-faint"
      }`}
    >
      {children}
    </button>
  );
}

function CustomerFields({
  privacyTo,
  name,
  phone,
  consent,
  onName,
  onPhone,
  onConsent,
}: {
  privacyTo: string;
  name: string;
  phone: string;
  consent: boolean;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
  onConsent: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <Input label="Nome completo" required autoComplete="name" value={name} onChange={(e) => onName(e.target.value)} />
      <Input
        label="Celular com DDD"
        required
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="(11) 99999-9999"
        value={phone}
        onChange={(e) => onPhone(e.target.value)}
        hint="Utilizado pela arena para contato sobre a reserva."
      />
      <div className="rounded-xl border border-line bg-surface-raised p-4 text-sm">
        <p className="font-semibold text-ink">Política da arena</p>
        <p className="mt-1 text-ink-soft">
          Cancelamento grátis até {CANCEL_HOURS} horas antes do jogo, pelo link que aparece ao confirmar. O pagamento é feito na
          arena, antes do jogo.
        </p>
      </div>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-soft">
        <input type="checkbox" required checked={consent} onChange={(e) => onConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
        <span>
          Li a política da arena e o{" "}
          <a href={privacyTo} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">
            aviso de privacidade
          </a>
          , e autorizo o uso do meu nome e celular para esta reserva.
        </span>
      </label>
    </div>
  );
}

export function PublicBookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const { arenaName, brand, contactPhone, courts, notFound, bookingPaused } = usePublicArena(slug);
  const shell = { arenaName, brand, privacyTo: `/agendar/${slug}/privacidade` };
  const [mode, setMode] = useState<"AVULSO" | "MENSALISTA">("AVULSO");
  const [courtId, setCourtId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [withExtraBlock, setWithExtraBlock] = useState(false);
  const [step, setStep] = useState<"escolha" | "dados">("escolha");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);

  const [weekday, setWeekday] = useState(new Date().getDay());
  const [mensalistaStart, setMensalistaStart] = useState("");
  const [mensalistaHours, setMensalistaHours] = useState<MensalistaHours | null>(null);
  const [quote, setQuote] = useState<MensalistaQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [confirmedSubscription, setConfirmedSubscription] = useState<Subscription | null>(null);

  useEffect(() => {
    if (courts && courts.length > 0 && !courtId) setCourtId(courts[0].id);
  }, [courts, courtId]);

  const selectedCourt = useMemo(() => courts?.find((c) => c.id === courtId), [courts, courtId]);
  const mensalistaCourts = useMemo(() => (courts ?? []).filter((c) => c.mensalistaHourlyRate), [courts]);

  function loadAvailability() {
    if (!slug || !courtId) return;
    setLoadingAvailability(true);
    api
      .get(`/booking/${slug}/courts/${courtId}/availability`, { params: { date } })
      .then((res) => setAvailability(res.data))
      .catch(() => setAvailability(null))
      .finally(() => setLoadingAvailability(false));
  }

  useEffect(() => {
    setSelectedSlot(null);
    setWithExtraBlock(false);
    if (mode === "AVULSO") loadAvailability();
  }, [slug, courtId, date, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!slug || !courtId || mode !== "MENSALISTA") return;
    setQuote(null);
    setMensalistaStart("");
    api
      .get(`/booking/${slug}/courts/${courtId}/mensalista/hours`, { params: { weekday } })
      .then((res) => setMensalistaHours(res.data))
      .catch(() => setMensalistaHours({ open: false }));
  }, [slug, courtId, mode, weekday]);

  useEffect(() => {
    if (mode === "MENSALISTA" && selectedCourt && !selectedCourt.mensalistaHourlyRate && mensalistaCourts[0]) {
      setCourtId(mensalistaCourts[0].id);
    }
  }, [mode, selectedCourt, mensalistaCourts]);

  const mensalistaTimes = useMemo(() => {
    const h = mensalistaHours;
    if (!h?.open || !h.openTime || !h.closeTime || !h.slotMinutes) return [] as string[];
    const options: string[] = [];
    let cursor = h.openTime;
    while (cursor < h.closeTime) {
      const [hh, mm] = cursor.split(":").map(Number);
      const end = new Date(0, 0, 0, hh, mm + h.slotMinutes);
      const endStr = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
      if (endStr > h.closeTime || endStr <= cursor) break;
      options.push(cursor);
      cursor = endStr;
    }
    return options;
  }, [mensalistaHours]);

  useEffect(() => {
    if (!slug || !courtId || !mensalistaStart) return;
    setQuoteLoading(true);
    setError(null);
    setQuote(null);
    api
      .get(`/booking/${slug}/courts/${courtId}/mensalista/quote`, { params: { weekday, startTime: mensalistaStart } })
      .then((res) => setQuote(res.data))
      .catch((err) => setError(errorMessage(err, "Esse horário não está livre em todas as semanas. Escolha outro.")))
      .finally(() => setQuoteLoading(false));
  }, [slug, courtId, weekday, mensalistaStart]);

  const days = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => addDaysIso(todayIso(), i)), []);
  const slotEnd = availability?.slots.find((s) => s.startTime === selectedSlot)?.endTime;
  const totalPrice = availability?.hourlyRate ? Number(availability.hourlyRate) + (withExtraBlock ? Number(availability.extraBlockPrice ?? 0) : 0) : 0;
  const canContinue = mode === "AVULSO" ? Boolean(selectedSlot) : Boolean(quote);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!slug || !courtId) return;
    setSubmitting(true);
    setError(null);
    try {
      if (mode === "AVULSO") {
        const res = await api.post(`/booking/${slug}/courts/${courtId}`, {
          date,
          startTime: selectedSlot,
          withExtraBlock,
          customerName,
          customerPhone,
          acceptedPrivacy: consent,
        });
        setConfirmedBooking(res.data);
      } else {
        const res = await api.post(`/booking/${slug}/courts/${courtId}/mensalista`, {
          weekday,
          startTime: mensalistaStart,
          customerName,
          customerPhone,
          acceptedPrivacy: consent,
        });
        setConfirmedSubscription(res.data);
      }
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorMessage(err, "Não foi possível concluir. Tente outro horário."));
      if (mode === "AVULSO") {
        setStep("escolha");
        loadAvailability();
      }
    } finally {
      setSubmitting(false);
    }
  }

  function restart() {
    setConfirmedBooking(null);
    setConfirmedSubscription(null);
    setStep("escolha");
    setSelectedSlot(null);
    setMensalistaStart("");
    setQuote(null);
    setConsent(false);
    loadAvailability();
  }

  const subtitle = "Reserve em menos de um minuto";

  if (notFound) {
    return (
      <PublicShell arenaName="Arena não encontrada">
        <EmptyState title="Não encontramos esta arena" description="Verifique o link com a arena. Ele pode ter sido alterado ou desativado." />
      </PublicShell>
    );
  }

  // Confirmation screens
  if (confirmedBooking) {
    const cancelUrl = `/agendar/${slug}/cancelar/${confirmedBooking.id}?token=${confirmedBooking.cancelToken}`;
    const deposit = confirmedBooking.depositRequired;
    const contact = deposit?.contactPhone?.replace(/\D/g, "") ?? "";
    return (
      <PublicShell {...shell}>
        <div className="text-center">
          <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${deposit ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>
            {deposit ? <Hourglass className="h-8 w-8" /> : <Check className="h-8 w-8" />}
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">{deposit ? "Horário reservado, falta o sinal" : "Reserva confirmada"}</h1>
          <p className="mt-1 text-sm text-ink-muted">{deposit ? "O horário permanece reservado até o pagamento do sinal." : "Apresente esta tela na arena, se necessário."}</p>
        </div>
        {deposit && (
          <div className="mt-6 rounded-xl border border-warn/40 bg-warn-soft p-4 text-sm text-ink">
            <p>
              Pague o sinal de <strong className="num">{formatMoney(deposit.amount)}</strong> na arena até{" "}
              <strong className="num">
                {new Date(deposit.holdExpiresAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </strong>
              . Se não for pago até lá, o horário é liberado para outra pessoa.
            </p>
            <p className="mt-2 text-ink-muted">A arena pede sinal para quem faltou a outros jogos sem avisar.</p>
            {contact.length >= 10 && (
              <a href={`https://wa.me/55${contact}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-brand underline">
                Falar com a arena pelo WhatsApp
              </a>
            )}
          </div>
        )}
        <dl className="mb-4 mt-6 space-y-2.5 rounded-xl border border-line bg-surface-raised p-5 text-sm">
          {[
            ["Quadra", selectedCourt?.name],
            ["Data", formatDate(confirmedBooking.date, { weekday: "long", day: "2-digit", month: "2-digit" })],
            ["Horário", `${confirmedBooking.startTime} às ${confirmedBooking.endTime}`],
            ["Nome", confirmedBooking.customerName],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="text-right font-semibold first-letter:uppercase">{v}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 border-t border-line pt-2.5">
            <dt className="text-ink-muted">Valor</dt>
            <dd className="num font-bold">{formatMoney(confirmedBooking.totalPrice)}</dd>
          </div>
          {!deposit && (
            <p className="flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
              <Wallet className="h-4 w-4" /> Pagamento na arena, antes do jogo
            </p>
          )}
        </dl>
        <Alert tone="info">
          Guarde o link para cancelar até {CANCEL_HOURS} horas antes:{" "}
          <Link to={cancelUrl} className="font-semibold underline">
            cancelar esta reserva
          </Link>
        </Alert>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <Button variant="primary" onClick={restart}>
            Fazer outra reserva
          </Button>
          <Link to={`/agendar/${slug}/minhas-reservas`}>
            <Button className="w-full">Minhas reservas</Button>
          </Link>
        </div>
      </PublicShell>
    );
  }

  if (confirmedSubscription) {
    const cancelUrl = `/agendar/${slug}/mensalista/${confirmedSubscription.id}/cancelar?token=${confirmedSubscription.cancelToken}`;
    return (
      <PublicShell {...shell}>
        <div className="text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-mens-soft text-mens">
            <Repeat className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Horário fixo confirmado</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Toda {WEEKDAYS[confirmedSubscription.weekday].toLowerCase()}, das {confirmedSubscription.startTime} às {confirmedSubscription.endTime},
            até que haja cancelamento pelo cliente ou pela arena.
          </p>
        </div>
        <div className="mt-6 space-y-4">
          <Alert tone="warn">O valor mensal é acertado diretamente com a arena.</Alert>
          <Alert tone="info">
            Guarde este link se precisar encerrar:{" "}
            <Link to={cancelUrl} className="font-semibold underline">
              cancelar horário fixo
            </Link>
          </Alert>
          <Button variant="primary" className="w-full" onClick={restart}>
            Voltar para a arena
          </Button>
        </div>
      </PublicShell>
    );
  }

  // Step 2: customer details
  if (step === "dados") {
    return (
      <PublicShell {...shell} subtitle="Seus dados">
        <button type="button" onClick={() => setStep("escolha")} className="mb-4 flex items-center gap-1 text-sm font-semibold text-brand">
          <ChevronLeft className="h-4 w-4" /> Trocar horário
        </button>
        <div className="mb-5 rounded-xl bg-surface-sunken p-4">
          <p className="font-semibold text-ink">{selectedCourt?.name}</p>
          <p className="num text-sm text-ink-muted">
            {mode === "AVULSO"
              ? `${formatDate(date, { weekday: "long", day: "2-digit", month: "2-digit" })} · ${selectedSlot}–${slotEnd ?? ""} · ${formatMoney(totalPrice)}`
              : `Toda ${WEEKDAYS[weekday].toLowerCase()} · ${mensalistaStart} · ${formatMoney(quote?.pricePerOccurrence)} por jogo`}
          </p>
        </div>
        <form id="customer-form" onSubmit={submit} className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <CustomerFields privacyTo={shell.privacyTo} name={customerName} phone={customerPhone} consent={consent} onName={setCustomerName} onPhone={setCustomerPhone} onConsent={setConsent} />
        </form>
        <StickyBar>
          <Button type="submit" form="customer-form" variant="primary" loading={submitting} disabled={!consent} className="h-12 w-full text-[15px]">
            {mode === "AVULSO" ? "Confirmar reserva" : "Confirmar horário fixo"}
          </Button>
        </StickyBar>
      </PublicShell>
    );
  }

  // Step 1: choose
  return (
    <PublicShell {...shell} subtitle={subtitle}>
      <ArenaIntro brand={brand} contactPhone={contactPhone} />
      {courts === null ? (
        <div className="space-y-4">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-16" />
          <Skeleton className="h-40" />
        </div>
      ) : bookingPaused ? (
        <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="Reservas online pausadas" description="No momento, esta arena não está recebendo reservas pelo link. Entre em contato diretamente com a arena." />
      ) : courts.length === 0 ? (
        <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="Nenhuma quadra disponível agora" description="Entre em contato com a arena para reservar." />
      ) : (
        <div className="space-y-6">
          {mensalistaCourts.length > 0 && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-sunken p-1" role="tablist">
              {(
                [
                  ["AVULSO", "Avulso", CalendarClock],
                  ["MENSALISTA", "Horário fixo", Repeat],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  role="tab"
                  aria-selected={mode === value}
                  onClick={() => {
                    setMode(value);
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold ${
                    mode === value ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
          )}

          <section aria-label="Quadra">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">Quadra</p>
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {(mode === "MENSALISTA" ? mensalistaCourts : courts).map((court) => (
                <Chip key={court.id} active={court.id === courtId} onClick={() => setCourtId(court.id)}>
                  {court.name}
                </Chip>
              ))}
            </div>
          </section>

          {mode === "AVULSO" ? (
            <>
              <section aria-label="Dia">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">Dia</p>
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {days.map((d) => {
                    const dt = new Date(`${d}T12:00:00`);
                    const active = d === date;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDate(d)}
                        aria-pressed={active}
                        aria-label={formatDate(d, { weekday: "long", day: "numeric", month: "long" })}
                        className={`flex w-[58px] shrink-0 flex-col items-center rounded-xl border py-2 ${
                          active ? "border-brand bg-brand text-white" : "border-line-strong bg-surface-raised text-ink"
                        }`}
                      >
                        <span className={`text-[11px] font-medium ${active ? "text-white/80" : "text-ink-muted"}`}>
                          {d === todayIso() ? "Hoje" : WEEKDAYS_SHORT[dt.getDay()]}
                        </span>
                        <span className="num text-lg font-bold">{dt.getDate()}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section aria-label="Horários">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Horários</p>
                  {availability?.open && availability.hourlyRate && (
                    <p className="num text-[13px] text-ink-muted">
                      {formatDuration(availability.slotMinutes)} · {formatMoney(availability.hourlyRate)}
                    </p>
                  )}
                </div>
                {error && (
                  <div className="mb-3">
                    <Alert tone="error">{error}</Alert>
                  </div>
                )}
                {loadingAvailability ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {Array.from({ length: 8 }, (_, i) => (
                      <Skeleton key={i} className="h-12" />
                    ))}
                  </div>
                ) : !availability ? (
                  <Alert tone="error">Não foi possível carregar os horários. Tente de novo.</Alert>
                ) : !availability.open ? (
                  <Alert tone="warn">Quadra fechada neste dia{availability.reason ? `: ${availability.reason}` : ""}.</Alert>
                ) : availability.slots.every((s) => !s.available) ? (
                  <Alert tone="warn">Todos os horários deste dia já foram reservados. Escolha outro dia.</Alert>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {availability.slots.map((slot) => {
                      const active = selectedSlot === slot.startTime;
                      return (
                        <button
                          key={slot.startTime}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSelectedSlot(active ? null : slot.startTime)}
                          aria-pressed={active}
                          className={`num h-12 rounded-xl border text-[15px] font-semibold transition-colors ${
                            active
                              ? "border-brand bg-brand text-white"
                              : slot.available
                                ? "border-line-strong bg-surface-raised text-ink hover:border-brand"
                                : "cursor-not-allowed border-transparent bg-line-soft text-ink-faint line-through"
                          }`}
                        >
                          {slot.startTime}
                        </button>
                      );
                    })}
                  </div>
                )}
                {selectedSlot && selectedCourt && Number(selectedCourt.extraBlockMinutes) > 0 && (
                  <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-raised p-4 text-sm">
                    <input type="checkbox" checked={withExtraBlock} onChange={(e) => setWithExtraBlock(e.target.checked)} className="h-4 w-4 accent-brand" />
                    <span>
                      Jogar mais {selectedCourt.extraBlockMinutes} min por <strong>{formatMoney(selectedCourt.extraBlockPrice)}</strong>
                    </span>
                  </label>
                )}
              </section>
            </>
          ) : (
            <>
              <section aria-label="Dia da semana">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">Dia da semana</p>
                <div className="grid grid-cols-7 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                    <button
                      key={wd}
                      type="button"
                      onClick={() => setWeekday(wd)}
                      aria-pressed={weekday === wd}
                      aria-label={WEEKDAYS[wd]}
                      className={`h-11 rounded-xl border text-sm font-semibold ${
                        weekday === wd ? "border-brand bg-brand text-white" : "border-line-strong bg-surface-raised text-ink"
                      }`}
                    >
                      {WEEKDAYS_SHORT[wd]}
                    </button>
                  ))}
                </div>
              </section>
              <section aria-label="Horário">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">Horário</p>
                {mensalistaHours && !mensalistaHours.open ? (
                  <Alert tone="warn">A quadra não abre neste dia da semana.</Alert>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {mensalistaTimes.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setMensalistaStart(t)}
                        aria-pressed={mensalistaStart === t}
                        className={`num h-12 rounded-xl border text-[15px] font-semibold ${
                          mensalistaStart === t ? "border-brand bg-brand text-white" : "border-line-strong bg-surface-raised text-ink hover:border-brand"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </section>
              {error && <Alert tone="error">{error}</Alert>}
              {quoteLoading && <Skeleton className="h-28" />}
              {quote && (
                <div className="rounded-xl border border-line bg-surface-raised p-4">
                  <p className="font-semibold text-ink">Primeiros {quote.dates.length} jogos</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {quote.dates.map((d) => (
                      <span key={d} className="num rounded-full bg-mens-soft px-2.5 py-1 text-xs font-semibold text-mens">
                        {formatDate(d, { day: "2-digit", month: "2-digit" })}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3 flex justify-between border-t border-line pt-3 text-sm">
                    <span className="text-ink-muted">{formatMoney(quote.pricePerOccurrence)} por jogo</span>
                    <span className="num font-bold">{formatMoney(quote.totalPrice)} no ciclo</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">O valor mensal é acertado diretamente com a arena.</p>
                </div>
              )}
            </>
          )}

          <p className="text-center text-sm">
            <Link to={`/agendar/${slug}/minhas-reservas`} className="font-semibold text-brand">
              Já reservou? Ver minhas reservas
            </Link>
          </p>
        </div>
      )}

      {courts && courts.length > 0 && (
        <StickyBar>
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1 text-sm">
              {mode === "AVULSO" && selectedSlot ? (
                <>
                  <p className="num truncate text-ink-muted">
                    {formatDate(date, { weekday: "short", day: "2-digit", month: "2-digit" })} · {selectedCourt?.name} · {selectedSlot}
                  </p>
                  <p className="num font-bold text-ink">{formatMoney(totalPrice)}</p>
                </>
              ) : mode === "MENSALISTA" && quote ? (
                <>
                  <p className="truncate text-ink-muted">
                    Toda {WEEKDAYS_SHORT[weekday].toLowerCase()} · {mensalistaStart}
                  </p>
                  <p className="num font-bold text-ink">{formatMoney(quote.pricePerOccurrence)} por jogo</p>
                </>
              ) : (
                <p className="text-ink-muted">Escolha um horário</p>
              )}
            </div>
            <Button
              variant="primary"
              disabled={!canContinue}
              onClick={() => {
                setError(null);
                setStep("dados");
                window.scrollTo({ top: 0 });
              }}
              className="h-12 px-6 text-[15px]"
            >
              Continuar
            </Button>
          </div>
        </StickyBar>
      )}
    </PublicShell>
  );
}
