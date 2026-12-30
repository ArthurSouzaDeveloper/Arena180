import { onlineBookingPaused } from "../../domain/billing";
import { PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { addMinutes, brazilTodayIso, overlaps, toBrazilDateTime } from "../../domain/time";
import { logger } from "../../infrastructure/logging/logger";
import { Actor, auditService } from "./auditService";
import { customerService } from "./customerService";
import { openSessionId } from "./cashService";
import { METHOD_LABELS, paidByBooking } from "./financeService";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";

const log = logger.child({ component: "subscriptionService" });

const CYCLE_DAYS = 30;
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const money = (v: number) => Math.round(v * 100) / 100;
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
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

async function computeQuote(
  courtId: string,
  weekday: number,
  startTime: string,
  opts: { from?: Date; price?: number } = {},
) {
  const court = await prisma.court.findUnique({ where: { id: courtId } });
  // Staff may set up a mensalista on any court; the public page only on courts with a mensalista price.
  if (!court || (!court.mensalistaHourlyRate && opts.price === undefined)) {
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

  const today = opts.from && opts.from > todayBrazil() ? opts.from : todayBrazil();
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

  const pricePerOccurrence = opts.price ?? Number(court.mensalistaHourlyRate);
  const totalPrice = Math.round(pricePerOccurrence * dates.length * 100) / 100;

  return { court, hours, endTime, dates, pricePerOccurrence, totalPrice };
}

interface InsertSubscriptionParams {
  quadraId: string;
  courtId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  dates: Date[];
  pricePerOccurrence: number;
  /** privacyAccepted: the person ticked the privacy notice on the public page. */
  customer: { id?: string; name: string; phone: string; privacyAccepted?: boolean };
}

/** Creates the subscription and its first cycle of games, all or nothing, re-checking every date. */
async function insertSubscription(p: InsertSubscriptionParams) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        for (const date of p.dates) {
          const label = dateToIso(date).split("-").reverse().join("/");
          const blocks = await tx.courtBlock.findMany({ where: { courtId: p.courtId, date } });
          if (blocks.some((b) => !b.startTime || !b.endTime || overlaps(p.startTime, p.endTime, b.startTime, b.endTime))) {
            throw new AppError(`Quadra indisponível em ${label}`);
          }
          const existing = await tx.booking.findMany({
            where: { courtId: p.courtId, date, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
          });
          if (existing.some((b) => overlaps(p.startTime, p.endTime, b.startTime, b.endTime))) {
            throw new ConflictError(`O horário já está reservado em ${label}`);
          }
        }

        const customerId = p.customer.id ?? (await customerService.linkByPhone(tx, p.quadraId, p.customer.name, p.customer.phone, { privacyAccepted: p.customer.privacyAccepted }));

        const created = await tx.subscription.create({
          data: {
            courtId: p.courtId,
            customerId,
            customerName: p.customer.name,
            customerPhone: p.customer.phone,
            weekday: p.weekday,
            startTime: p.startTime,
            endTime: p.endTime,
            pricePerOccurrence: p.pricePerOccurrence,
            status: "ATIVA",
            cycleStartDate: p.dates[0],
          },
        });

        await tx.booking.createMany({
          data: p.dates.map((date) => ({
            courtId: p.courtId,
            date,
            startTime: p.startTime,
            endTime: p.endTime,
            customerName: p.customer.name,
            customerPhone: p.customer.phone,
            totalPrice: p.pricePerOccurrence,
            status: "CONFIRMADA" as const,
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
    if (!isValidPhone(normalizePhone(input.customerPhone))) throw new AppError(PHONE_ERROR);
    const quadra = await findQuadraBySlug(quadraSlug);
    await findActiveCourt(quadra.id, courtId);

    if (onlineBookingPaused(quadra, brazilTodayIso())) {
      throw new AppError("As reservas online desta arena estão pausadas. Fale direto com a arena.", 403);
    }

    const { dates, endTime, pricePerOccurrence, totalPrice } = await computeQuote(
      courtId,
      input.weekday,
      input.startTime,
    );

    const subscription = await insertSubscription({
      quadraId: quadra.id,
      courtId,
      weekday: input.weekday,
      startTime: input.startTime,
      endTime,
      dates,
      pricePerOccurrence,
      customer: { name: input.customerName, phone: input.customerPhone, privacyAccepted: true },
    });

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

  async adminCancelById(actor: Actor, subscriptionId: string) {
    const sub = await prisma.subscription.findFirst({ where: { id: subscriptionId, court: { quadraId: actor.quadraId } } });
    if (!sub) throw new NotFoundError("Mensalista não encontrado");
    if (sub.status === "CANCELADA") throw new AppError("Esse horário fixo já está cancelado");
    return this.adminCancel(actor, sub.courtId, sub.id);
  },

  /** Every active mensalista of the arena, with what they owe in the given month (YYYY-MM). */
  async overview(quadraId: string, month: string) {
    const from = new Date(`${month}-01`);
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
    const today = todayBrazil();
    const subs = await prisma.subscription.findMany({
      where: { court: { quadraId }, status: "ATIVA" },
      include: { court: { select: { name: true } } },
      orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
    });
    const bookings = await prisma.booking.findMany({
      where: { subscriptionId: { in: subs.map((s) => s.id) }, status: "CONFIRMADA", date: { gte: from, lte: to } },
      select: { id: true, subscriptionId: true, date: true, totalPrice: true, noShowAt: true },
    });
    const next = await prisma.booking.groupBy({
      by: ["subscriptionId"],
      where: { subscriptionId: { in: subs.map((s) => s.id) }, status: "CONFIRMADA", date: { gte: today } },
      _min: { date: true },
    });
    const nextBySub = new Map(next.map((n) => [n.subscriptionId, n._min.date]));
    const paid = await paidByBooking(bookings.map((b) => b.id));

    const rows = subs.map((sub) => {
      const mine = bookings.filter((b) => b.subscriptionId === sub.id);
      const total = money(mine.reduce((acc, b) => acc + Number(b.totalPrice), 0));
      const paidAmount = money(mine.reduce((acc, b) => acc + (paid.get(b.id) ?? 0), 0));
      return {
        id: sub.id,
        courtId: sub.courtId,
        courtName: sub.court.name,
        customerId: sub.customerId,
        customerName: sub.customerName,
        customerPhone: sub.customerPhone,
        weekday: sub.weekday,
        startTime: sub.startTime,
        endTime: sub.endTime,
        pricePerOccurrence: Number(sub.pricePerOccurrence),
        createdAt: sub.createdAt,
        games: mine.length,
        noShows: mine.filter((b) => b.noShowAt).length,
        total,
        paid: paidAmount,
        remaining: money(total - paidAmount),
        nextDate: nextBySub.get(sub.id) ? dateToIso(nextBySub.get(sub.id)!) : null,
      };
    });
    return {
      month,
      subscriptions: rows,
      totals: {
        active: rows.length,
        expected: money(rows.reduce((a, r) => a + r.total, 0)),
        paid: money(rows.reduce((a, r) => a + r.paid, 0)),
        remaining: money(rows.reduce((a, r) => a + r.remaining, 0)),
      },
    };
  },

  /** A fixed weekly game set up by staff. */
  async adminCreate(
    actor: Actor,
    opts: { canSetPrice: boolean },
    input: {
      courtId: string;
      weekday: number;
      startTime: string;
      startDate?: string;
      customerId?: string;
      customerName?: string;
      customerPhone?: string;
      price?: number;
    },
  ) {
    const court = await prisma.court.findFirst({ where: { id: input.courtId, quadraId: actor.quadraId, archivedAt: null, active: true } });
    if (!court) throw new NotFoundError("Quadra não encontrada");

    let customer: { id?: string; name: string; phone: string };
    if (input.customerId) {
      const found = await prisma.customer.findFirst({ where: { id: input.customerId, quadraId: actor.quadraId, anonymizedAt: null } });
      if (!found) throw new NotFoundError("Cliente não encontrado");
      customer = { id: found.id, name: found.name, phone: found.phone ?? "" };
    } else {
      const name = input.customerName?.trim();
      if (!name || name.length < 2) throw new AppError("Informe o nome do cliente");
      const phone = normalizePhone(input.customerPhone);
      if (!phone) throw new AppError("Informe o telefone do mensalista com DDD");
      if (!isValidPhone(phone)) throw new AppError(PHONE_ERROR);
      customer = { name, phone };
    }

    const defaultPrice = Number(court.mensalistaHourlyRate ?? court.hourlyRate);
    const price = opts.canSetPrice && input.price !== undefined ? input.price : defaultPrice;
    const from = input.startDate ? new Date(input.startDate) : undefined;
    const { dates, endTime } = await computeQuote(court.id, input.weekday, input.startTime, { from, price });

    const subscription = await insertSubscription({
      quadraId: actor.quadraId,
      courtId: court.id,
      weekday: input.weekday,
      startTime: input.startTime,
      endTime,
      dates,
      pricePerOccurrence: price,
      customer,
    });
    await auditService.record(actor, {
      action: "subscription.create",
      entity: "subscription",
      entityId: subscription.id,
      summary: `Cadastrou ${customer.name} como mensalista em ${court.name}, ${WEEKDAYS[input.weekday]} às ${input.startTime}`,
    });
    return { ...subscription, dates: dates.map(dateToIso) };
  },

  /** Changes the price per game. Games already paid, even partly, keep their old price. */
  async updatePrice(actor: Actor, subscriptionId: string, price: number) {
    const sub = await prisma.subscription.findFirst({
      where: { id: subscriptionId, court: { quadraId: actor.quadraId } },
      include: { court: { select: { name: true } } },
    });
    if (!sub) throw new NotFoundError("Mensalista não encontrado");
    if (sub.status !== "ATIVA") throw new AppError("Esse horário fixo não está ativo");
    return prisma.$transaction(async (tx) => {
      const updated = await tx.subscription.update({ where: { id: sub.id }, data: { pricePerOccurrence: price } });
      const changed = await tx.booking.updateMany({
        where: { subscriptionId: sub.id, status: "CONFIRMADA", date: { gte: todayBrazil() }, payments: { none: { voidedAt: null } } },
        data: { totalPrice: price },
      });
      await auditService.record(
        actor,
        {
          action: "subscription.price",
          entity: "subscription",
          entityId: sub.id,
          summary: `Mudou o valor por jogo de ${sub.customerName} de ${fmtMoney(Number(sub.pricePerOccurrence))} para ${fmtMoney(price)}`,
        },
        tx,
      );
      return { ...updated, bookingsUpdated: changed.count };
    });
  },

  /** Receives everything still owed for one month in one go, one payment per game. */
  async receiveMonth(actor: Actor, subscriptionId: string, input: { month: string; method: PaymentMethod }) {
    const sub = await prisma.subscription.findFirst({ where: { id: subscriptionId, court: { quadraId: actor.quadraId } } });
    if (!sub) throw new NotFoundError("Mensalista não encontrado");
    const from = new Date(`${input.month}-01`);
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
    try {
      return await prisma.$transaction(
        async (tx) => {
          const games = await tx.booking.findMany({
            where: { subscriptionId: sub.id, status: "CONFIRMADA", date: { gte: from, lte: to } },
            select: { id: true, totalPrice: true, payments: { where: { voidedAt: null }, select: { amount: true } } },
          });
          const cashSessionId = await openSessionId(tx, actor.quadraId);
          let total = 0;
          for (const g of games) {
            const remaining = money(Number(g.totalPrice) - g.payments.reduce((a, p) => a + Number(p.amount), 0));
            if (remaining <= 0) continue;
            total = money(total + remaining);
            await tx.payment.create({
              data: {
                quadraId: actor.quadraId,
                bookingId: g.id,
                amount: remaining,
                method: input.method,
                notes: `Mensalidade ${input.month.split("-").reverse().join("/")}`,
                cashSessionId,
                receivedById: actor.userId,
                receivedBy: actor.userName,
              },
            });
          }
          if (total === 0) throw new AppError("Esse mês já está pago");
          await auditService.record(
            actor,
            {
              action: "payment.create",
              entity: "subscription",
              entityId: sub.id,
              summary: `Recebeu ${fmtMoney(total)} (${METHOD_LABELS[input.method]}) da mensalidade de ${sub.customerName}, ${input.month.split("-").reverse().join("/")}`,
            },
            tx,
          );
          return { received: total };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictError("Outro pagamento foi registrado ao mesmo tempo. Confira e tente de novo.");
      }
      throw err;
    }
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
