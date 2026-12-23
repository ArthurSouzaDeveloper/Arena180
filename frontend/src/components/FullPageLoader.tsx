import { Loader2 } from "lucide-react";

export function FullPageLoader() {
  return (
    <div className="flex h-screen items-center justify-center text-ink-muted" role="status">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />
      Carregando
    </div>
  );
}
