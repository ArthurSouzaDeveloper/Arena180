import { Link } from "react-router-dom";
import { AtSign, MapPin, MessageCircle } from "lucide-react";
import { ArenaBrand } from "../../lib/brand";
import { fileUrl } from "../../lib/api";
import { initials } from "../../lib/format";
import { mapsUrl, openStatus } from "../../lib/publicArena";
import { OpeningHours } from "../../types";

/**
 * Top of the booking page: the arena's cover photo across the whole width,
 * with its logo, name, sports, opening status and contact buttons on it.
 * Without a cover photo the arena's colour fills the band instead.
 */
export function ArenaHero({
  slug,
  arenaName,
  brand,
  headerColor,
  contactPhone,
  sports,
  courtCount,
  openingHours,
}: {
  slug: string;
  arenaName: string | null;
  brand: ArenaBrand | null;
  headerColor: { background: string; color: string } | null;
  contactPhone: string | null;
  sports: string[];
  courtCount: number;
  openingHours: OpeningHours[];
}) {
  const cover = fileUrl(brand?.coverUrl);
  const logo = fileUrl(brand?.logoUrl);
  const phone = contactPhone?.replace(/\D/g, "") ?? "";
  const status = openStatus(openingHours);
  const onPhoto = Boolean(cover);
  const darkText = !onPhoto && headerColor?.color !== undefined && headerColor.color !== "#FFFFFF";
  const glass = onPhoto || !darkText ? "border-white/35 bg-white/15 hover:bg-white/25" : "border-black/20 bg-black/5 hover:bg-black/10";
  // Over a photo the text is always white; over a plain colour it follows the colour's contrast.
  const textColor = onPhoto ? "#FFFFFF" : headerColor?.color ?? "#FFFFFF";
  const actions = [
    brand?.address && { icon: MapPin, label: "Como chegar", href: mapsUrl(brand.address) },
    phone.length >= 10 && { icon: MessageCircle, label: "WhatsApp", href: `https://wa.me/55${phone}` },
    brand?.instagram && { icon: AtSign, label: `@${brand.instagram}`, href: `https://instagram.com/${brand.instagram}` },
  ].filter(Boolean) as { icon: typeof MapPin; label: string; href: string }[];

  return (
    <header
      className={`relative overflow-hidden ${onPhoto || !headerColor ? "bg-navy" : ""} ${onPhoto ? "min-h-[340px] sm:min-h-[460px]" : ""}`}
      style={{ background: !onPhoto && headerColor ? headerColor.background : undefined, color: textColor }}
    >
      {cover && (
        <>
          <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/0 via-40% to-black/80" />
        </>
      )}

      <div className={`relative mx-auto flex max-w-6xl flex-col px-5 sm:px-8 ${onPhoto ? "min-h-[340px] sm:min-h-[460px]" : ""}`}>
        <div className="flex items-center justify-end py-4">
          <Link
            to={`/agendar/${slug}/minhas-reservas`}
            className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold backdrop-blur ${onPhoto ? "border-white/40 bg-black/35 hover:bg-black/45" : glass}`}
          >
            Minhas reservas
          </Link>
        </div>

        <div className={`flex flex-col gap-5 pb-7 sm:pb-9 lg:flex-row lg:items-end lg:justify-between ${onPhoto ? "mt-auto" : "pt-2"}`}>
          <div className="flex min-w-0 items-end gap-4 sm:gap-5">
            {logo ? (
              <img src={logo} alt={`Logo da ${arenaName ?? "arena"}`} className="h-16 w-16 shrink-0 rounded-2xl border-[3px] border-white bg-white object-contain shadow-lg sm:h-24 sm:w-24" />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-[3px] border-white bg-white text-xl font-bold text-navy shadow-lg sm:h-24 sm:w-24 sm:text-2xl">
                {arenaName ? initials(arenaName) : ""}
              </span>
            )}
            <div className="min-w-0">
              {sports.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {sports.map((s) => (
                    <span key={s} className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink shadow-sm">
                      {s}
                    </span>
                  ))}
                </div>
              )}
              <h1 className="text-[28px] font-extrabold leading-tight tracking-tight sm:text-5xl">{arenaName ?? "\u00a0"}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm opacity-95">
                {status && (
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className={`h-2 w-2 rounded-full ${status.open ? "bg-green-400" : darkText ? "bg-black/40" : "bg-white/60"}`} />
                    <strong className="font-semibold">{status.open ? "Aberto agora" : "Fechado agora"}</strong> · {status.label}
                  </span>
                )}
                {courtCount > 0 && <span>{courtCount === 1 ? "1 quadra" : `${courtCount} quadras`}</span>}
                {brand?.address && <span className="hidden sm:inline">{brand.address}</span>}
              </div>
            </div>
          </div>

          {actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {actions.map(({ icon: Icon, label, href }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] font-semibold backdrop-blur sm:text-sm ${glass}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
