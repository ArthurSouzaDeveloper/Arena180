import { useRef } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { fileUrl } from "../../lib/api";
import { Button } from "./Button";

/** Picks, shows and removes one uploaded image (logo, cover or court photo). */
export function ImageField({
  label,
  hint,
  url,
  square,
  editable,
  busy,
  onPick,
  onRemove,
}: {
  label: string;
  hint: string;
  url: string | null;
  square?: boolean;
  editable: boolean;
  busy: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-ink-soft">{label}</p>
      <div className="flex items-center gap-3">
        <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-sunken ${square ? "h-16 w-16" : "h-16 w-28"}`}>
          {url ? <img src={fileUrl(url)} alt="" className={`h-full w-full ${square ? "object-contain" : "object-cover"}`} /> : <ImagePlus className="h-5 w-5 text-ink-faint" />}
        </div>
        {editable && (
          <div className="flex flex-col items-start gap-1">
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onPick(file);
                e.target.value = "";
              }}
            />
            <Button size="sm" loading={busy} onClick={() => input.current?.click()}>
              {url ? "Trocar" : "Enviar"}
            </Button>
            {url && (
              <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-bad">
                <Trash2 className="h-3 w-3" /> Tirar
              </button>
            )}
          </div>
        )}
      </div>
      <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>
    </div>
  );
}

