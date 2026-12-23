import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { Availability, Booking, MensalistaHours, MensalistaQuote, PublicCourt, Subscription } from "../types";
import "../styles/publicBooking.css";

const WEEKDAY_LABELS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const currencyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function todayIso() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatDuration(minutes?: number) {
  if (!minutes) return "";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}min`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h${String(mins).padStart(2, "0")}`;
}

export function PublicBookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [arenaName, setArenaName] = useState<string | null>(null);
  const [courts, setCourts] = useState<PublicCourt[]>([]);
  const [courtId, setCourtId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [withExtraBlock, setWithExtraBlock] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [mode, setMode] = useState<"AVULSO" | "MENSALISTA">("AVULSO");
  const [mensalistaWeekday, setMensalistaWeekday] = useState(new Date().getDay());
  const [mensalistaStartTime, setMensalistaStartTime] = useState("");
  const [mensalistaHours, setMensalistaHours] = useState<MensalistaHours | null>(null);
  const [mensalistaQuote, setMensalistaQuote] = useState<MensalistaQuote | null>(null);
  const [mensalistaQuoteLoading, setMensalistaQuoteLoading] = useState(false);
  const [mensalistaCustomerName, setMensalistaCustomerName] = useState("");
  const [mensalistaCustomerPhone, setMensalistaCustomerPhone] = useState("");
  const [mensalistaError, setMensalistaError] = useState<string | null>(null);
  const [mensalistaSubmitting, setMensalistaSubmitting] = useState(false);
  const [confirmedSubscription, setConfirmedSubscription] = useState<Subscription | null>(null);

  useEffect(() => {
    if (!slug) return;
    api.get(`/booking/${slug}/courts`).then((res) => {
      setArenaName(res.data.arenaName);
      setCourts(res.data.courts);
      if (res.data.courts.length > 0) setCourtId(res.data.courts[0].id);
    });
  }, [slug]);

  useEffect(() => {
    if (!slug || !courtId || !date) return;
    setLoadingAvailability(true);
    setSelectedSlot(null);
    api
      .get(`/booking/${slug}/courts/${courtId}/availability`, { params: { date } })
      .then((res) => setAvailability(res.data))
      .finally(() => setLoadingAvailability(false));
  }, [slug, courtId, date]);

  useEffect(() => {
    if (!slug || !courtId || mode !== "MENSALISTA") return;
    setMensalistaQuote(null);
    setMensalistaStartTime("");
    api
      .get(`/booking/${slug}/courts/${courtId}/mensalista/hours`, { params: { weekday: mensalistaWeekday } })
      .then((res) => setMensalistaHours(res.data))
      .catch(() => setMensalistaHours({ open: false }));
  }, [slug, courtId, mode, mensalistaWeekday]);

  const selectedCourt = useMemo(() => courts.find((c) => c.id === courtId), [courts, courtId]);

  const mensalistaTimeOptions = useMemo(() => {
    if (!mensalistaHours?.open || !mensalistaHours.openTime || !mensalistaHours.closeTime || !mensalistaHours.slotMinutes) {
      return [] as string[];
    }
    const options: string[] = [];
    let cursor = mensalistaHours.openTime;
    while (cursor < mensalistaHours.closeTime) {
      const [h, m] = cursor.split(":").map(Number);
      const end = new Date(0, 0, 0, h, m + mensalistaHours.slotMinutes);
      const endStr = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
      if (endStr > mensalistaHours.closeTime) break;
      options.push(cursor);
      cursor = endStr;
    }
    return options;
  }, [mensalistaHours]);

  async function handleMensalistaQuote() {
    if (!slug || !courtId || !mensalistaStartTime) return;
    setMensalistaQuoteLoading(true);
    setMensalistaError(null);
    setMensalistaQuote(null);
    try {
      const res = await api.get(`/booking/${slug}/courts/${courtId}/mensalista/quote`, {
        params: { weekday: mensalistaWeekday, startTime: mensalistaStartTime },
      });
      setMensalistaQuote(res.data);
    } catch (err: any) {
      setMensalistaError(err.response?.data?.message ?? "Não foi possível consultar a disponibilidade.");
    } finally {
      setMensalistaQuoteLoading(false);
    }
  }

  async function handleMensalistaSubmit() {
    if (!slug || !courtId || !mensalistaStartTime) return;
    setMensalistaSubmitting(true);
    setMensalistaError(null);
    setConfirmedSubscription(null);
    try {
      const res = await api.post(`/booking/${slug}/courts/${courtId}/mensalista`, {
        weekday: mensalistaWeekday,
        startTime: mensalistaStartTime,
        customerName: mensalistaCustomerName,
        customerPhone: mensalistaCustomerPhone,
      });
      setConfirmedSubscription(res.data);
      setMensalistaQuote(null);
      setMensalistaCustomerName("");
      setMensalistaCustomerPhone("");
    } catch (err: any) {
      setMensalistaError(err.response?.data?.message ?? "Não foi possível concluir a assinatura.");
    } finally {
      setMensalistaSubmitting(false);
    }
  }

  const totalPrice = useMemo(() => {
    if (!availability?.hourlyRate) return 0;
    const base = Number(availability.hourlyRate);
    const extra = withExtraBlock ? Number(availability.extraBlockPrice ?? 0) : 0;
    return base + extra;
  }, [availability, withExtraBlock]);

  const selectedSlotEnd = useMemo(
    () => availability?.slots.find((s) => s.startTime === selectedSlot)?.endTime,
    [availability, selectedSlot],
  );

  async function handleSubmit() {
    if (!slug || !courtId || !selectedSlot) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    setConfirmedBooking(null);
    try {
      const bookingRes = await api.post(`/booking/${slug}/courts/${courtId}`, {
        date,
        startTime: selectedSlot,
        withExtraBlock,
        customerName,
        customerPhone,
      });
      const booking: Booking = bookingRes.data;
      setSuccess("Reserva confirmada com sucesso!");
      setConfirmedBooking(booking);
      setSelectedSlot(null);
      setCustomerName("");
      setCustomerPhone("");
      const res = await api.get(`/booking/${slug}/courts/${courtId}/availability`, { params: { date } });
      setAvailability(res.data);
    } catch (err: any) {
      setError(err.response?.data?.message ?? "Não foi possível concluir a reserva.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="pb-page">
      <div className="pb-wrap">
        <header className="pb-header">
          <p className="pb-eyebrow">Agendamento</p>
          <h1 className="pb-title">{arenaName ?? " "}</h1>
          <div className="pb-rule" />
          <p className="pb-subtitle">Reserve seu horário em menos de um minuto.</p>
          {slug && (
            <p className="pb-foot-note" style={{ marginTop: "0.85rem" }}>
              <Link to={`/agendar/${slug}/minhas-reservas`} style={{ color: "var(--pb-accent)", fontWeight: 600 }}>
                Já reservou? Veja suas reservas
              </Link>
            </p>
          )}
        </header>

        {courts.length === 0 && <p className="pb-empty">Nenhuma quadra disponível para agendamento.</p>}

        {courts.length > 0 && (
          <>
            {selectedCourt?.mensalistaHourlyRate && (
              <div className="pb-checkbox-row" style={{ justifyContent: "center", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={() => setMode("AVULSO")}
                  className="pb-cta"
                  style={{
                    width: "auto",
                    padding: "0.5rem 1.1rem",
                    background: mode === "AVULSO" ? "var(--pb-accent)" : "var(--pb-surface)",
                    color: mode === "AVULSO" ? "var(--pb-surface)" : "var(--pb-ink)",
                    border: "1px solid var(--pb-line)",
                  }}
                >
                  Avulso
                </button>
                <button
                  type="button"
                  onClick={() => setMode("MENSALISTA")}
                  className="pb-cta"
                  style={{
                    width: "auto",
                    padding: "0.5rem 1.1rem",
                    background: mode === "MENSALISTA" ? "var(--pb-accent)" : "var(--pb-surface)",
                    color: mode === "MENSALISTA" ? "var(--pb-surface)" : "var(--pb-ink)",
                    border: "1px solid var(--pb-line)",
                  }}
                >
                  Mensalista
                </button>
              </div>
            )}

            <div className="pb-field-group" style={mode === "MENSALISTA" ? { gridTemplateColumns: "1fr" } : undefined}>
              <div className="pb-field">
                <label htmlFor="courtSelect">Quadra</label>
                <select id="courtSelect" value={courtId} onChange={(e) => setCourtId(e.target.value)}>
                  {courts.map((court) => (
                    <option key={court.id} value={court.id}>
                      {court.name}
                    </option>
                  ))}
                </select>
              </div>
              {mode === "AVULSO" && (
                <div className="pb-field">
                  <label htmlFor="dateInput">Data</label>
                  <input
                    id="dateInput"
                    type="date"
                    min={todayIso()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              )}
            </div>

            {mode === "MENSALISTA" && (
              <div className="pb-section">
                {confirmedSubscription && confirmedSubscription.status === "ATIVA" && (
                  <div className="pb-confirm-card">
                    <p className="pb-confirm-title">Assinatura mensalista confirmada!</p>
                    <p>
                      {WEEKDAY_LABELS[confirmedSubscription.weekday]} · {confirmedSubscription.startTime}–
                      {confirmedSubscription.endTime}, todo mês, até você ou a arena cancelar.
                    </p>
                    <p>
                      Guarde este link para cancelar sua assinatura se precisar:{" "}
                      <Link
                        to={`/agendar/${slug}/mensalista/${confirmedSubscription.id}/cancelar?token=${confirmedSubscription.cancelToken}`}
                      >
                        Cancelar esta assinatura
                      </Link>
                    </p>
                  </div>
                )}

                {!confirmedSubscription && (
                  <>
                    <div className="pb-field-group">
                      <div className="pb-field">
                        <label htmlFor="mensalistaWeekday">Dia da semana</label>
                        <select
                          id="mensalistaWeekday"
                          value={mensalistaWeekday}
                          onChange={(e) => setMensalistaWeekday(Number(e.target.value))}
                        >
                          {WEEKDAY_LABELS.map((label, idx) => (
                            <option key={idx} value={idx}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="pb-field">
                        <label htmlFor="mensalistaStartTime">Horário</label>
                        <select
                          id="mensalistaStartTime"
                          value={mensalistaStartTime}
                          onChange={(e) => setMensalistaStartTime(e.target.value)}
                          disabled={!mensalistaHours?.open}
                        >
                          <option value="">Selecione</option>
                          {mensalistaTimeOptions.map((time) => (
                            <option key={time} value={time}>
                              {time}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {mensalistaHours && !mensalistaHours.open && (
                      <p className="pb-alert pb-alert-warn">Quadra fechada nesse dia da semana.</p>
                    )}

                    {mensalistaHours?.open && mensalistaHours.pricePerOccurrence && (
                      <p className="pb-duration-note">
                        Valor por sessão mensal:{" "}
                        <strong>{currencyFormatter.format(mensalistaHours.pricePerOccurrence)}</strong>
                      </p>
                    )}

                    {mensalistaError && <p className="pb-error">{mensalistaError}</p>}

                    {!mensalistaQuote && (
                      <button
                        onClick={handleMensalistaQuote}
                        disabled={mensalistaQuoteLoading || !mensalistaStartTime}
                        className="pb-cta"
                        style={{ marginBottom: "1.25rem" }}
                      >
                        {mensalistaQuoteLoading ? "Consultando..." : "Consultar disponibilidade"}
                      </button>
                    )}

                    {mensalistaQuote && (
                      <div className="pb-order-card">
                        <p className="pb-note-muted" style={{ marginBottom: "0.5rem" }}>
                          {mensalistaQuote.dates.length} datas neste ciclo de 30 dias:{" "}
                          {mensalistaQuote.dates.map((d) => d.split("-").reverse().join("/")).join(", ")}
                        </p>

                        <div className="pb-summary">
                          <span className="pb-summary-label">Total do ciclo</span>
                          <span className="pb-summary-value">{currencyFormatter.format(mensalistaQuote.totalPrice)}</span>
                        </div>

                        <p className="pb-note-muted" style={{ marginBottom: "1rem" }}>
                          O pagamento de cada mês é acertado presencialmente com a arena.
                        </p>

                        <div className="pb-customer-fields">
                          <div>
                            <label htmlFor="mensalistaCustomerName">Seu nome</label>
                            <input
                              id="mensalistaCustomerName"
                              required
                              value={mensalistaCustomerName}
                              onChange={(e) => setMensalistaCustomerName(e.target.value)}
                            />
                          </div>
                          <div>
                            <label htmlFor="mensalistaCustomerPhone">Telefone</label>
                            <input
                              id="mensalistaCustomerPhone"
                              required
                              value={mensalistaCustomerPhone}
                              onChange={(e) => setMensalistaCustomerPhone(e.target.value)}
                            />
                          </div>
                        </div>

                        <button
                          onClick={handleMensalistaSubmit}
                          disabled={mensalistaSubmitting || !mensalistaCustomerName || !mensalistaCustomerPhone}
                          className="pb-cta"
                        >
                          {mensalistaSubmitting ? "Enviando..." : "Confirmar assinatura"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {mode === "AVULSO" && confirmedBooking && confirmedBooking.status === "CONFIRMADA" && (
              <div className="pb-confirm-card">
                <p className="pb-confirm-title">{success ?? "Reserva confirmada com sucesso!"}</p>
                <p>
                  {new Date(`${confirmedBooking.date.slice(0, 10)}T00:00:00`).toLocaleDateString("pt-BR")} ·{" "}
                  {confirmedBooking.startTime}–{confirmedBooking.endTime}
                </p>
                <p>
                  Guarde este link para cancelar sua reserva se precisar:{" "}
                  <Link to={`/agendar/${slug}/cancelar/${confirmedBooking.id}?token=${confirmedBooking.cancelToken}`}>
                    Cancelar esta reserva
                  </Link>
                </p>
              </div>
            )}

            {mode === "AVULSO" && loadingAvailability && <p className="pb-alert-loading">Carregando horários...</p>}

            {mode === "AVULSO" && !loadingAvailability && availability && !availability.open && (
              <p className="pb-alert pb-alert-warn">
                Quadra fechada nessa data{availability.reason ? ` (${availability.reason})` : ""}.
              </p>
            )}

            {mode === "AVULSO" && !loadingAvailability && availability?.open && (
              <div className="pb-section">
                <div className="pb-section-head">
                  <h2>Horários disponíveis</h2>
                  {availability.hourlyRate && (
                    <span className="pb-price">{currencyFormatter.format(Number(availability.hourlyRate))} / sessão</span>
                  )}
                </div>
                {availability.slotMinutes && (
                  <p className="pb-duration-note">
                    Cada sessão dura <strong>{formatDuration(availability.slotMinutes)}</strong>.
                  </p>
                )}
                <div className="pb-slots">
                  {availability.slots.map((slot) => (
                    <button
                      key={slot.startTime}
                      disabled={!slot.available}
                      onClick={() => setSelectedSlot((prev) => (prev === slot.startTime ? null : slot.startTime))}
                      className={`pb-slot ${selectedSlot === slot.startTime ? "pb-slot-selected" : ""}`}
                    >
                      {slot.startTime}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === "AVULSO" && selectedSlot && selectedCourt && (
              <div className="pb-order-card">
                {Number(selectedCourt.extraBlockMinutes) > 0 && (
                  <label className="pb-checkbox-row">
                    <input
                      type="checkbox"
                      checked={withExtraBlock}
                      onChange={(e) => setWithExtraBlock(e.target.checked)}
                    />
                    <span>
                      Adicionar bloco extra de {selectedCourt.extraBlockMinutes} min por{" "}
                      {currencyFormatter.format(Number(selectedCourt.extraBlockPrice ?? 0))}
                    </span>
                  </label>
                )}

                <div className="pb-summary">
                  <span className="pb-summary-label">
                    {selectedSlot}
                    {selectedSlotEnd ? `–${selectedSlotEnd}` : ""}
                  </span>
                  <span className="pb-summary-value">{currencyFormatter.format(totalPrice)}</span>
                </div>

                <div className="pb-customer-fields">
                  <div>
                    <label htmlFor="customerName">Seu nome</label>
                    <input
                      id="customerName"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="customerPhone">Telefone</label>
                    <input
                      id="customerPhone"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </div>
                </div>

                {error && <p className="pb-error">{error}</p>}

                <button
                  onClick={handleSubmit}
                  disabled={submitting || !customerName || !customerPhone}
                  className="pb-cta"
                >
                  {`Confirmar reserva — ${currencyFormatter.format(totalPrice)}`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
