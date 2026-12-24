import { useMemo, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { api } from "../lib/api";
import { guessColumns, readCsvFile } from "../lib/csv";
import { errorMessage, formatPhone } from "../lib/format";
import { useFeedback } from "../context/FeedbackContext";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { Select } from "./ui/Field";
import { Alert } from "./ui/Alert";
import { Badge, BadgeTone } from "./ui/Badge";

interface ImportResult {
  dryRun: boolean;
  summary: { novos: number; existentes: number; repetidos: number; invalidos: number };
  rows: { line: number; name: string; phone: string; status: "novo" | "existe" | "repetido" | "invalido"; reason?: string }[];
}

const STATUS: Record<ImportResult["rows"][number]["status"], { tone: BadgeTone; label: string }> = {
  novo: { tone: "ok", label: "Novo" },
  existe: { tone: "neutral", label: "Já cadastrado" },
  repetido: { tone: "warn", label: "Repetido" },
  invalido: { tone: "bad", label: "Com erro" },
};

/** Brings the arena's existing customer list in from a spreadsheet, with a preview before saving. */
export function ImportCustomersModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<string[][] | null>(null);
  const [cols, setCols] = useState({ name: -1, phone: -1, email: -1 });
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setFileName("");
    setTable(null);
    setPreview(null);
    setError(null);
  }

  async function pick(file: File) {
    reset();
    try {
      const rows = await readCsvFile(file);
      if (rows.length < 2) throw new Error("A planilha precisa de um cabeçalho e pelo menos um cliente.");
      setFileName(file.name);
      setTable(rows);
      setCols(guessColumns(rows[0]));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler o arquivo.");
    }
  }

  const body = useMemo(() => {
    if (!table) return [];
    const at = (r: string[], i: number) => (i >= 0 ? r[i] ?? "" : "");
    return table.slice(1).map((r) => ({ name: at(r, cols.name), phone: at(r, cols.phone), email: at(r, cols.email) }));
  }, [table, cols]);

  async function send(dryRun: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<ImportResult>("/clientes/importar", { rows: body, dryRun });
      if (dryRun) setPreview(res.data);
      else {
        toast(`${res.data.summary.novos} ${res.data.summary.novos === 1 ? "cliente importado" : "clientes importados"}`);
        reset();
        onDone();
        onClose();
      }
    } catch (err) {
      setError(errorMessage(err, "Não foi possível importar."));
    } finally {
      setBusy(false);
    }
  }

  const header = table?.[0] ?? [];
  const problems = preview?.rows.filter((r) => r.status !== "novo") ?? [];

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Importar clientes"
      description="Importe sua lista de clientes. Os cadastros existentes não serão alterados."
      size="lg"
      footer={
        preview ? (
          <>
            <Button onClick={() => setPreview(null)}>Voltar</Button>
            <Button variant="primary" loading={busy} disabled={preview.summary.novos === 0} onClick={() => send(false)}>
              Importar {preview.summary.novos} {preview.summary.novos === 1 ? "cliente" : "clientes"}
            </Button>
          </>
        ) : (
          <Button variant="primary" loading={busy} disabled={!table || cols.name < 0} onClick={() => send(true)}>
            Conferir
          </Button>
        )
      }
    >
      <div className="space-y-4 text-sm">
        {error && <Alert tone="error">{error}</Alert>}
        {!preview && (
          <>
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line-strong px-6 py-8 text-center hover:border-brand">
              {fileName ? <FileSpreadsheet className="h-7 w-7 text-brand" /> : <Upload className="h-7 w-7 text-ink-faint" />}
              <span className="font-semibold text-ink">{fileName || "Escolher arquivo CSV"}</span>
              <span className="text-xs text-ink-muted">
                {table ? `${table.length - 1} linhas` : "No Excel ou no Google Planilhas: Arquivo > Salvar como (ou Baixar) > CSV."}
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) pick(f);
                  e.target.value = "";
                }}
              />
            </label>
            {table && (
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    ["name", "Coluna do nome"],
                    ["phone", "Coluna do celular"],
                    ["email", "Coluna do e-mail"],
                  ] as const
                ).map(([key, label]) => (
                  <Select key={key} label={label} value={cols[key]} onChange={(e) => setCols((c) => ({ ...c, [key]: Number(e.target.value) }))}>
                    <option value={-1}>{key === "name" ? "Escolha" : "Não tem"}</option>
                    {header.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Coluna ${i + 1}`}
                      </option>
                    ))}
                  </Select>
                ))}
              </div>
            )}
            <p className="text-xs text-ink-muted">
              Importe só pessoas que já deram os dados para a arena. Quem não tiver celular entra só com o nome, e não recebe lembretes.
            </p>
          </>
        )}
        {preview && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["Novos", preview.summary.novos, "text-ok"],
                  ["Já cadastrados", preview.summary.existentes, "text-ink"],
                  ["Repetidos", preview.summary.repetidos, "text-warn"],
                  ["Com erro", preview.summary.invalidos, "text-bad"],
                ] as const
              ).map(([label, n, cls]) => (
                <div key={label} className="rounded-lg border border-line px-3 py-2.5">
                  <p className="text-xs text-ink-muted">{label}</p>
                  <p className={`num text-xl font-bold ${cls}`}>{n}</p>
                </div>
              ))}
            </div>
            {problems.length > 0 && (
              <div>
                <p className="mb-2 font-semibold text-ink">Linhas que não entram</p>
                <div className="max-h-64 overflow-y-auto rounded-lg border border-line">
                  <table className="w-full text-left text-[13px]">
                    <tbody>
                      {problems.slice(0, 200).map((r) => (
                        <tr key={r.line} className="border-t border-line-soft first:border-0">
                          <td className="num w-14 px-3 py-2 text-ink-muted">{r.line}</td>
                          <td className="px-3 py-2 text-ink">{r.name || "—"}</td>
                          <td className="num px-3 py-2 text-ink-soft">{r.phone ? formatPhone(r.phone) : ""}</td>
                          <td className="px-3 py-2">
                            <Badge tone={STATUS[r.status].tone}>{r.reason ?? STATUS[r.status].label}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
