import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CalendarClock, CalendarDays, CalendarPlus, Check, ChevronLeft, Clock, Hourglass, LayoutGrid, List, MapPin, Repeat, Share2, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { Booking, DaySummary, GridCourt, MensalistaHours, MensalistaQuote, PublicCourt, Subscription } from "../types";
import { addDaysIso, errorMessage, formatDate, formatMoney, todayIso, WEEKDAYS, WEEKDAYS_SHORT } from "../lib/format";
import { usePublicArena } from "../lib/useArena";
import { ArenaBrand, brandTheme } from "../lib/brand";
import { calendarUrl, mapsUrl } from "../lib/publicArena";
import { PublicShell, StickyBar } from "../components/PublicShell";
import { ArenaHero } from "../components/public/ArenaHero";
import { ArenaAbout, ArenaEvents } from "../components/public/ArenaInfo";
import { CourtCards, CourtGrid, CourtPhoto, DayStrip, durationLabel, SlotPicker, StepCard } from "../components/public/BookingPickers";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";
import { Alert } from "../components/ui/Alert";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

const CANCEL_HOURS = 24;
const DAYS_AHEAD = 14;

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

/** The booking page's own frame: the arena's colours, the hero on top and the footer. */
function PublicFrame({ brand, privacyTo, children }: { brand: ArenaBrand | null; privacyTo: string; children: ReactNode }) {
  const theme = brandTheme(brand?.color);
  return (
    <div className="force-light min-h-screen bg-surface text-ink" style={theme?.style}>
      {children}
      <footer className="mx-auto max-w-6xl px-5 pb-36 pt-10 text-center text-xs text-ink-muted sm:px-8 lg:pb-10">
        <Link to={privacyTo} className="underline">
          Privacidade
        </Link>
        {" · "}Agendamento feito pelo Arena180
      </footer>
    </div>
  );
}

function PolicyLines() {
  return (
    <ul className="space-y-1.5 text-[13px] text-ink-muted">
      <li className="flex items-center gap-2">
        <Check className="h-4 w-4 shrink-0 text-ok" aria-hidden /> Cancelamento gratuito até {CANCEL_HOURS} horas antes
      </li>
      <li className="flex items-center gap-2">
        <Check className="h-4 w-4 shrink-0 text-ok" aria-hidden /> Pagamento na arena, antes do jogo
      </li>
    </ul>
  );
}

export function PublicBookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const { arenaName, brand, contactPhone, courts, notFound, bookingPaused, amenities, openingHours, events } = usePublicArena(slug);
  const shell = { arenaName, brand, privacyTo: `/agendar/${slug}/privacidade` };
  const [mode, setMode] = useState<"AVULSO" | "MENSALISTA">("AVULSO");
  const [view, setView] = useState<"lista" | "grade">("lista");
  const [courtId, setCourtId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [summary, setSummary] = useState<DaySummary[] | null>(null);
  const [grid, setGrid] = useState<GridCourt[] | null>(null);
  const [gridFailed, setGridFailed] = useState(false);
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
  const sports = useMemo(() => [...new Set((courts ?? []).map((c) => c.sport).filter(Boolean) as string[])], [courts]);
  const days = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => addDaysIso(todayIso(), i)), []);

  function loadSummary() {
    if (!slug) return;
    api
      .get<DaySummary[]>(`/booking/${slug}/days`, { params: { from: todayIso(), days: DAYS_AHEAD } })
      .then((res) => setSummary(res.data))
      .catch(() => setSummary(null));
  }

  function loadGrid() {
    if (!slug) return;
    setGrid(null);
    setGridFailed(false);
    api
      .get<{ courts: GridCourt[] }>(`/booking/${slug}/grid`, { params: { date } })
      .then((res) => setGrid(res.data.courts))
      .catch(() => setGridFailed(true));
  }

  useEffect(() => {
    if (courts && courts.length > 0) loadSummary();
  }, [slug, courts]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setSelectedSlot(null);
    setWithExtraBlock(false);
    if (mode === "AVULSO" && courts && courts.length > 0) loadGrid();
  }, [slug, date, mode, courts]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const courtDay = grid?.find((c) => c.id === courtId) ?? null;
  const slotEnd = courtDay?.slots.find((s) => s.startTime === selectedSlot)?.endTime;
  const extraOffered = Boolean(selectedCourt && selectedCourt.extraBlockMinutes > 0);
  const totalPrice = selectedCourt ? Number(selectedCourt.hourlyRate) + (withExtraBlock ? Number(selectedCourt.extraBlockPrice ?? 0) : 0) : 0;
  const canContinue = mode === "AVULSO" ? Boolean(selectedSlot) : Boolean(quote);

  function pickCourt(id: string) {
    setCourtId(id);
    setSelectedSlot(null);
    setWithExtraBlock(false);
  }

  function goToDetails() {
    setError(null);
    setStep("dados");
    window.scrollTo({ top: 0 });
  }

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
        loadGrid();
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
    loadGrid();
    loadSummary();
    window.scrollTo({ top: 0 });
  }

  if (notFound) {
    return (
      <PublicShell arenaName="Arena não encontrada">
        <EmptyState title="Não encontramos esta arena" description="Verifique o link com a arena. Ele pode ter sido alterado ou desativado." />
      </PublicShell>
    );
  }

  if (confirmedBooking) {
    return (
      <BookingTicket
        slug={slug!}
        booking={confirmedBooking}
        court={selectedCourt}
        arenaName={arenaName}
        brand={brand}
        onRestart={restart}
      />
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
        <div className="mb-5 flex items-center gap-3 rounded-xl bg-surface-sunken p-3">
          {selectedCourt && <CourtPhoto court={selectedCourt} className="h-14 w-16 shrink-0 rounded-lg" />}
          <div className="min-w-0">
            <p className="font-semibold text-ink">
              {selectedCourt?.name}
              {selectedCourt?.sport ? ` · ${selectedCourt.sport}` : ""}
            </p>
            <p className="num text-sm text-ink-muted">
              {mode === "AVULSO"
                ? `${formatDate(date, { weekday: "long", day: "2-digit", month: "2-digit" })} · ${selectedSlot}–${slotEnd ?? ""} · ${formatMoney(totalPrice)}`
                : `Toda ${WEEKDAYS[weekday].toLowerCase()} · ${mensalistaStart} · ${formatMoney(quote?.pricePerOccurrence)} por jogo`}
            </p>
          </div>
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
  const choosing = courts && courts.length > 0 && !bookingPaused;
  const summaryCard = (
    <BookingSummary
      mode={mode}
      court={selectedCourt}
      date={date}
      slot={selectedSlot}
      slotEnd={slotEnd}
      extraOffered={extraOffered}
      withExtraBlock={withExtraBlock}
      onExtraBlock={setWithExtraBlock}
      totalPrice={totalPrice}
      weekday={weekday}
      mensalistaStart={mensalistaStart}
      quote={quote}
      canContinue={canContinue}
      onContinue={goToDetails}
    />
  );

  return (
    <PublicFrame brand={brand} privacyTo={shell.privacyTo}>
      <ArenaHero
        slug={slug!}
        arenaName={arenaName}
        brand={brand}
        headerColor={brandTheme(brand?.color)?.header ?? null}
        contactPhone={contactPhone}
        sports={sports}
        courtCount={courts?.length ?? 0}
        openingHours={openingHours}
      />

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-8 sm:pt-8">
        {courts === null ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-4">
              <Skeleton className="h-12 w-72" />
              <Skeleton className="h-32" />
              <Skeleton className="h-56" />
            </div>
            <Skeleton className="hidden h-96 lg:block" />
          </div>
        ) : bookingPaused ? (
          <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="Reservas online pausadas" description="No momento, esta arena não está recebendo reservas pelo link. Entre em contato diretamente com a arena." />
        ) : courts.length === 0 ? (
          <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="Nenhuma quadra disponível agora" description="Entre em contato com a arena para reservar." />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
            <div className="min-w-0 space-y-5">
              {mensalistaCourts.length > 0 && (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-sunken p-1 sm:inline-grid sm:w-auto" role="tablist">
                  {(
                    [
                      ["AVULSO", "Reservar um horário", "Avulso", CalendarClock],
                      ["MENSALISTA", "Horário fixo semanal", "Horário fixo", Repeat],
                    ] as const
                  ).map(([value, label, short, Icon]) => (
                    <button
                      key={value}
                      role="tab"
                      aria-selected={mode === value}
                      onClick={() => {
                        setMode(value);
                        setError(null);
                      }}
                      className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ${
                        mode === value ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"
                      }`}
                    >
                      <Icon className="h-4 w-4" /> <span className="sm:hidden">{short}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>
              )}

              {mode === "AVULSO" ? (
                <>
                  <StepCard step={1} title="Escolha o dia">
                    <DayStrip days={days} summary={summary} value={date} onChange={setDate} />
                  </StepCard>

                  {courts.length > 1 && (
                    <div className="flex items-center justify-between gap-3">
                      <p className="hidden text-sm font-semibold text-ink-soft sm:block">
                        {formatDate(date, { weekday: "long", day: "numeric", month: "long" })}
                      </p>
                      <div className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-surface-sunken p-1 sm:flex sm:flex-none" role="tablist" aria-label="Forma de ver os horários">
                        {(
                          [
                            ["lista", "Por quadra", List],
                            ["grade", "Todas as quadras", LayoutGrid],
                          ] as const
                        ).map(([value, label, Icon]) => (
                          <button
                            key={value}
                            role="tab"
                            aria-selected={view === value}
                            onClick={() => setView(value)}
                            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[13px] font-semibold ${view === value ? "bg-surface-raised text-ink shadow-sm" : "text-ink-muted"}`}
                          >
                            <Icon className="h-3.5 w-3.5" /> {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {error && <Alert tone="error">{error}</Alert>}

                  {view === "grade" && courts.length > 1 ? (
                    <StepCard step={2} title="Escolha a quadra e o horário">
                      {gridFailed ? (
                        <Alert tone="error">Não foi possível carregar os horários. Tente de novo.</Alert>
                      ) : (
                        <CourtGrid
                          courts={grid}
                          selected={{ courtId, startTime: selectedSlot }}
                          onSelect={(id, start) => {
                            if (id !== courtId) setWithExtraBlock(false);
                            setCourtId(id);
                            setSelectedSlot(start);
                          }}
                        />
                      )}
                    </StepCard>
                  ) : (
                    <>
                      {courts.length > 1 && (
                        <StepCard step={2} title="Escolha a quadra">
                          <CourtCards courts={courts} value={courtId} onChange={pickCourt} />
                        </StepCard>
                      )}
                      <StepCard
                        step={courts.length > 1 ? 3 : 2}
                        title="Escolha o horário"
                        aside={
                          selectedCourt && (
                            <span className="num text-[13px] text-ink-muted">
                              {courts.length === 1 && `${selectedCourt.name} · `}
                              {durationLabel(selectedCourt.slotMinutes)} · {formatMoney(selectedCourt.hourlyRate)}
                            </span>
                          )
                        }
                      >
                        {gridFailed ? (
                          <Alert tone="error">Não foi possível carregar os horários. Tente de novo.</Alert>
                        ) : !grid ? (
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                            {Array.from({ length: 10 }, (_, i) => (
                              <Skeleton key={i} className="h-14" />
                            ))}
                          </div>
                        ) : !courtDay || !courtDay.open ? (
                          <Alert tone="warn">Quadra fechada neste dia.</Alert>
                        ) : courtDay.slots.every((s) => !s.available) ? (
                          <Alert tone="warn">Todos os horários deste dia já foram reservados. Escolha outro dia ou outra quadra.</Alert>
                        ) : (
                          <SlotPicker slots={courtDay.slots} price={selectedCourt?.hourlyRate ?? "0"} value={selectedSlot} onChange={setSelectedSlot} />
                        )}
                      </StepCard>
                    </>
                  )}

                  {selectedSlot && extraOffered && selectedCourt && (
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-raised p-4 text-sm lg:hidden">
                      <input type="checkbox" checked={withExtraBlock} onChange={(e) => setWithExtraBlock(e.target.checked)} className="h-4 w-4 accent-brand" />
                      <span>
                        Jogar mais {selectedCourt.extraBlockMinutes} min por <strong>{formatMoney(selectedCourt.extraBlockPrice)}</strong>
                      </span>
                    </label>
                  )}
                </>
              ) : (
                <>
                  <StepCard step={1} title="Escolha a quadra">
                    <CourtCards
                      courts={mensalistaCourts}
                      value={courtId}
                      onChange={setCourtId}
                      priceOf={(c: PublicCourt) => `${formatMoney(c.mensalistaHourlyRate)} por jogo`}
                    />
                  </StepCard>
                  <StepCard step={2} title="Dia da semana">
                    <div className="grid grid-cols-7 gap-1.5">
                      {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                        <button
                          key={wd}
                          type="button"
                          onClick={() => setWeekday(wd)}
                          aria-pressed={weekday === wd}
                          aria-label={WEEKDAYS[wd]}
                          className={`h-11 rounded-xl border text-sm font-semibold ${
                            weekday === wd ? "border-brand bg-brand text-brand-on" : "border-line-strong bg-surface-raised text-ink"
                          }`}
                        >
                          {WEEKDAYS_SHORT[wd]}
                        </button>
                      ))}
                    </div>
                  </StepCard>
                  <StepCard step={3} title="Horário">
                    {mensalistaHours && !mensalistaHours.open ? (
                      <Alert tone="warn">A quadra não abre neste dia da semana.</Alert>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {mensalistaTimes.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setMensalistaStart(t)}
                            aria-pressed={mensalistaStart === t}
                            className={`num h-12 rounded-xl border text-[15px] font-semibold ${
                              mensalistaStart === t ? "border-brand bg-brand text-brand-on" : "border-line-strong bg-surface-raised text-ink hover:border-brand"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                    {error && (
                      <div className="mt-4">
                        <Alert tone="error">{error}</Alert>
                      </div>
                    )}
                    {quoteLoading && <Skeleton className="mt-4 h-28" />}
                    {quote && (
                      <div className="mt-4 rounded-xl border border-line bg-surface-sunken p-4">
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
                  </StepCard>
                </>
              )}
            </div>

            <aside className="sticky top-6 hidden lg:block">{summaryCard}</aside>
          </div>
        )}

        <div className="mt-12 space-y-12">
          <ArenaAbout brand={brand} amenities={amenities} openingHours={openingHours} />
          <ArenaEvents events={events} contactPhone={contactPhone} arenaName={arenaName} />
        </div>
      </main>

      {choosing && (
        <StickyBar className="lg:hidden">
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
            <Button variant="primary" disabled={!canContinue} onClick={goToDetails} className="h-12 px-6 text-[15px]">
              Continuar
            </Button>
          </div>
        </StickyBar>
      )}
    </PublicFrame>
  );
}

/** Desktop side card with what the player picked so far, the total and the button to go on. */
function BookingSummary(p: {
  mode: "AVULSO" | "MENSALISTA";
  court?: PublicCourt;
  date: string;
  slot: string | null;
  slotEnd?: string;
  extraOffered: boolean;
  withExtraBlock: boolean;
  onExtraBlock: (v: boolean) => void;
  totalPrice: number;
  weekday: number;
  mensalistaStart: string;
  quote: MensalistaQuote | null;
  canContinue: boolean;
  onContinue: () => void;
}) {
  const court = p.court;
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface-raised shadow-[0_12px_32px_rgba(15,23,42,0.08)]">
      {court && <CourtPhoto court={court} className="h-32 w-full" />}
      <div className="p-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Sua reserva</p>
        <p className="mt-1 text-lg font-extrabold text-ink">
          {court?.name ?? "Escolha uma quadra"}
          {court?.sport ? ` · ${court.sport}` : ""}
        </p>
        <div className="mt-3 space-y-2 text-sm text-ink-soft">
          {p.mode === "AVULSO" ? (
            <>
              <p className="flex items-center gap-2.5">
                <CalendarDays className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                <span className="first-letter:uppercase">{formatDate(p.date, { weekday: "long", day: "numeric", month: "long" })}</span>
              </p>
              <p className="num flex items-center gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                {p.slot ? `${p.slot} às ${p.slotEnd ?? ""}` : <span className="text-ink-muted">Escolha um horário</span>}
              </p>
            </>
          ) : (
            <p className="num flex items-center gap-2.5">
              <Repeat className="h-4 w-4 shrink-0 text-brand" aria-hidden />
              {p.mensalistaStart ? `Toda ${WEEKDAYS[p.weekday].toLowerCase()} · ${p.mensalistaStart}` : <span className="text-ink-muted">Escolha o dia e o horário</span>}
            </p>
          )}
        </div>

        {p.mode === "AVULSO" && p.slot && p.extraOffered && court && (
          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-line-strong p-3 text-sm">
            <span>
              <strong className="text-ink">+ {court.extraBlockMinutes} minutos</strong>
              <span className="num block text-[13px] text-ink-muted">{formatMoney(court.extraBlockPrice)}</span>
            </span>
            <input type="checkbox" checked={p.withExtraBlock} onChange={(e) => p.onExtraBlock(e.target.checked)} className="h-5 w-5 accent-brand" />
          </label>
        )}

        <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
          <span className="text-sm text-ink-muted">{p.mode === "AVULSO" ? "Total" : "Por jogo"}</span>
          <span className="num text-2xl font-extrabold text-ink">
            {p.mode === "AVULSO" ? (p.slot ? formatMoney(p.totalPrice) : "–") : p.quote ? formatMoney(p.quote.pricePerOccurrence) : "–"}
          </span>
        </div>
        <Button variant="primary" disabled={!p.canContinue} onClick={p.onContinue} className="mt-4 h-12 w-full text-[15px]">
          Continuar
        </Button>
        <div className="mt-4">
          <PolicyLines />
        </div>
      </div>
    </div>
  );
}

/** Confirmation as a ticket, with shortcuts to the calendar, WhatsApp and the map. */
function BookingTicket({
  slug,
  booking,
  court,
  arenaName,
  brand,
  onRestart,
}: {
  slug: string;
  booking: Booking;
  court?: PublicCourt;
  arenaName: string | null;
  brand: ArenaBrand | null;
  onRestart: () => void;
}) {
  const theme = brandTheme(brand?.color);
  const cancelUrl = `/agendar/${slug}/cancelar/${booking.id}?token=${booking.cancelToken}`;
  const deposit = booking.depositRequired;
  const contact = deposit?.contactPhone?.replace(/\D/g, "") ?? "";
  const day = booking.date.slice(0, 10);
  const courtLabel = `${court?.name ?? "Quadra"}${court?.sport ? ` · ${court.sport}` : ""}`;
  const shareText = `Reservei a ${courtLabel} na ${arenaName ?? "arena"}: ${formatDate(day, { weekday: "long", day: "2-digit", month: "2-digit" })}, das ${booking.startTime} às ${booking.endTime}.${
    brand?.address ? ` Endereço: ${brand.address}.` : ""
  }`;
  const shortcut = "flex flex-col items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2 py-3 text-xs font-semibold text-white hover:bg-white/20";

  return (
    <div className="force-light min-h-screen bg-navy text-white" style={{ ...theme?.style, background: theme?.header.background }}>
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-5 pb-8 pt-12">
        <div className="text-center" style={{ color: theme?.header.color }}>
          <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${deposit ? "bg-warn-soft text-warn" : "bg-white text-ok"}`}>
            {deposit ? <Hourglass className="h-8 w-8" /> : <Check className="h-8 w-8" strokeWidth={3} />}
          </span>
          <h1 className="mt-4 text-[26px] font-extrabold tracking-tight">{deposit ? "Horário reservado, falta o sinal" : "Reserva confirmada"}</h1>
          <p className="mt-1 text-sm opacity-85">{deposit ? "O horário permanece reservado até o pagamento do sinal." : "Apresente esta tela na arena, se necessário."}</p>
        </div>

        <div className="mt-7 overflow-hidden rounded-3xl bg-surface-raised text-ink shadow-2xl">
          {court && (
            <div className="relative">
              <CourtPhoto court={court} className="h-28 w-full" />
              {arenaName && <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 text-xs font-bold text-ink shadow">{arenaName}</span>}
            </div>
          )}
          <div className="p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">{courtLabel}</p>
            <div className="mt-3 flex justify-between gap-4">
              <div>
                <p className="text-xs text-ink-muted">Data</p>
                <p className="mt-0.5 text-lg font-extrabold first-letter:uppercase">{formatDate(day, { weekday: "short", day: "2-digit", month: "short" })}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-ink-muted">Horário</p>
                <p className="num mt-0.5 text-lg font-extrabold">
                  {booking.startTime} – {booking.endTime}
                </p>
              </div>
            </div>
          </div>
          <div aria-hidden className="relative mx-5 border-t-2 border-dashed border-line">
            <span className="absolute -left-8 -top-3 h-6 w-6 rounded-full" style={{ background: theme?.header.background ?? "#0B1A30" }} />
            <span className="absolute -right-8 -top-3 h-6 w-6 rounded-full" style={{ background: theme?.header.background ?? "#0B1A30" }} />
          </div>
          <div className="space-y-3 p-5 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-muted">Nome</span>
              <strong>{booking.customerName}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Valor</span>
              <strong className="num">{formatMoney(booking.totalPrice)}</strong>
            </div>
            {deposit ? (
              <div className="rounded-xl border border-warn/40 bg-warn-soft p-3 text-[13px] text-ink">
                Pague o sinal de <strong className="num">{formatMoney(deposit.amount)}</strong> na arena até{" "}
                <strong className="num">
                  {new Date(deposit.holdExpiresAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                </strong>
                . Se não for pago até lá, o horário é liberado para outra pessoa. A arena pede sinal para quem faltou a outros jogos sem avisar.
                {contact.length >= 10 && (
                  <a href={`https://wa.me/55${contact}`} target="_blank" rel="noreferrer" className="mt-2 block font-semibold text-brand underline">
                    Falar com a arena pelo WhatsApp
                  </a>
                )}
              </div>
            ) : (
              <p className="flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
                <Wallet className="h-4 w-4" /> Pagamento na arena, antes do jogo
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2" style={{ color: theme?.header.color }}>
          <a
            className={shortcut}
            href={calendarUrl({ title: `${courtLabel} · ${arenaName ?? "Arena"}`, date: day, startTime: booking.startTime, endTime: booking.endTime, location: brand?.address })}
            target="_blank"
            rel="noreferrer"
          >
            <CalendarPlus className="h-5 w-5" aria-hidden /> Agenda
          </a>
          <a className={shortcut} href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">
            <Share2 className="h-5 w-5" aria-hidden /> Avisar a turma
          </a>
          {brand?.address ? (
            <a className={shortcut} href={mapsUrl(brand.address)} target="_blank" rel="noreferrer">
              <MapPin className="h-5 w-5" aria-hidden /> Como chegar
            </a>
          ) : (
            <Link className={shortcut} to={`/agendar/${slug}/minhas-reservas`}>
              <CalendarDays className="h-5 w-5" aria-hidden /> Reservas
            </Link>
          )}
        </div>

        <div className="mt-auto space-y-3 pt-8">
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={onRestart} className="h-12 rounded-xl bg-white text-[15px] font-bold text-brand">
              Fazer outra reserva
            </button>
            <Link to={`/agendar/${slug}/minhas-reservas`} className="flex h-12 items-center justify-center rounded-xl border border-white/40 text-[15px] font-bold text-white">
              Minhas reservas
            </Link>
          </div>
          <p className="text-center text-[13px] opacity-85" style={{ color: theme?.header.color }}>
            Cancelamento gratuito até {CANCEL_HOURS} horas antes ·{" "}
            <Link to={cancelUrl} className="font-semibold underline">
              cancelar esta reserva
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
