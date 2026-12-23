import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Maximize, Minimize, X } from "lucide-react";
import { api, fileUrl } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { AgendaCourt, AgendaDay } from "../types";
import { formatDate, initials, todayIso } from "../lib/format";

type Booking = AgendaDay["bookings"][number];

const REFRESH_MS = 60_000;

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/**
 * What the TV shows of a player: first name and the initial of the last one.
 * The screen faces the public, so no phone, price or payment ever appears.
 */
export function publicName(b: Pick<Booking, "customerName" | "classGroupId">) {
  if (b.classGroupId) return b.customerName;
  const parts = b.customerName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Reservado";
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** Reception TV: today's games court by court, refreshed every minute. */
export function TvPage() {
  const { quadra } = useAuth();
  const now = useNow();
  const [day, setDay] = useState<AgendaDay | null>(null);
  const [logo, setLogo] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const load = useCallback(() => {
    api
      .get<AgendaDay>("/reservas/agenda", { params: { date: todayIso() } })
      .then((res) => {
        setDay(res.data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, REFRESH_MS);
    api.get("/arena").then((res) => setLogo(fileUrl(res.data.logoUrl))).catch(() => undefined);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const clock = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const bookingUrl = quadra ? `${window.location.host}/agendar/${quadra.slug}` : "";

  return (
    <div className="dark flex min-h-screen flex-col bg-navy text-white">
      <header className="flex items-center gap-5 px-10 pb-4 pt-8">
        {logo ? (
          <img src={logo} alt="" className="h-16 w-16 rounded-2xl bg-white object-contain p-1" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-xl font-bold text-navy">{quadra ? initials(quadra.name) : ""}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-3xl font-bold">{quadra?.name}</p>
          <p className="text-lg text-[#C9D3E3] first-letter:uppercase">{formatDate(todayIso(), { weekday: "long", day: "2-digit", month: "long" })}</p>
        </div>
        <p className="num text-6xl font-bold tracking-tight">{clock}</p>
        <div className="flex flex-col gap-2 opacity-40 transition-opacity hover:opacity-100 focus-within:opacity-100">
          <button
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
            aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-navy-700"
          >
            {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
          <Link to="/agenda" aria-label="Fechar o modo TV" className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-navy-700">
            <X className="h-5 w-5" />
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col px-10 py-4">
        {!day ? (
          <p className="py-20 text-center text-2xl text-[#C9D3E3]">{failed ? "Sem conexão. Tentando de novo…" : "Carregando…"}</p>
        ) : day.courts.length === 0 ? (
          <p className="py-20 text-center text-2xl text-[#C9D3E3]">Nenhuma quadra cadastrada.</p>
        ) : (
          <div className="grid flex-1 gap-5" style={{ gridTemplateColumns: `repeat(${Math.min(day.courts.length, 4)}, minmax(0, 1fr))` }}>
            {day.courts.map((court) => (
              <CourtColumn key={court.id} court={court} bookings={day.bookings.filter((b) => b.courtId === court.id && b.status !== "CANCELADA")} nowMin={nowMin} />
            ))}
          </div>
        )}
      </main>

      <footer className="flex items-center justify-between gap-6 px-10 pb-8 pt-4 text-lg text-[#C9D3E3]">
        <p>
          Reserve pelo celular: <span className="font-semibold text-white">{bookingUrl}</span>
        </p>
        {failed && day && <p className="text-base text-warn">Sem conexão. Mostrando a última atualização.</p>}
      </footer>
    </div>
  );
}

function CourtColumn({ court, bookings, nowMin }: { court: AgendaCourt; bookings: Booking[]; nowMin: number }) {
  const sorted = [...bookings].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const current = sorted.find((b) => toMin(b.startTime) <= nowMin && nowMin < toMin(b.endTime));
  const upcoming = sorted.filter((b) => toMin(b.startTime) > nowMin).slice(0, 6);
  const closed = !court.hours || court.hours.closed || nowMin >= toMin(court.hours.closeTime);
  const fullDayBlock = court.blocks.find((b) => !b.startTime);
  const blockNow = court.blocks.find((b) => b.startTime && b.endTime && toMin(b.startTime) <= nowMin && nowMin < toMin(b.endTime));
  const freeUntil = upcoming[0]?.startTime ?? court.hours?.closeTime;

  let status: { tone: string; label: string; detail?: string; progress?: number };
  if (fullDayBlock) status = { tone: "bg-navy-700", label: "Fechada hoje", detail: fullDayBlock.reason ?? undefined };
  else if (current) {
    const start = toMin(current.startTime);
    const end = toMin(current.endTime);
    status = {
      tone: current.classGroupId ? "bg-ok/25" : "bg-brand/30",
      label: publicName(current),
      detail: `${current.startTime} às ${current.endTime} · faltam ${end - nowMin} min`,
      progress: (nowMin - start) / (end - start),
    };
  } else if (blockNow) status = { tone: "bg-navy-700", label: "Indisponível", detail: blockNow.reason ?? `até ${blockNow.endTime}` };
  else if (closed) status = { tone: "bg-navy-700", label: "Encerrada por hoje" };
  else if (court.hours && nowMin < toMin(court.hours.openTime)) status = { tone: "bg-navy-700", label: "Abre às " + court.hours.openTime };
  else status = { tone: "bg-ok/20", label: "Livre", detail: freeUntil ? `até ${freeUntil}` : undefined };

  return (
    <section className="flex flex-col overflow-hidden rounded-3xl border border-navy-line bg-navy-800">
      <div className="px-6 pb-3 pt-5">
        <p className="truncate text-2xl font-bold">{court.name}</p>
        {court.sport && <p className="text-base text-[#C9D3E3]">{court.sport}</p>}
      </div>
      <div className={`mx-4 rounded-2xl px-5 py-5 ${status.tone}`}>
        <p className="text-sm font-semibold uppercase tracking-wider text-[#C9D3E3]">{current ? "Jogando agora" : "Agora"}</p>
        <p className="mt-1 truncate text-3xl font-bold">{status.label}</p>
        {status.detail && <p className="num mt-1 text-lg text-[#DCE3EE]">{status.detail}</p>}
        {status.progress !== undefined && (
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-white" style={{ width: `${Math.round(status.progress * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="flex-1 px-6 pb-6 pt-5">
        <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#C9D3E3]">A seguir</p>
        {upcoming.length === 0 ? (
          <p className="text-lg text-[#C9D3E3]">{closed ? "—" : "Nada reservado"}</p>
        ) : (
          <ul className="divide-y divide-navy-line">
            {upcoming.map((b) => (
              <li key={b.id} className="flex items-baseline gap-4 py-2.5 text-xl">
                <span className="num w-16 shrink-0 font-semibold">{b.startTime}</span>
                <span className="truncate">{publicName(b)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
