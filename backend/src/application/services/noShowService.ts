import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, NotFoundError } from "../../domain/errors";
import { normalizePhone } from "../../domain/phone";
import { brazilTodayIso, addDaysIso, toBrazilDateTime } from "../../domain/time";
import { Actor, auditService } from "./auditService";

/** No-shows older than this don't count towards the deposit rule. */
export const NO_SHOW_WINDOW_DAYS = 90;
/** How long a player who must pay a deposit has to pay it at the arena. */
const DEPOSIT_HOLD_HOURS = 2;

const money = (v: number) => Math.round(v * 100) / 100;
const fmtDate = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

function windowStart() {
  return new Date(addDaysIso(brazilTodayIso(), -NO_SHOW_WINDOW_DAYS));
}

async function findBooking(actor: Actor, bookingId: string) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, court: { quadraId: actor.quadraId } },
    include: { court: { select: { name: true } } },
  });
  if (!booking) throw new NotFoundError("Reserva não encontrada");
  return booking;
}

export const noShowService = {
  /** No-shows per customer in the last 90 days. */
  async countsFor(customerIds: string[]) {
    if (customerIds.length === 0) return new Map<string, number>();
    const rows = await prisma.booking.groupBy({
      by: ["customerId"],
      where: { customerId: { in: customerIds }, noShowAt: { not: null }, date: { gte: windowStart() } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.customerId!, r._count._all]));
  },

  /**
   * The deposit an online booking needs, or null. Only players who reached the
   * arena's no-show limit pay one; they pay it at the arena (there is no online
   * payment), and the slot is released if it isn't paid in time.
   */
  async depositFor(
    quadra: { id: string; noShowDepositAfter: number | null; noShowDepositPercent: number },
    phone: string,
    totalPrice: number,
    startsAt: Date,
  ) {
    if (!quadra.noShowDepositAfter) return null;
    const normalized = normalizePhone(phone);
    if (!normalized) return null;
    const customer = await prisma.customer.findUnique({
      where: { quadraId_phone: { quadraId: quadra.id, phone: normalized } },
      select: { id: true },
    });
    if (!customer) return null;
    const count = (await this.countsFor([customer.id])).get(customer.id) ?? 0;
    if (count < quadra.noShowDepositAfter) return null;

    const amount = money((totalPrice * quadra.noShowDepositPercent) / 100);
    if (amount <= 0) return null;
    const holdMs = Math.min(Date.now() + DEPOSIT_HOLD_HOURS * 3600_000, startsAt.getTime());
    return { amount, holdExpiresAt: new Date(holdMs) };
  },

  async mark(actor: Actor, bookingId: string) {
    const booking = await findBooking(actor, bookingId);
    if (booking.status !== "CONFIRMADA") throw new AppError("Só dá para marcar falta em reservas confirmadas");
    if (booking.noShowAt) throw new AppError("A falta já foi marcada");
    if (toBrazilDateTime(booking.date.toISOString().slice(0, 10), booking.startTime) > new Date()) {
      throw new AppError("O jogo ainda não começou");
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({ where: { id: bookingId }, data: { noShowAt: new Date(), noShowBy: actor.userName } });
      await auditService.record(
        actor,
        {
          action: "booking.no_show",
          entity: "booking",
          entityId: bookingId,
          summary: `Marcou falta de ${booking.customerName}, ${booking.court.name} ${fmtDate(booking.date)} ${booking.startTime}`,
        },
        tx,
      );
      return updated;
    });
  },

  async unmark(actor: Actor, bookingId: string) {
    const booking = await findBooking(actor, bookingId);
    if (!booking.noShowAt) throw new AppError("Essa reserva não tem falta marcada");
    return prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({ where: { id: bookingId }, data: { noShowAt: null, noShowBy: null } });
      await auditService.record(
        actor,
        {
          action: "booking.no_show_undo",
          entity: "booking",
          entityId: bookingId,
          summary: `Desfez a falta de ${booking.customerName}, ${booking.court.name} ${fmtDate(booking.date)} ${booking.startTime}`,
        },
        tx,
      );
      return updated;
    });
  },

  /** Confirms a booking that was waiting for a deposit, without the deposit. */
  async waiveDeposit(actor: Actor, bookingId: string) {
    const booking = await findBooking(actor, bookingId);
    if (booking.status !== "PENDENTE_PAGAMENTO" || !booking.holdExpiresAt) {
      throw new AppError("Essa reserva não está aguardando sinal");
    }
    if (booking.holdExpiresAt < new Date()) throw new AppError("O prazo do sinal já acabou e o horário foi liberado");
    return prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({ where: { id: bookingId }, data: { status: "CONFIRMADA", holdExpiresAt: null } });
      await auditService.record(
        actor,
        {
          action: "booking.deposit_waived",
          entity: "booking",
          entityId: bookingId,
          summary: `Confirmou sem sinal a reserva de ${booking.customerName}, ${booking.court.name} ${fmtDate(booking.date)} ${booking.startTime}`,
        },
        tx,
      );
      return updated;
    });
  },

  /** Called inside the payment transaction: a paid deposit confirms the booking. */
  async confirmIfDepositPaid(tx: Prisma.TransactionClient, bookingId: string) {
    const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
    if (booking.status !== "PENDENTE_PAGAMENTO") return;
    const agg = await tx.payment.aggregate({ where: { bookingId, voidedAt: null }, _sum: { amount: true } });
    if (Number(agg._sum.amount ?? 0) + 0.001 >= Number(booking.depositAmount ?? 0)) {
      await tx.booking.update({ where: { id: bookingId }, data: { status: "CONFIRMADA", holdExpiresAt: null } });
    }
  },
};
