import { MapPin, MessageCircle, Trophy, Users } from "lucide-react";
import { AMENITIES } from "../../lib/amenities";
import { ArenaBrand } from "../../lib/brand";
import { formatDate, formatMoney, WEEKDAYS } from "../../lib/format";
import { mapsUrl } from "../../lib/publicArena";
import { OpeningHours, PublicEvents } from "../../types";

/** Weekdays with the same hours are shown together: "Segunda a sexta 07:00 – 23:00". */
function groupHours(hours: OpeningHours[]) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const label = (h?: OpeningHours) => (!h || h.closed ? "Fechado" : `${h.openTime} – ${h.closeTime}`);
  const rows: { days: number[]; value: string }[] = [];
  for (const wd of order) {
    const value = label(hours.find((h) => h.weekday === wd));
    const last = rows[rows.length - 1];
    if (last && last.value === value) last.days.push(wd);
    else rows.push({ days: [wd], value });
  }
  return rows.map(({ days, value }) => ({
    label: days.length === 1 ? WEEKDAYS[days[0]] : `${WEEKDAYS[days[0]]} a ${WEEKDAYS[days[days.length - 1]].toLowerCase()}`,
    value,
  }));
}

const WEEKDAYS_PLURAL = ["Domingos", "Segundas", "Terças", "Quartas", "Quintas", "Sextas", "Sábados"];

function weekdaysLabel(days: number[]) {
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const names = sorted.map((d) => WEEKDAYS_PLURAL[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1].toLowerCase()}` : names[0] ?? "";
}

/** About the arena, its facilities, opening hours and location, below the booking steps. */
export function ArenaAbout({ brand, amenities, openingHours }: { brand: ArenaBrand | null; amenities: string[]; openingHours: OpeningHours[] }) {
  const facilities = AMENITIES.filter((a) => amenities.includes(a.key));
  const hasAbout = Boolean(brand?.about) || facilities.length > 0;
  const hasHours = openingHours.some((h) => !h.closed);
  if (!hasAbout && !hasHours && !brand?.address) return null;
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {hasAbout && (
        <section className={`rounded-2xl border border-line bg-surface-raised p-5 sm:p-6 ${hasHours || brand?.address ? "lg:col-span-2" : "lg:col-span-3"}`}>
          <h2 className="text-xl font-extrabold text-ink">Sobre a arena</h2>
          {brand?.about && <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{brand.about}</p>}
          {facilities.length > 0 && (
            <ul className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {facilities.map(({ key, label, icon: Icon }) => (
                <li key={key} className="flex items-center gap-2.5 rounded-xl bg-surface-sunken px-3.5 py-3 text-sm font-semibold text-ink">
                  <Icon className="h-[18px] w-[18px] shrink-0 text-brand" aria-hidden />
                  {label}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {(hasHours || brand?.address) && (
        <section className={`rounded-2xl border border-line bg-surface-raised p-5 sm:p-6 ${hasAbout ? "" : "lg:col-span-3"}`}>
          {hasHours && (
            <>
              <h2 className="text-xl font-extrabold text-ink">Funcionamento</h2>
              <dl className="mt-3 space-y-2 text-sm">
                {groupHours(openingHours).map((row) => (
                  <div key={row.label} className="flex justify-between gap-3">
                    <dt className="text-ink-muted">{row.label}</dt>
                    <dd className="num font-semibold text-ink">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {brand?.address && (
            <a
              href={mapsUrl(brand.address)}
              target="_blank"
              rel="noreferrer"
              className={`flex items-start gap-3 rounded-xl border border-line bg-surface-sunken p-3.5 text-sm hover:border-brand ${hasHours ? "mt-5" : ""}`}
            >
              <MapPin className="mt-0.5 h-[18px] w-[18px] shrink-0 text-brand" aria-hidden />
              <span>
                <span className="block font-semibold text-ink">{brand.address}</span>
                <span className="font-semibold text-brand">Abrir no mapa</span>
              </span>
            </a>
          )}
        </section>
      )}
    </div>
  );
}

/** Classes with places and tournaments taking sign-ups. Interest goes to the arena's WhatsApp. */
export function ArenaEvents({ events, contactPhone, arenaName }: { events: PublicEvents; contactPhone: string | null; arenaName: string | null }) {
  const phone = contactPhone?.replace(/\D/g, "") ?? "";
  const interest = (what: string) =>
    phone.length >= 10 ? `https://wa.me/55${phone}?text=${encodeURIComponent(`Olá! Vi na página da ${arenaName ?? "arena"} e tenho interesse em: ${what}.`)}` : null;
  if (events.classes.length === 0 && events.tournaments.length === 0) return null;
  return (
    <section aria-label="Aulas, turmas e torneios">
      <h2 className="mb-4 text-xl font-extrabold text-ink">Aulas, turmas e torneios</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {events.tournaments.map((t) => {
          const link = interest(`torneio ${t.name}`);
          return (
            <article key={t.id} className="flex flex-col rounded-2xl bg-brand p-5 text-brand-on">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold">
                <Trophy className="h-3.5 w-3.5" aria-hidden /> Torneio
              </span>
              <p className="mt-3 text-[17px] font-bold">{t.name}</p>
              <p className="mt-1 text-sm opacity-90">
                {formatDate(t.startDate.slice(0, 10), { day: "numeric", month: "long" })}
                {t.sport ? ` · ${t.sport}` : ""} · {t.format === "MATA_MATA" ? "mata-mata" : "pontos corridos"}
              </p>
              <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-sm">
                <span className="opacity-90">Inscrições abertas</span>
                {t.entryFee && <strong className="num">{formatMoney(t.entryFee)}</strong>}
              </div>
              {link && (
                <a href={link} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-brand">
                  <MessageCircle className="h-4 w-4" aria-hidden /> Quero participar
                </a>
              )}
            </article>
          );
        })}
        {events.classes.map((c) => {
          const link = c.spotsLeft > 0 ? interest(`turma ${c.name}`) : null;
          return (
            <article key={c.id} className="flex flex-col rounded-2xl border border-line bg-surface-raised p-5">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-bold text-brand">
                <Users className="h-3.5 w-3.5" aria-hidden /> Turma
              </span>
              <p className="mt-3 text-[17px] font-bold text-ink">{c.name}</p>
              <p className="mt-1 text-sm text-ink-muted">
                {weekdaysLabel(c.weekdays)} · {c.startTime} · {c.court.name}
              </p>
              <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-sm">
                <span className="text-ink-muted">
                  {c.spotsLeft > 0 ? (
                    <>
                      <strong className="text-ink">{c.spotsLeft === 1 ? "1 vaga" : `${c.spotsLeft} vagas`}</strong> de {c.capacity}
                    </>
                  ) : (
                    "Turma completa"
                  )}
                </span>
                <strong className="num text-ink">{formatMoney(c.monthlyPrice)}/mês</strong>
              </div>
              {link && (
                <a href={link} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl border border-brand px-3 py-2.5 text-sm font-bold text-brand hover:bg-brand-soft">
                  <MessageCircle className="h-4 w-4" aria-hidden /> Tenho interesse
                </a>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
