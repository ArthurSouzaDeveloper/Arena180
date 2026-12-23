import { createContext, ReactNode, useCallback, useContext, useRef, useState } from "react";
import { CheckCircle2, AlertTriangle, X } from "lucide-react";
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
}

const FeedbackContext = createContext<FeedbackValue | undefined>(undefined);

/** Toasts in the corner and confirmation dialogs, instead of browser alerts. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const nextId = useRef(1);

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

  function close(result: boolean) {
    pending?.resolve(result);
    setPending(null);
  }

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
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
