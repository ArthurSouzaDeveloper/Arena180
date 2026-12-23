import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { initials } from "../lib/format";

/** Customer-facing pages: always light, mobile-first, with the arena's name on top. */
export function PublicShell({
  arenaName,
  subtitle,
  backTo,
  children,
  footer,
}: {
  arenaName?: string | null;
  subtitle?: string;
  backTo?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="force-light min-h-screen bg-surface text-ink">
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-5 py-5">
          {backTo && (
            <Link to={backTo} aria-label="Voltar" className="-ml-2 flex h-9 w-9 items-center justify-center rounded-lg hover:bg-navy-700">
              <ChevronLeft className="h-5 w-5" />
            </Link>
          )}
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[15px] font-bold text-navy">
            {arenaName ? initials(arenaName) : ""}
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold leading-tight">{arenaName ?? "\u00a0"}</p>
            {subtitle && <p className="truncate text-[13px] text-[#C9D3E3]">{subtitle}</p>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 pb-36 pt-6">{children}</main>
      {footer}
      <p className="pb-8 text-center text-xs text-ink-muted">Agendamento feito pelo Arena180</p>
    </div>
  );
}

/** Bottom action bar that stays on screen on phones. */
export function StickyBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface-raised/95 backdrop-blur">
      <div className="mx-auto max-w-2xl px-5 py-3">{children}</div>
    </div>
  );
}
