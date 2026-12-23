import { prisma } from "../../config/database";
import { AppError } from "../../domain/errors";
import { normalizePhone } from "../../domain/phone";
import { Actor, auditService } from "./auditService";

export const IMPORT_LIMIT = 2000;

export interface ImportRow {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

type Status = "novo" | "existe" | "repetido" | "invalido";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Imports the arena's existing customer list (from a spreadsheet saved as CSV).
 * Customers already in the system are never changed: a phone that exists is
 * reported and skipped, so an import can't overwrite what the staff edited.
 * `dryRun` returns the same report without saving, for the preview.
 */
export const customerImportService = {
  async run(actor: Actor, rows: ImportRow[], dryRun: boolean) {
    if (rows.length === 0) throw new AppError("A planilha está vazia");
    if (rows.length > IMPORT_LIMIT) throw new AppError(`Importe até ${IMPORT_LIMIT} clientes por vez`);

    const existing = await prisma.customer.findMany({ where: { quadraId: actor.quadraId }, select: { name: true, phone: true } });
    const phones = new Set(existing.map((c) => c.phone).filter(Boolean) as string[]);
    const namesWithoutPhone = new Set(existing.filter((c) => !c.phone).map((c) => c.name.trim().toLowerCase()));

    const seenPhones = new Set<string>();
    const seenNames = new Set<string>();
    const report: { line: number; name: string; phone: string; status: Status; reason?: string }[] = [];
    const toCreate: { quadraId: string; name: string; phone: string | null; email: string | null }[] = [];

    rows.forEach((row, i) => {
      const line = i + 2; // line 1 is the header
      const name = (row.name ?? "").trim().replace(/\s+/g, " ");
      const phone = normalizePhone(row.phone ?? "");
      const email = (row.email ?? "").trim().toLowerCase();
      const entry = { line, name, phone };
      if (name.length < 2) return report.push({ ...entry, status: "invalido", reason: "Sem nome" });
      if (name.length > 120) return report.push({ ...entry, status: "invalido", reason: "Nome muito longo" });
      if (phone && (phone.length < 10 || phone.length > 13)) return report.push({ ...entry, status: "invalido", reason: "Celular inválido" });
      if (email && !EMAIL.test(email)) return report.push({ ...entry, status: "invalido", reason: "E-mail inválido" });
      if (phone) {
        if (phones.has(phone)) return report.push({ ...entry, status: "existe", reason: "Celular já cadastrado" });
        if (seenPhones.has(phone)) return report.push({ ...entry, status: "repetido", reason: "Celular repetido na planilha" });
        seenPhones.add(phone);
      } else {
        const key = name.toLowerCase();
        if (namesWithoutPhone.has(key)) return report.push({ ...entry, status: "existe", reason: "Nome já cadastrado sem celular" });
        if (seenNames.has(key)) return report.push({ ...entry, status: "repetido", reason: "Nome repetido na planilha" });
        seenNames.add(key);
      }
      toCreate.push({ quadraId: actor.quadraId, name, phone: phone || null, email: email || null });
      report.push({ ...entry, status: "novo" });
    });

    const count = (s: Status) => report.filter((r) => r.status === s).length;
    const summary = { novos: count("novo"), existentes: count("existe"), repetidos: count("repetido"), invalidos: count("invalido") };

    if (!dryRun && toCreate.length > 0) {
      await prisma.$transaction(async (tx) => {
        // skipDuplicates covers a customer added at the counter between preview and import.
        await tx.customer.createMany({ data: toCreate, skipDuplicates: true });
        await auditService.record(actor, { action: "customer.import", entity: "customer", summary: `Importou ${toCreate.length} clientes de uma planilha` }, tx);
      });
    }
    return { dryRun, summary, rows: report };
  },
};
