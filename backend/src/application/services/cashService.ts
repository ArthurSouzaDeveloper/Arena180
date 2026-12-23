import { CashMovementType, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { Actor, auditService } from "./auditService";

type Client = Prisma.TransactionClient | typeof prisma;

const money = (v: Prisma.Decimal | number | null | undefined) => Math.round(Number(v ?? 0) * 100) / 100;
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** The open cash drawer, if any. Payments taken while it's open are counted in it. */
export async function openSessionId(client: Client, quadraId: string) {
  const session = await client.cashSession.findFirst({ where: { quadraId, closedAt: null }, select: { id: true } });
  return session?.id ?? null;
}

async function totals(sessionId: string) {
  const [session, byMethod, movements] = await Promise.all([
    prisma.cashSession.findUniqueOrThrow({ where: { id: sessionId } }),
    prisma.payment.groupBy({ by: ["method"], where: { cashSessionId: sessionId, voidedAt: null }, _sum: { amount: true } }),
    prisma.cashMovement.findMany({ where: { sessionId }, orderBy: { createdAt: "asc" } }),
  ]);
  const cashIn = money(byMethod.find((m) => m.method === "DINHEIRO")?._sum.amount);
  const supply = money(movements.filter((m) => m.type === "SUPRIMENTO").reduce((s, m) => s + Number(m.amount), 0));
  const withdrawals = money(movements.filter((m) => m.type === "SANGRIA").reduce((s, m) => s + Number(m.amount), 0));
  const expectedCash = money(Number(session.openingAmount) + cashIn + supply - withdrawals);
  return {
    session,
    byMethod: byMethod.map((m) => ({ method: m.method, total: money(m._sum.amount) })),
    totalReceived: money(byMethod.reduce((s, m) => s + Number(m._sum.amount ?? 0), 0)),
    cashIn,
    supply,
    withdrawals,
    expectedCash,
    movements,
  };
}

export const cashService = {
  async current(quadraId: string) {
    const id = await openSessionId(prisma, quadraId);
    return id ? totals(id) : null;
  },

  async open(actor: Actor, openingAmount: number) {
    try {
      const session = await prisma.cashSession.create({
        data: { quadraId: actor.quadraId, openingAmount, openedBy: actor.userName },
      });
      await auditService.record(actor, { action: "cash.open", entity: "cash", entityId: session.id, summary: `Abriu o caixa com ${fmtMoney(openingAmount)} de troco` });
      return session;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictError("Já existe um caixa aberto");
      }
      throw err;
    }
  },

  async move(actor: Actor, input: { type: CashMovementType; amount: number; reason: string }) {
    const id = await openSessionId(prisma, actor.quadraId);
    if (!id) throw new AppError("Abra o caixa primeiro");
    if (input.type === "SANGRIA") {
      const t = await totals(id);
      if (input.amount > t.expectedCash + 0.001) throw new AppError(`Só há ${fmtMoney(t.expectedCash)} em dinheiro no caixa`);
    }
    const movement = await prisma.cashMovement.create({
      data: { sessionId: id, type: input.type, amount: input.amount, reason: input.reason, userName: actor.userName },
    });
    await auditService.record(actor, {
      action: input.type === "SANGRIA" ? "cash.withdraw" : "cash.supply",
      entity: "cash",
      entityId: id,
      summary: `${input.type === "SANGRIA" ? "Retirou" : "Colocou"} ${fmtMoney(input.amount)} ${input.type === "SANGRIA" ? "do" : "no"} caixa: ${input.reason}`,
    });
    return movement;
  },

  /** Closes the drawer with the counted cash and keeps the difference on record. */
  async close(actor: Actor, input: { countedAmount: number; notes?: string }) {
    const id = await openSessionId(prisma, actor.quadraId);
    if (!id) throw new AppError("Não há caixa aberto");
    const t = await totals(id);
    const diff = money(input.countedAmount - t.expectedCash);
    const closed = await prisma.cashSession.update({
      where: { id },
      data: { closedAt: new Date(), closedBy: actor.userName, expectedAmount: t.expectedCash, countedAmount: input.countedAmount, notes: input.notes || null },
    });
    await auditService.record(actor, {
      action: "cash.close",
      entity: "cash",
      entityId: id,
      summary: `Fechou o caixa: esperado ${fmtMoney(t.expectedCash)}, contado ${fmtMoney(input.countedAmount)}${diff === 0 ? "" : diff > 0 ? ` (sobra de ${fmtMoney(diff)})` : ` (falta de ${fmtMoney(-diff)})`}`,
    });
    return { ...closed, difference: diff };
  },

  async history(quadraId: string) {
    const sessions = await prisma.cashSession.findMany({ where: { quadraId, closedAt: { not: null } }, orderBy: { openedAt: "desc" }, take: 30 });
    return sessions.map((s) => ({ ...s, difference: money(Number(s.countedAmount) - Number(s.expectedAmount)) }));
  },

  async get(quadraId: string, id: string) {
    const s = await prisma.cashSession.findFirst({ where: { id, quadraId } });
    if (!s) throw new NotFoundError("Caixa não encontrado");
    return totals(id);
  },
};
