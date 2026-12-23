import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { addMinutes, overlaps, toBrazilDateTime } from "../../domain/time";
import { logger } from "../../infrastructure/logging/logger";
import { Actor, auditService } from "./auditService";
import { customerService } from "./customerService";

const log = logger.child({ component: "subscriptionService" });

const CYCLE_DAYS = 30;
const EXTEND_HORIZON_DAYS = 60;

const ACTIVE_BOOKING_STATUSES = ["CONFIRMADA", "PENDENTE_PAGAMENTO"] as const;

interface CreateSubscriptionInput {
  weekday: number;
  startTime: string;
  customerName: string;
  customerPhone: string;
}

function todayBrazil(): Date {
  const brazilNow = new Date(Date.now() - 3 * 60 * 60 * 1000);
  return new Date(brazilNow.toISOString().slice(0, 10));
}

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function dateToIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function occurrenceDatesInWindow(weekday: number, from: Date, windowDays: number) {
  const dates: Date[] = [];
  for (let i = 0; i < windowDays; i++) {
    const candidate = addDays(from, i);
    if (candidate.getUTCDay() === weekday) dates.push(candidate);
  }
  return dates;
}

type OccurrenceOutcome = "created" | "booking_conflict" | "blocked";

/**
 * Creates one mensalista occurrence with the same guarantees as a public
 * booking: the conflict check and the insert run in one Serializable
 * transaction, and court blocks are respected.
 */
async function createOccurrence(
  sub: { id: string; courtId: string; startTime: string; endTime: string; customerName: string; customerPhone: string; customerId: string | null; pricePerOccurrence: Prisma.Decimal },
  date: Date,
): Promise<OccurrenceOutcome> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const blocks = await tx.courtBlock.findMany({ where: { courtId: sub.courtId, date } });
        const blocked = blocks.some(
          (b) => !b.startTime || !b.endTime || overlaps(sub.startTime, sub.endTime, b.startTime, b.endTime),
        );
        if (blocked) return "blocked" as const;

        const existing = await tx.booking.findMany({
          where: { courtId: sub.courtId, date, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
        });
        if (existing.some((b) => overlaps(sub.startTime, sub.endTime, b.startTime, b.endTime))) {
          return "booking_conflict" as const;
        }

        await tx.booking.create({
          data: {
            courtId: sub.courtId,
            date,
            startTime: sub.startTime,
            endTime: sub.endTime,
            customerName: sub.customerName,
            customerPhone: sub.customerPhone,
            totalPrice: sub.pricePerOccurrence,
            status: "CONFIRMADA",
            subscriptionId: sub.id,
            customerId: sub.customerId,
          },
        });
        return "created" as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
      return "booking_conflict";
    }
    throw err;
  }
}

async function findQuadraBySlug(slug: string) {
  const quadra = await prisma.quadra.findUnique({ where: { slug } });
  if (!quadra || !quadra.active) {
    throw new NotFoundError("Estabelecimento não encontrado");
  }
  return quadra;
}

async function findActiveCourt(quadraId: string, courtId: string) {
  const court = await prisma.court.findFirst({ where: { id: courtId, quadraId, active: true } });
  if (!court) {
    throw new NotFoundError("Quadra não encontrada");
  }
  if (!court.mensalistaHourlyRate) {
    throw new AppError("Essa quadra não oferece assinatura mensalista");
  }
  return court;
}

async function computeQuote(courtId: string, weekday: number, startTime: string) {
  const court = await prisma.court.findUnique({ where: { id: courtId } });
  if (!court || !court.mensalistaHourlyRate) {
    throw new AppError("Essa quadra não oferece assinatura mensalista");
  }

  const hours = await prisma.courtHours.findUnique({ where: { courtId_weekday: { courtId, weekday } } });
  if (!hours || hours.closed) {
    throw new AppError("Quadra fechada nesse dia da semana");
  }

  const endTime = addMinutes(startTime, court.slotMinutes);
  if (startTime < hours.openTime || endTime <= startTime || endTime > hours.closeTime) {
    throw new AppError("Fora do horário de funcionamento da quadra");
  }

  const today = todayBrazil();
  const now = new Date();
  let dates = occurrenceDatesInWindow(weekday, today, CYCLE_DAYS);
  dates = dates.filter((d) => {
    if (dateToIso(d) !== dateToIso(today)) return true;
    const startsAt = toBrazilDateTime(dateToIso(d), startTime);
    return startsAt > now;
  });

  if (dates.length === 0) {
    throw new AppError("Não há ocorrências futuras para esse dia da semana");
  }

  const fullDayBlocks = await prisma.courtBlock.findMany({
    where: { courtId, date: { in: dates }, startTime: null },
  });
  const partialBlocks = await prisma.courtBlock.findMany({
    where: { courtId, date: { in: dates }, startTime: { not: null } },
  });
  const existingBookings = await prisma.booking.findMany({
    where: { courtId, date: { in: dates }, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
  });

  for (const date of dates) {
    const iso = dateToIso(date);
    if (fullDayBlocks.some((b) => dateToIso(b.date) === iso)) {
      throw new AppError(`A quadra está indisponível em ${iso.split("-").reverse().join("/")}`);
    }
    const blockConflict = partialBlocks.some(
      (b) => dateToIso(b.date) === iso && overlaps(startTime, endTime, b.startTime!, b.endTime!),
    );
    if (blockConflict) {
      throw new AppError(`Horário indisponível em ${iso.split("-").reverse().join("/")}`);
    }
    const bookingConflict = existingBookings.some(
      (b) => dateToIso(b.date) === iso && overlaps(startTime, endTime, b.startTime, b.endTime),
    );
    if (bookingConflict) {
      throw new AppError(`Horário já reservado em ${iso.split("-").reverse().join("/")}`);
    }
  }

  const pricePerOccurrence = Number(court.mensalistaHourlyRate);
  const totalPrice = Math.round(pricePerOccurrence * dates.length * 100) / 100;

  return { court, hours, endTime, dates, pricePerOccurrence, totalPrice };
}

export const subscriptionService = {
  async quote(quadraSlug: string, courtId: string, weekday: number, startTime: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    await findActiveCourt(quadra.id, courtId);
    const { dates, endTime, pricePerOccurrence, totalPrice } = await computeQuote(courtId, weekday, startTime);
    return {
      dates: dates.map(dateToIso),
      endTime,
      pricePerOccurrence,
      totalPrice,
    };
  },

  async hoursForWeekday(quadraSlug: string, courtId: string, weekday: number) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const court = await findActiveCourt(quadra.id, courtId);
    const hours = await prisma.courtHours.findUnique({ where: { courtId_weekday: { courtId, weekday } } });
    if (!hours || hours.closed) {
      return { open: false as const };
    }
    return {
      open: true as const,
      openTime: hours.openTime,
      closeTime: hours.closeTime,
      slotMinutes: court.slotMinutes,
      pricePerOccurrence: Number(court.mensalistaHourlyRate),
    };
  },

  async create(quadraSlug: string, courtId: string, input: CreateSubscriptionInput) {
    const quadra = await findQuadraBySlug(quadraSlug);
    await findActiveCourt(quadra.id, courtId);

    const { dates, endTime, pricePerOccurrence, totalPrice } = await computeQuote(
      courtId,
      input.weekday,
      input.startTime,
    );

    let subscription;
    try {
      subscription = await prisma.$transaction(
        async (tx) => {
          for (const date of dates) {
            const fullDayBlock = await tx.courtBlock.findFirst({ where: { courtId, date, startTime: null } });
            if (fullDayBlock) {
              throw new AppError("Quadra indisponível em uma das datas do ciclo");
            }
            const partialBlocks = await tx.courtBlock.findMany({
              where: { courtId, date, startTime: { not: null } },
            });
            const blockConflict = partialBlocks.some((b) =>
              overlaps(input.startTime, endTime, b.startTime!, b.endTime!),
            );
            if (blockConflict) {
              throw new AppError("Horário indisponível em uma das datas do ciclo");
            }
            const existing = await tx.booking.findMany({
              where: { courtId, date, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
            });
            const conflict = existing.some((b) => overlaps(input.startTime, endTime, b.startTime, b.endTime));
            if (conflict) {
              throw new ConflictError("Um dos horários do ciclo acabou de ser reservado. Tente novamente.");
            }
          }

          const customerId = await customerService.linkByPhone(tx, quadra.id, input.customerName, input.customerPhone);

          const created = await tx.subscription.create({
            data: {
              courtId,
              customerId,
              customerName: input.customerName,
              customerPhone: input.customerPhone,
              weekday: input.weekday,
              startTime: input.startTime,
              endTime,
              pricePerOccurrence,
              status: "ATIVA",
              cycleStartDate: dates[0],
            },
          });

          await tx.booking.createMany({
            data: dates.map((date) => ({
              courtId,
              date,
              startTime: input.startTime,
              endTime,
              customerName: input.customerName,
              customerPhone: input.customerPhone,
              totalPrice: pricePerOccurrence,
              status: "CONFIRMADA",
              subscriptionId: created.id,
              customerId,
            })),
          });

          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictError("Um dos horários do ciclo acabou de ser reservado. Tente novamente.");
      }
      throw err;
    }

    return { ...subscription, dates: dates.map(dateToIso), totalPrice };
  },

  // Legacy: subscriptions created while online Pix payment was enabled may
  // still be AGUARDANDO_PAGAMENTO. They're released once their hold expires.
  async cancelPayment(subscriptionId: string) {
    await prisma.$transaction([
      prisma.booking.updateMany({
        where: { subscriptionId, status: "PENDENTE_PAGAMENTO" },
        data: { status: "CANCELADA" },
      }),
      prisma.subscription.update({ where: { id: subscriptionId }, data: { status: "CANCELADA" } }),
    ]);
  },

  async getByToken(quadraSlug: string, subscriptionId: string, token: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const subscription = await prisma.subscription.findFirst({
      where: { id: subscriptionId, cancelToken: token, court: { quadraId: quadra.id } },
      include: { court: { select: { name: true } } },
    });
    if (!subscription) {
      throw new NotFoundError("Assinatura não encontrada");
    }
    return subscription;
  },

  async cancelByToken(quadraSlug: string, subscriptionId: string, token: string) {
    const subscription = await this.getByToken(quadraSlug, subscriptionId, token);
    if (subscription.status === "CANCELADA") {
      throw new AppError("Essa assinatura já está cancelada");
    }
    return this.cancelSubscription(subscription.id);
  },

  async cancelSubscription(subscriptionId: string) {
    const today = todayBrazil();
    await prisma.$transaction([
      prisma.subscription.update({ where: { id: subscriptionId }, data: { status: "CANCELADA" } }),
      prisma.booking.updateMany({
        where: {
          subscriptionId,
          date: { gte: today },
          status: { in: [...ACTIVE_BOOKING_STATUSES] },
        },
        data: { status: "CANCELADA" },
      }),
    ]);
    return prisma.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
  },

  async adminList(quadraId: string, courtId: string) {
    const court = await prisma.court.findFirst({ where: { id: courtId, quadraId } });
    if (!court) {
      throw new NotFoundError("Quadra não encontrada");
    }
    return prisma.subscription.findMany({
      where: { courtId, status: { in: ["ATIVA", "AGUARDANDO_PAGAMENTO"] } },
      // Admin cancels by subscription id (adminCancel below), never needs the
      // customer-facing cancelToken — trimmed to what the dashboard renders.
      select: {
        id: true,
        courtId: true,
        customerName: true,
        customerPhone: true,
        weekday: true,
        startTime: true,
        endTime: true,
        status: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async adminCancel(actor: Actor, courtId: string, subscriptionId: string) {
    const court = await prisma.court.findFirst({ where: { id: courtId, quadraId: actor.quadraId } });
    if (!court) {
      throw new NotFoundError("Quadra não encontrada");
    }
    const subscription = await prisma.subscription.findFirst({ where: { id: subscriptionId, courtId } });
    if (!subscription) {
      throw new NotFoundError("Assinatura não encontrada");
    }
    const result = await this.cancelSubscription(subscriptionId);
    await auditService.record(actor, {
      action: "subscription.cancel",
      entity: "subscription",
      entityId: subscriptionId,
      summary: `Cancelou o horário fixo de ${subscription.customerName} em ${court.name}`,
    });
    return result;
  },

  async extendOccurrences() {
    const today = todayBrazil();
    const active = await prisma.subscription.findMany({ where: { status: "ATIVA" } });

    for (const sub of active) {
      const neededDates = occurrenceDatesInWindow(sub.weekday, today, EXTEND_HORIZON_DAYS);
      if (neededDates.length === 0) continue;

      const existing = await prisma.booking.findMany({
        where: { subscriptionId: sub.id, date: { in: neededDates } },
        select: { date: true },
      });
      const existingIso = new Set(existing.map((b) => dateToIso(b.date)));
      const missing = neededDates.filter((d) => !existingIso.has(dateToIso(d)));
      if (missing.length === 0) continue;

      for (const date of missing) {
        const outcome = await createOccurrence(sub, date);
        if (outcome !== "created") {
          log.warn(
            { subscriptionId: sub.id, courtId: sub.courtId, date: dateToIso(date), reason: outcome },
            "Ocorrência de mensalista não criada: horário ocupado",
          );
        }
      }
    }
  },

  async expireStaleHolds() {
    const stale = await prisma.subscription.findMany({
      where: { status: "AGUARDANDO_PAGAMENTO", holdExpiresAt: { lt: new Date() } },
    });
    for (const sub of stale) {
      await this.cancelPayment(sub.id);
    }
  },
};
