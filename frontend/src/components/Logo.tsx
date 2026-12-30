/**
 * Arena180 brand: the "A" monogram (the net as the crossbar, the ball in the
 * middle) on a navy tile, plus the "Arena180" wordmark with "180" in blue.
 * The same drawing is in public/favicon.svg.
 */
export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="64" height="64" rx="15" fill="#13305C" />
      <path d="M15 50L32 14L49 50" fill="none" stroke="#fff" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.5 40H41.5" stroke="#D7F542" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="32" cy="31" r="4.5" fill="#D7F542" />
    </svg>
  );
}

/** Wordmark with the mark. `tone="dark"` is for navy backgrounds. */
export function Logo({
  tone = "dark",
  size = 32,
  label = "Arena180",
  textClassName = "text-[17px]",
}: {
  tone?: "dark" | "light";
  size?: number;
  label?: string;
  textClassName?: string;
}) {
  const rest = label.startsWith("Arena180") ? label.slice("Arena180".length) : null;
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className={`font-extrabold tracking-tight ${tone === "dark" ? "text-white" : "text-ink"} ${textClassName}`}>
        {rest === null ? (
          label
        ) : (
          <>
            Arena<span className={tone === "dark" ? "text-[#7FA2FF]" : "text-brand"}>180</span>
            {rest}
          </>
        )}
      </span>
    </div>
  );
}
