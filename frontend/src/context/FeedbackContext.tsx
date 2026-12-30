import { createContext, ReactNode, useCallback, useContext, useRef, useState } from "react";
import { Check, CheckCircle2, AlertTriangle, X } from "lucide-react";
import { Modal } from "../components/ui/Modal";
import { Button } from "../components/ui/Button";

type ToastTone = "ok" | "error";
interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
  action?: { label: string; onClick: () => void };
}

interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

interface FeedbackValue {
  toast: (message: string, options?: { tone?: ToastTone; action?: Toast["action"] }) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** A badge that drops from the top for a big success (a booking made). Closes on its own. */
  celebrate: (title: string, detail?: string) => void;
}

const FeedbackContext = createContext<FeedbackValue | undefined>(undefined);

/** Toasts in the corner and confirmation dialogs, instead of browser alerts. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const nextId = useRef(1);
  const [party, setParty] = useState<{ id: number; title: string; detail?: string; leaving: boolean } | null>(null);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback<FeedbackValue["toast"]>(
    (message, options) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, message, tone: options?.tone ?? "ok", action: options?.action }]);
      window.setTimeout(() => dismiss(id), options?.action ? 7000 : 4000);
    },
    [dismiss],
  );

  const confirm = useCallback<FeedbackValue["confirm"]>(
    (options) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );

  const celebrate = useCallback<FeedbackValue["celebrate"]>((title, detail) => {
    const id = nextId.current++;
    setParty({ id, title, detail, leaving: false });
    window.setTimeout(() => setParty((p) => (p?.id === id ? { ...p, leaving: true } : p)), 2600);
    window.setTimeout(() => setParty((p) => (p?.id === id ? null : p)), 3100);
  }, []);

  function close(result: boolean) {
    pending?.resolve(result);
    setPending(null);
  }

  return (
    <FeedbackContext.Provider value={{ toast, confirm, celebrate }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:items-end">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full max-w-sm animate-toast-in items-center gap-3 rounded-xl bg-navy px-4 py-3 text-sm text-white shadow-pop"
          >
            {t.tone === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ADE80]" aria-hidden />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#FCA5A5]" aria-hidden />
            )}
            <span className="min-w-0 flex-1">{t.message}</span>
            {t.action && (
              <button
                className="font-semibold text-[#9DBBFF] hover:text-white"
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button aria-label="Fechar aviso" onClick={() => dismiss(t.id)} className="text-white/60 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {party && (
        <div
          key={party.id}
          role="status"
          aria-live="polite"
          onClick={() => setParty(null)}
          className={`fixed left-1/2 top-5 z-[70] flex cursor-pointer items-center gap-3 whitespace-nowrap rounded-full bg-navy py-2.5 pl-2.5 pr-5 text-white shadow-pop ${party.leaving ? "a180-badge-out" : "a180-badge-in"}`}
        >
          <span className="a180-spin-in flex h-9 w-9 items-center justify-center rounded-full bg-[#22C55E]">
            <Check className="h-5 w-5" strokeWidth={3.2} aria-hidden />
          </span>
          <span>
            <span className="block text-[15px] font-extrabold leading-tight">{party.title}</span>
            {party.detail && <span className="block text-xs text-[#C9D3E3]">{party.detail}</span>}
          </span>
        </div>
      )}
      <Modal
        open={pending !== null}
        onClose={() => close(false)}
        title={pending?.title ?? ""}
        size="sm"
        footer={
          <>
            <Button onClick={() => close(false)}>Voltar</Button>
            <Button variant={pending?.danger ? "danger" : "primary"} onClick={() => close(true)}>
              {pending?.confirmLabel ?? "Confirmar"}
            </Button>
          </>
        }
      >
        {pending?.description && <div className="text-sm text-ink-soft">{pending.description}</div>}
      </Modal>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error("useFeedback deve ser usado dentro de FeedbackProvider");
  return ctx;
}
