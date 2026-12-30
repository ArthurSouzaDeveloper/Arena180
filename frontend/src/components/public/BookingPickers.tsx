import { ReactNode, useMemo } from "react";
import { ImageIcon } from "lucide-react";
import { fileUrl } from "../../lib/api";
import { formatDate, formatMoney, todayIso, WEEKDAYS_SHORT } from "../../lib/format";
import { PERIODS, periodOf } from "../../lib/publicArena";
import { AvailabilitySlot, DayLevel, DaySummary, PublicCourt } from "../../types";
import { Skeleton } from "../ui/Skeleton";

/** A white card with a numbered step title, used for each choice on the booking page. */
export function StepCard({ step, title, aside, children }: { step?: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-[17px] font-bold text-ink">
          {step !== undefined && (
            <span aria-hidden className="num flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-on">
              {step}
            </span>
          )}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const LEVEL: Record<DayLevel, { label: string; className: string }> = {
  LIVRE: { label: "Livre", className: "text-ok" },
  POUCAS: { label: "Poucas vagas", className: "text-warn" },
  LOTADO: { label: "Lotado", className: "text-ink-muted" },
  FECHADO: { label: "Fechado", className: "text-ink-muted" },
};

/** The next days, each with how full it is across the arena. */
export function DayStrip({ days, summary, value, onChange }: { days: string[]; summary: DaySummary[] | null; value: string; onChange: (d: string) => void }) {
  const byDate = useMemo(() => new Map((summary ?? []).map((s) => [s.date, s])), [summary]);
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">
      {days.map((d) => {
        const dt = new Date(`${d}T12:00:00`);
        const active = d === value;
        const info = byDate.get(d);
        const muted = info && (info.level === "LOTADO" || info.level === "FECHADO");
        return (
          <button
            key={d}
            type="button"
            onClick={() => onChange(d)}
            aria-pressed={active}
            aria-label={`${formatDate(d, { weekday: "long", day: "numeric", month: "long" })}${info ? `, ${LEVEL[info.level].label.toLowerCase()}` : ""}`}
            className={`flex w-[76px] shrink-0 flex-col items-center gap-0.5 rounded-xl border py-2.5 transition-colors ${
              active ? "border-brand bg-brand text-brand-on" : muted ? "border-line bg-surface-sunken text-ink-muted" : "border-line-strong bg-surface-raised text-ink hover:border-brand"
            }`}
          >
            <span className={`text-[11px] font-semibold ${active ? "opacity-85" : "text-ink-muted"}`}>{d === todayIso() ? "Hoje" : WEEKDAYS_SHORT[dt.getDay()]}</span>
            <span className="num text-xl font-extrabold leading-tight">{dt.getDate()}</span>
            {info ? (
              <span className={`text-[10.5px] font-semibold ${active ? "opacity-90" : LEVEL[info.level].className}`}>{LEVEL[info.level].label}</span>
            ) : (
              <span className="h-[15px]" />
            )}
          </button>
        );
      })}
    </div>
  );
}

function CourtPhoto({
  court,
  className = "",
  fallbackUrl,
}: {
  court: { photoUrl: string | null; name: string };
  className?: string;
  /** Image used when the court has no photo of its own (e.g. the arena cover). */
  fallbackUrl?: string | null;
}) {
  const photo = fileUrl(court.photoUrl ?? fallbackUrl);
  return photo ? (
    <img src={photo} alt="" className={`object-cover ${className}`} />
  ) : (
    <div className={`flex items-center justify-center bg-brand-soft text-brand ${className}`}>
      <ImageIcon className="h-6 w-6 opacity-60" aria-hidden />
    </div>
  );
}

export { CourtPhoto };

/** Courts as cards with photo, sport, description and price. */
export function CourtCards({ courts, value, onChange, priceOf }: { courts: PublicCourt[]; value: string; onChange: (id: string) => void; priceOf?: (c: PublicCourt) => string }) {
  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-3">
      {courts.map((court) => {
        const active = court.id === value;
        return (
          <button
            key={court.id}
            type="button"
            onClick={() => onChange(court.id)}
            aria-pressed={active}
            className={`w-[220px] shrink-0 snap-start overflow-hidden rounded-2xl border-2 bg-surface-raised text-left transition-shadow sm:w-auto ${
              active ? "border-brand shadow-[0_0_0_4px_rgb(var(--c-brand)/0.15)]" : "border-line hover:border-line-strong"
            }`}
          >
            <div className="relative">
              <CourtPhoto court={court} className="h-28 w-full" />
              {court.sport && <span className="absolute left-2.5 top-2.5 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-ink shadow-sm">{court.sport}</span>}
            </div>
            <div className="p-3.5">
              <p className="font-bold text-ink">{court.name}</p>
              {court.description && <p className="mt-0.5 truncate text-[13px] text-ink-muted">{court.description}</p>}
              <p className="num mt-2 text-sm text-ink">{priceOf ? priceOf(court) : <><strong>{formatMoney(court.hourlyRate)}</strong> <span className="text-ink-muted">por {durationLabel(court.slotMinutes)}</span></>}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** One court's slots on a day, grouped into morning, afternoon and evening, each with its price. */
export function SlotPicker({ slots, price, value, onChange }: { slots: AvailabilitySlot[]; price: string; value: string | null; onChange: (start: string | null) => void }) {
  const groups = PERIODS.map((p) => ({ ...p, slots: slots.filter((s) => periodOf(s.startTime) === p.id) })).filter((g) => g.slots.length > 0);
  return (
    <div className="space-y-5">
      {groups.map((g) => {
        const free = g.slots.filter((s) => s.available).length;
        const lastOnes = free > 0 && free <= 2 && g.slots.length >= 4;
        return (
          <div key={g.id}>
            <p className="mb-2 text-sm font-bold text-ink">
              {g.label}
              {lastOnes && <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">Últimas vagas</span>}
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
              {g.slots.map((slot) => {
                const active = value === slot.startTime;
                return (
                  <button
                    key={slot.startTime}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => onChange(active ? null : slot.startTime)}
                    aria-pressed={active}
                    aria-label={`${slot.startTime}${slot.available ? "" : ", reservado"}`}
                    className={`flex flex-col items-center justify-center rounded-xl border py-2 transition-colors ${
                      active
                        ? "border-brand bg-brand text-brand-on"
                        : slot.available
                          ? "border-line-strong bg-surface-raised text-ink hover:border-brand"
                          : "cursor-not-allowed border-transparent bg-line-soft text-ink-faint"
                    }`}
                  >
                    <span className={`num text-[15px] font-bold ${slot.available ? "" : "line-through"}`}>{slot.startTime}</span>
                    <span className={`num text-[11px] ${active ? "opacity-85" : slot.available ? "text-ink-muted" : ""}`}>{slot.available ? formatMoney(price) : "Reservado"}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
