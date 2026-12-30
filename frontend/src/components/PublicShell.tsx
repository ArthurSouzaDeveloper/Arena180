import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AtSign, ChevronLeft, MapPin, MessageCircle } from "lucide-react";
import { initials } from "../lib/format";
import { ArenaBrand, brandTheme } from "../lib/brand";
import { fileUrl } from "../lib/api";

/**
 * Customer-facing pages: always light, mobile-first, with the arena's own
 * name, logo and colour on top. Without a colour it stays Arena180 navy.
 */
export function PublicShell({
  arenaName,
  brand,
  subtitle,
  backTo,
  children,
  footer,
  privacyTo,
}: {
  arenaName?: string | null;
  brand?: ArenaBrand | null;
  subtitle?: string;
  backTo?: string;
  children: ReactNode;
  footer?: ReactNode;
  privacyTo?: string;
}) {
  const theme = brandTheme(brand?.color);
  const logo = fileUrl(brand?.logoUrl);
  return (
    <div className="force-light min-h-screen bg-surface text-ink" style={theme?.style}>
      <header className={theme ? "" : "bg-navy text-white"} style={theme ? { background: theme.header.background, color: theme.header.color } : undefined}>
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-5 py-5">
          {backTo && (
            <Link to={backTo} aria-label="Voltar" className="-ml-2 flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/10">
              <ChevronLeft className="h-5 w-5" />
            </Link>
          )}
          {logo ? (
            <img src={logo} alt="" className="h-11 w-11 shrink-0 rounded-xl bg-white object-contain p-0.5" />
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[15px] font-bold text-navy">
              {arenaName ? initials(arenaName) : ""}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-lg font-bold leading-tight">{arenaName ?? "\u00a0"}</p>
            {subtitle && (
              <p className="truncate text-[13px]" style={{ color: theme?.header.muted ?? "#C9D3E3" }}>
                {subtitle}
              </p>
            )}
          </div>
        </div>
      </header>
      <main className="a180-page mx-auto max-w-2xl px-5 pb-36 pt-6">{children}</main>
      {footer}
      <p className="pb-8 text-center text-xs text-ink-muted">
        {privacyTo && (
          <>
            <Link to={privacyTo} className="underline">
              Privacidade
            </Link>
            {" · "}
          </>
        )}
        Agendamento feito pelo Arena180
      </p>
    </div>
  );
}

/** Cover photo and the arena's short description, on top of the booking page. */
export function ArenaIntro({ brand, contactPhone }: { brand: ArenaBrand | null; contactPhone?: string | null }) {
  const cover = fileUrl(brand?.coverUrl);
  const phone = contactPhone?.replace(/\D/g, "") ?? "";
  const links = [
    brand?.address && { icon: MapPin, label: brand.address, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(brand.address)}` },
    brand?.instagram && { icon: AtSign, label: `@${brand.instagram}`, href: `https://instagram.com/${brand.instagram}` },
    phone.length >= 10 && { icon: MessageCircle, label: "WhatsApp", href: `https://wa.me/55${phone}` },
  ].filter(Boolean) as { icon: typeof MapPin; label: string; href: string }[];
  if (!cover && !brand?.about && links.length === 0) return null;
  return (
    <section className="-mx-5 -mt-6 mb-6">
      {cover && <img src={cover} alt="" className="aspect-[2/1] w-full object-cover sm:aspect-[3/1] sm:rounded-b-2xl" />}
      {(brand?.about || links.length > 0) && (
        <div className="px-5 pt-4">
          {brand?.about && <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{brand.about}</p>}
          {links.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {links.map(({ icon: Icon, label, href }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface-raised px-3 py-1.5 text-[13px] font-medium text-ink"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-brand" />
                  <span className="truncate">{label}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="mx-5 mt-5 border-t border-line" />
    </section>
  );
}

/** Bottom action bar that stays on screen on phones. */
export function StickyBar({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface-raised/95 backdrop-blur ${className}`}>
      <div className="mx-auto max-w-2xl px-5 py-3">{children}</div>
    </div>
  );
}
