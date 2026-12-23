import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { AppError, NotFoundError } from "../../domain/errors";
import { addMonthsIso, billingState } from "../../domain/billing";
import { addDaysIso, brazilTodayIso } from "../../domain/time";

const BILLING_SELECT = { id: true, name: true, monthlyFee: true, trialEndsAt: true, paidUntil: true } as const;
const day = (d: Date) => d.toISOString().slice(0, 10);

export const billingService = {
  /** The arena's own view: its status, fee, how to pay and what was paid. */
  async forArena(quadraId: string) {
    const quadra = await prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: BILLING_SELECT });
    const payments = await prisma.saasPayment.findMany({ where: { quadraId }, orderBy: { createdAt: "desc" }, take: 24 });
    return {
      ...billingState(quadra, brazilTodayIso()),
      paymentInstructions: env.saasPaymentInstructions || null,
      payments: payments.map((p) => ({ id: p.id, amount: p.amount, months: p.months, coversFrom: day(p.coversFrom), coversUntil: day(p.coversUntil), createdAt: p.createdAt })),
    };
  },

  async setFee(quadraId: string, monthlyFee: number) {
    const found = await prisma.quadra.findUnique({ where: { id: quadraId }, select: { id: true } });
    if (!found) throw new NotFoundError("Arena não encontrada");
    await prisma.quadra.update({ where: { id: quadraId }, data: { monthlyFee: new Prisma.Decimal(monthlyFee) } });
    return this.forArena(quadraId);
  },

  /**
   * Records a payment and moves the paid period forward. A payment made
   * before the due date continues from it; a late one starts today, so the
   * days the arena was overdue are not charged retroactively.
   */
  async registerPayment(quadraId: string, actorId: string, input: { months: number; amount: number; note?: string }) {
    if (input.months < 1 || input.months > 12) throw new AppError("Informe de 1 a 12 meses");
    return prisma.$transaction(
      async (tx) => {
        const quadra = await tx.quadra.findUnique({ where: { id: quadraId }, select: BILLING_SELECT });
        if (!quadra) throw new NotFoundError("Arena não encontrada");
        const today = brazilTodayIso();
        const state = billingState(quadra, today);
        const from = state.dueDate && state.dueDate >= today ? addDaysIso(state.dueDate, 1) : today;
        const until = addDaysIso(addMonthsIso(from, input.months), -1);
        await tx.saasPayment.create({
          data: { quadraId, amount: new Prisma.Decimal(input.amount), months: input.months, coversFrom: new Date(from), coversUntil: new Date(until), note: input.note?.trim() || null, createdById: actorId },
        });
        await tx.quadra.update({ where: { id: quadraId }, data: { paidUntil: new Date(until) } });
        return { coversFrom: from, coversUntil: until };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  stateOf(q: { monthlyFee: Prisma.Decimal; trialEndsAt: Date | null; paidUntil: Date | null }) {
    return billingState(q, brazilTodayIso());
  },
};
