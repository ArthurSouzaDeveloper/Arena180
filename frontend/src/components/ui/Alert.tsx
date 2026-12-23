import { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

const tones = {
  error: { cls: "bg-bad-soft text-bad border-bad/20", Icon: AlertTriangle },
  warn: { cls: "bg-warn-soft text-warn border-warn/20", Icon: AlertTriangle },
  info: { cls: "bg-brand-soft text-brand border-brand/20", Icon: Info },
  ok: { cls: "bg-ok-soft text-ok border-ok/20", Icon: CheckCircle2 },
};

export function Alert({ tone = "info", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  const { cls, Icon } = tones[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${cls}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
