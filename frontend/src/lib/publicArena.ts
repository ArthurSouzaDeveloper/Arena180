import { OpeningHours } from "../types";

/** Day of the week and "HH:MM" right now in Brazil, whatever the visitor's own time zone. */
export function brazilNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { weekday, time: `${get("hour")}:${get("minute")}` };
}

const hourLabel = (time: string) => (time.endsWith(":00") ? `${Number(time.slice(0, 2))}h` : time.replace(":", "h"));

/** "Aberto agora · fecha às 23h" and the like, from the arena's opening hours. */
export function openStatus(hours: OpeningHours[], now = brazilNow()): { open: boolean; label: string } | null {
  if (hours.length === 0) return null;
  const today = hours.find((h) => h.weekday === now.weekday);
  if (today && !today.closed && today.openTime && today.closeTime) {
    if (now.time >= today.openTime && now.time < today.closeTime) return { open: true, label: `fecha às ${hourLabel(today.closeTime)}` };
    if (now.time < today.openTime) return { open: false, label: `abre às ${hourLabel(today.openTime)}` };
  }
  for (let i = 1; i <= 7; i++) {
    const next = hours.find((h) => h.weekday === (now.weekday + i) % 7);
    if (next && !next.closed && next.openTime) {
      return { open: false, label: i === 1 ? `abre amanhã às ${hourLabel(next.openTime)}` : `abre ${["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][next.weekday]} às ${hourLabel(next.openTime)}` };
    }
  }
  return { open: false, label: "sem horários de funcionamento" };
}

export type Period = "MANHA" | "TARDE" | "NOITE";

export const PERIODS: { id: Period; label: string }[] = [
  { id: "MANHA", label: "Manhã" },
  { id: "TARDE", label: "Tarde" },
  { id: "NOITE", label: "Noite" },
];

export function periodOf(time: string): Period {
  if (time < "12:00") return "MANHA";
  return time < "18:00" ? "TARDE" : "NOITE";
}

export function mapsUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** Google Calendar link for a booking, so the player can save it without an account here. */
export function calendarUrl(p: { title: string; date: string; startTime: string; endTime: string; location?: string | null }) {
  const stamp = (time: string) => `${p.date.replace(/-/g, "")}T${time.replace(":", "")}00`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: p.title,
    dates: `${stamp(p.startTime)}/${stamp(p.endTime)}`,
    ctz: "America/Sao_Paulo",
  });
  if (p.location) params.set("location", p.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
