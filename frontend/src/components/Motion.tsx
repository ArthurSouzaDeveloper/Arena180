import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";

/**
 * Motion for the big moments: opening the system, signing in and finishing a
 * booking. Everything here is decoration: with "reduce motion" on, the CSS
 * drops the animations and the overlays are skipped.
 */

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ms = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

/** The logo assembling: the tile spins half a turn (180°) in, the A is traced, the net stretches. */
export function AnimatedLogoMark({ size = 96, delay = 0, hideBall = false }: { size?: number; delay?: number; hideBall?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" style={{ overflow: "visible" }}>
      <rect width="64" height="64" rx="15" fill="#13305C" className="a180-svg-part a180-mark-in" style={ms(delay)} />
      <path
        d="M15 50L32 14L49 50"
        pathLength={1}
        className="a180-draw"
        style={ms(delay + 0.25)}
        fill="none"
        stroke="#fff"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M22.5 40H41.5" className="a180-svg-part a180-net" style={ms(delay + 0.6)} stroke="#D7F542" strokeWidth="3.5" strokeLinecap="round" />
      {!hideBall && <circle cx="32" cy="31" r="4.5" fill="#D7F542" className="a180-svg-part a180-pop" style={ms(delay + 0.7)} />}
    </svg>
  );
}

function StaticMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#13305C" />
      <path d="M15 50L32 14L49 50" fill="none" stroke="#fff" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.5 40H41.5" stroke="#D7F542" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="32" cy="31" r="4.5" fill="#D7F542" />
    </svg>
  );
}

/** Rings spreading from a point, like a ball hitting the sand. */
export function Ripple({ count = 3, color = "#D7F542", delay = 0 }: { count?: number; color?: string; delay?: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="a180-ripple absolute -ml-2.5 -mt-2.5 h-5 w-5 rounded-full border-[3px]"
          style={{ borderColor: color, animationDelay: `${delay + i * 0.18}s` }}
        />
      ))}
    </span>
  );
}

/** Three small balls bouncing: the "working on it" state of the sign-in button. */
export function BouncingDots() {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="a180-dot h-2 w-2 rounded-full bg-[#D7F542]" style={ms(i * 0.11)} />
      ))}
    </span>
  );
}

/** Loading screen while the session is checked. */
export function SplashScreen() {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-navy" role="status" aria-label="Carregando">
      <span className="animate-pulse">
        <StaticMark size={88} />
      </span>
    </div>
  );
}

/** Court gates: two navy panels with a net pattern and lime edges. */
export function Doors({ phase }: { phase: "closing" | "closed" | "opening" }) {
  const net =
    "repeating-linear-gradient(90deg,transparent 0 30px,rgba(255,255,255,.05) 30px 32px),repeating-linear-gradient(0deg,transparent 0 30px,rgba(255,255,255,.05) 30px 32px)";
  const base = "absolute inset-y-0 w-[50.5%] bg-navy";
  return (
    <div className="pointer-events-none fixed inset-0 z-[81] overflow-hidden" aria-hidden>
      <div
        className={`${base} left-0 border-r-2 border-[#D7F542] ${phase === "closing" ? "a180-door-in-l" : phase === "opening" ? "a180-door-out-l" : ""}`}
        style={{ backgroundImage: net }}
      />
      <div
        className={`${base} right-0 border-l-2 border-[#D7F542] ${phase === "closing" ? "a180-door-in-r" : phase === "opening" ? "a180-door-out-r" : ""}`}
        style={{ backgroundImage: net }}
      />
    </div>
  );
}

const INTRO_SEEN = "arena180:intro-seen";
const WELCOME = "arena180:welcome";

/** Called right after a successful sign-in, so the next screen greets the user. */
export function markWelcome() {
  sessionStorage.setItem(WELCOME, "1");
}

/**
 * Plays over the app: the opening (once per browser tab) or, right after
 * signing in, the welcome behind the court gates. Click to skip.
 */
// React may run the initializer twice in development: a second call within a
// moment gets the same answer instead of skipping the intro.
let lastWelcome = 0;
let lastOpen = 0;
function introMode(): "open" | "welcome" | null {
  if (reduceMotion()) return null;
  const now = Date.now();
  if (sessionStorage.getItem(WELCOME) === "1") {
    sessionStorage.removeItem(WELCOME);
    sessionStorage.setItem(INTRO_SEEN, "1");
    lastWelcome = now;
    return "welcome";
  }
  if (now - lastWelcome < 1000) return "welcome";
  if (sessionStorage.getItem(INTRO_SEEN) !== "1") {
    sessionStorage.setItem(INTRO_SEEN, "1");
    lastOpen = now;
    return "open";
  }
  if (now - lastOpen < 1000) return "open";
  return null;
}

export function IntroOverlay({ name }: { name?: string }) {
  const [mode] = useState(introMode);
  if (mode === "open") return <OpeningIntro />;
  if (mode === "welcome") return <WelcomeIntro name={name} />;
  return null;
}

function OpeningIntro() {
  const [phase, setPhase] = useState<"play" | "reveal" | "done">("play");
  const layer = useRef<HTMLDivElement>(null);
  const ball = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setPhase("reveal"), 2700);
    return () => window.clearTimeout(t);
  }, []);

  // Opens a growing hole from the ball, showing the app underneath.
  useEffect(() => {
    if (phase !== "reveal" || !layer.current) return;
    const el = layer.current;
    const r = ball.current?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const y = r ? r.top + r.height / 2 : window.innerHeight / 2;
    const max = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 750);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const mask = `radial-gradient(circle at ${x}px ${y}px, transparent ${e * max}px, #000 ${e * max + 1}px)`;
      el.style.maskImage = mask;
      el.style.webkitMaskImage = mask;
      if (k < 1) frame = requestAnimationFrame(step);
      else setPhase("done");
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  if (phase === "done") return null;
  return (
    <div
      ref={layer}
      aria-hidden
      onClick={() => setPhase("done")}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-8 overflow-hidden"
      style={{ background: "radial-gradient(circle at 50% 45%, #0F2240, #0B1A30 70%)" }}
    >
      <div className="relative">
        <AnimatedLogoMark size={112} delay={0.9} hideBall />
        {/* The ball bounces in and lands where the A keeps it. */}
        <span className="absolute" style={{ left: "50%", top: "48.4%" }}>
          <span className="a180-ball-in absolute -ml-2 -mt-2 block h-4 w-4">
            <span ref={ball} className="a180-ball-hit block h-4 w-4 rounded-full bg-[#D7F542]" style={ms(1.3)} />
          </span>
          <Ripple delay={1.3} />
        </span>
      </div>
      <p className="flex text-[34px] font-black tracking-tight text-white">
        {"Arena180".split("").map((c, i) => (
          <span key={i} className={`a180-letter ${i >= 5 ? "text-[#7FA2FF]" : ""}`} style={ms(1.5 + i * 0.055)}>
            {c}
          </span>
        ))}
      </p>
    </div>
  );
}

function WelcomeIntro({ name }: { name?: string }) {
  const [phase, setPhase] = useState<"hello" | "opening" | "done">("hello");
  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase("opening"), 2300);
    const t2 = window.setTimeout(() => setPhase("done"), 2950);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);
  if (phase === "done") return null;
  const first = name?.trim().split(" ")[0];
  const text = first ? `Olá, ${first}!` : "Olá!";
  return (
    <div aria-hidden onClick={() => setPhase("done")}>
      <Doors phase={phase === "opening" ? "opening" : "closed"} />
      <div className={`fixed inset-0 z-[82] flex flex-col items-center justify-center gap-4 text-white ${phase === "opening" ? "a180-zoom-out" : ""}`}>
        <div className="relative a180-flip">
          <AnimatedLogoMark size={96} delay={0.1} />
          <Ripple count={2} />
        </div>
        <p className="flex text-[30px] font-black tracking-tight">
          {text.split("").map((c, i) => (
            <span key={i} className="a180-wave" style={ms(0.4 + i * 0.04)}>
              {c}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}

/** Text whose letters jump in one after the other. */
export function JumpingText({ text, delay = 0, step = 0.03 }: { text: string; delay?: number; step?: number }) {
  return (
    <>
      {text.split("").map((c, i) => (
        <span key={i} className="a180-letter whitespace-pre" style={ms(delay + i * step)}>
          {c}
        </span>
      ))}
    </>
  );
}

/** Check mark that drops in, bounces and draws itself, with rings around it. */
export function BouncingCheck({ fill = "#FFFFFF", tick = "#16A34A", ring = "#FFFFFF", delay = 0.35 }: { fill?: string; tick?: string; ring?: string; delay?: number }) {
  return (
    <span className="relative mx-auto block h-16 w-16">
      <Ripple color={ring} delay={delay + 0.5} />
      <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" className="a180-check-in relative" style={ms(delay)}>
        <circle cx="32" cy="32" r="30" fill={fill} />
        <path
          d="M19 33.5L28 42L45 23"
          pathLength={1}
          className="a180-draw"
          style={ms(delay + 0.45)}
          fill="none"
          stroke={tick}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/** The ticket slides out of a slot, like a printed receipt. */
export function PrintedTicket({ children, delay = 1.2 }: { children: ReactNode; delay?: number }) {
  return (
    <div className="mt-7">
      <div className="a180-grow-x h-2 rounded-full bg-black/30" style={ms(delay - 0.2)} />
      <div className="-mt-1 overflow-hidden px-1 pb-2">
        <div className="a180-print" style={ms(delay)}>
          {children}
        </div>
      </div>
    </div>
  );
}
