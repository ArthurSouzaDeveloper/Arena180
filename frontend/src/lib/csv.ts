/** Reads a spreadsheet saved as CSV. Excel in Portuguese uses ";" and often Windows-1252, so both are handled. */
export async function readCsvFile(file: File): Promise<string[][]> {
  const buffer = await file.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buffer);
  if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(buffer);
  return parseCsv(text.replace(/^\uFEFF/, ""));
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", ",", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Guesses which column holds each field from the header row. */
export function guessColumns(header: string[]) {
  const find = (words: string[]) => header.findIndex((h) => words.some((w) => norm(h).includes(w)));
  return {
    name: find(["nome", "cliente", "name"]),
    phone: find(["celular", "telefone", "whatsapp", "fone", "phone", "tel"]),
    email: find(["e-mail", "email"]),
  };
}
