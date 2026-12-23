import { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { addMinutes, overlaps, toBrazilDateTime } from "../../domain/time";
import { normalizePhone } from "../../domain/phone";
import { Actor, auditService } from "./auditService";
import { customerService } from "./customerService";

const CANCEL_MIN_HOURS_BEFORE = 24;

interface CreateBookingInput {
  date: string;
  startTime: string;
  withExtraBlock?: boolean;
  customerName: string;
  customerPhone: string;
}

// PENDENTE_PAGAMENTO only exists on bookings created while online Pix payment
// was enabled. New bookings are always CONFIRMADA, but legacy holds still
// occupy their slot until expireStaleHolds cancels them.
const ACTIVE_BOOKING_STATUSES: BookingStatus[] = ["CONFIRMADA", "PENDENTE_PAGAMENTO"];

// Admin listings never need cancelToken (a customer-facing capability token)
// or the raw pixPaymentId — trims the response to what the dashboard renders.
const BOOKING_ADMIN_SELECT = {
  id: true,
  courtId: true,
  date: true,
  startTime: true,
  endTime: true,
  customerName: true,
  customerPhone: true,
  totalPrice: true,
  status: true,
  depositAmount: true,
  paymentMode: true,
  subscriptionId: true,
} satisfies Prisma.BookingSelect;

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
  return court;
}

function weekdayOf(date: string) {
  return toBrazilDateTime(date).getDay();
}

async function findBookingByToken(quadraSlug: string, bookingId: string, token: string) {
  const quadra = await findQuadraBySlug(quadraSlug);
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, cancelToken: token, court: { quadraId: quadra.id } },
    include: { court: { select: { name: true } } },
  });
  if (!booking) {
    throw new NotFoundError("Reserva não encontrada");
  }
  return booking;
}

function hoursUntilStart(booking: { date: Date; startTime: string }) {
  const startsAt = toBrazilDateTime(booking.date.toISOString().slice(0, 10), booking.startTime);
  return (startsAt.getTime() - Date.now()) / (1000 * 60 * 60);
}

function hasStartTimePassed(date: string, startTime: string) {
  return toBrazilDateTime(date, startTime) <= new Date();
}

async function expireStaleHolds(courtId: string, dateValue?: Date) {
  await prisma.booking.updateMany({
    where: {
      courtId,
      ...(dateValue ? { date: dateValue } : {}),
      status: "PENDENTE_PAGAMENTO",
      holdExpiresAt: { lt: new Date() },
    },
    data: { status: "CANCELADA" },
  });
}

/** Matches a free-text search against the customer's name or phone digits. */
function searchConditions(q: string): Prisma.BookingWhereInput[] {
  const conditions: Prisma.BookingWhereInput[] = [{ customerName: { contains: q.trim(), mode: "insensitive" } }];
  const digits = normalizePhone(q);
  if (digits.length >= 3) conditions.push({ customerPhone: { contains: digits } });
  return conditions;
}


export const bookingService = {
  async listCourts(quadraSlug: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const courts = await prisma.court.findMany({
      where: { quadraId: quadra.id, active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        hourlyRate: true,
        slotMinutes: true,
        extraBlockMinutes: true,
        extraBlockPrice: true,
        mensalistaHourlyRate: true,
      },
    });
    return { arenaName: quadra.name, courts };
  },

  async availability(quadraSlug: string, courtId: string, date: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const court = await findActiveCourt(quadra.id, courtId);

    const weekday = weekdayOf(date);
    const hours = await prisma.courtHours.findUnique({
      where: { courtId_weekday: { courtId, weekday } },
    });

    if (!hours || hours.closed) {
      return { open: false, slots: [] as { startTime: string; endTime: string; available: boolean }[] };
    }

    const dateValue = new Date(date);

    const fullDayBlock = await prisma.courtBlock.findFirst({
      where: { courtId, date: dateValue, startTime: null },
    });
    if (fullDayBlock) {
      return { open: false, slots: [], reason: fullDayBlock.reason ?? undefined };
    }

    await expireStaleHolds(courtId, dateValue);

    const [partialBlocks, bookings] = await Promise.all([
      prisma.courtBlock.findMany({ where: { courtId, date: dateValue, startTime: { not: null } } }),
      prisma.booking.findMany({ where: { courtId, date: dateValue, status: { in: ACTIVE_BOOKING_STATUSES } } }),
    ]);

    const slots: { startTime: string; endTime: string; available: boolean }[] = [];
    let cursor = hours.openTime;
    while (cursor < hours.closeTime) {
      const end = addMinutes(cursor, court.slotMinutes);
      if (end > hours.closeTime) break;

      const blocked = partialBlocks.some((b) => overlaps(cursor, end, b.startTime!, b.endTime!));
      const booked = bookings.some((b) => overlaps(cursor, end, b.startTime, b.endTime));
      const passed = hasStartTimePassed(date, cursor);
      slots.push({ startTime: cursor, endTime: end, available: !blocked && !booked && !passed });
      cursor = end;
    }

    return {
      open: true,
      hourlyRate: court.hourlyRate,
      slotMinutes: court.slotMinutes,
      extraBlockMinutes: court.extraBlockMinutes,
      extraBlockPrice: court.extraBlockPrice,
      slots,
    };
  },

  async create(quadraSlug: string, courtId: string, input: CreateBookingInput) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const court = await findActiveCourt(quadra.id, courtId);

    const weekday = weekdayOf(input.date);
    const hours = await prisma.courtHours.findUnique({
      where: { courtId_weekday: { courtId, weekday } },
    });
    if (!hours || hours.closed) {
      throw new AppError("Quadra fechada nesse dia");
    }

    const withExtraBlock = Boolean(input.withExtraBlock && court.extraBlockMinutes > 0);
    const duration = court.slotMinutes + (withExtraBlock ? court.extraBlockMinutes : 0);
    const endTime = addMinutes(input.startTime, duration);

    if (input.startTime < hours.openTime || endTime <= input.startTime || endTime > hours.closeTime) {
      throw new AppError("Fora do horário de funcionamento da quadra");
    }

    if (hasStartTimePassed(input.date, input.startTime)) {
      throw new AppError("Esse horário já passou. Escolha outro.");
    }

    const totalPrice = Number(court.hourlyRate) + (withExtraBlock ? Number(court.extraBlockPrice ?? 0) : 0);
    const dateValue = new Date(input.date);

    await expireStaleHolds(courtId, dateValue);

    try {
      return await prisma.$transaction(
        async (tx) => {
          const fullDayBlock = await tx.courtBlock.findFirst({
            where: { courtId, date: dateValue, startTime: null },
          });
          if (fullDayBlock) {
            throw new AppError("Quadra indisponível nessa data");
          }

          const partialBlocks = await tx.courtBlock.findMany({
            where: { courtId, date: dateValue, startTime: { not: null } },
          });
          const blockConflict = partialBlocks.some((b) => overlaps(input.startTime, endTime, b.startTime!, b.endTime!));
          if (blockConflict) {
            throw new AppError("Horário indisponível");
          }

          const existing = await tx.booking.findMany({
            where: { courtId, date: dateValue, status: { in: ACTIVE_BOOKING_STATUSES } },
          });
          const conflict = existing.some((b) => overlaps(input.startTime, endTime, b.startTime, b.endTime));
          if (conflict) {
            throw new ConflictError("Esse horário acabou de ser reservado. Escolha outro.");
          }

          const customerId = await customerService.linkByPhone(tx, quadra.id, input.customerName, input.customerPhone);

          return tx.booking.create({
            data: {
              courtId,
              date: dateValue,
              startTime: input.startTime,
              endTime,
              customerName: input.customerName.trim(),
              customerPhone: input.customerPhone.trim(),
              customerId,
              totalPrice,
              status: "CONFIRMADA",
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictError("Esse horário acabou de ser reservado. Escolha outro.");
      }
      throw err;
    }
  },

  async getByToken(quadraSlug: string, bookingId: string, token: string) {
    const booking = await findBookingByToken(quadraSlug, bookingId, token);
    const cancellable = booking.status === "CONFIRMADA" && hoursUntilStart(booking) >= CANCEL_MIN_HOURS_BEFORE;
    return { ...booking, cancellable, cancelMinHoursBefore: CANCEL_MIN_HOURS_BEFORE };
  },

  async cancelByToken(quadraSlug: string, bookingId: string, token: string) {
    const booking = await findBookingByToken(quadraSlug, bookingId, token);

    if (booking.status === "CANCELADA") {
      throw new AppError("Essa reserva já está cancelada");
    }

    if (booking.status === "CONFIRMADA" && hoursUntilStart(booking) < CANCEL_MIN_HOURS_BEFORE) {
      throw new AppError(
        `O cancelamento só pode ser feito até ${CANCEL_MIN_HOURS_BEFORE}h antes do horário reservado`,
      );
    }

    return prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELADA" } });
  },

  async findByPhone(quadraSlug: string, phone: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const normalized = normalizePhone(phone);
    if (!normalized) {
      throw new AppError("Informe um telefone válido");
    }

    const customer = await prisma.customer.findUnique({
      where: { quadraId_phone: { quadraId: quadra.id, phone: normalized } },
      select: { id: true },
    });
    const matches = customer
      ? await prisma.booking.findMany({
          where: { customerId: customer.id },
          include: { court: { select: { name: true } } },
          orderBy: [{ date: "desc" }, { startTime: "desc" }],
          take: 100,
        })
      : [];

    return matches.map((booking) => ({
      ...booking,
      cancellable: booking.status === "CONFIRMADA" && hoursUntilStart(booking) >= CANCEL_MIN_HOURS_BEFORE,
      cancelMinHoursBefore: CANCEL_MIN_HOURS_BEFORE,
    }));
  },

  async cancelByPhone(quadraSlug: string, bookingId: string, phone: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const normalized = normalizePhone(phone);

    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, court: { quadraId: quadra.id } },
    });
    if (!booking || normalizePhone(booking.customerPhone) !== normalized) {
      throw new NotFoundError("Reserva não encontrada");
    }

    if (booking.status === "CANCELADA") {
      throw new AppError("Essa reserva já está cancelada");
    }

    if (booking.status === "CONFIRMADA" && hoursUntilStart(booking) < CANCEL_MIN_HOURS_BEFORE) {
      throw new AppError(
        `O cancelamento só pode ser feito até ${CANCEL_MIN_HOURS_BEFORE}h antes do horário reservado`,
      );
    }

    return prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELADA" } });
  },

  async listForCourt(quadraId: string, courtId: string) {
    const court = await prisma.court.findFirst({ where: { id: courtId, quadraId } });
    if (!court) {
      throw new NotFoundError("Quadra não encontrada");
    }
    await expireStaleHolds(courtId);
    return prisma.booking.findMany({
      where: {
        courtId,
        status: { in: ACTIVE_BOOKING_STATUSES },
        date: { gte: new Date(new Date().toISOString().slice(0, 10)) },
      },
      select: BOOKING_ADMIN_SELECT,
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });
  },

  async listAllForQuadra(
    quadraId: string,
    filters: { courtId?: string; status?: BookingStatus; dateFrom?: string; dateTo?: string; q?: string; limit?: number },
  ) {
    await prisma.booking.updateMany({
      where: {
        court: { quadraId },
        status: "PENDENTE_PAGAMENTO",
        holdExpiresAt: { lt: new Date() },
      },
      data: { status: "CANCELADA" },
    });

    return prisma.booking.findMany({
      where: {
        court: { quadraId },
        ...(filters.courtId ? { courtId: filters.courtId } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.dateFrom || filters.dateTo
          ? {
              date: {
                ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
                ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
              },
            }
          : {}),
        ...(filters.q ? { OR: searchConditions(filters.q) } : {}),
      },
      select: { ...BOOKING_ADMIN_SELECT, court: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { startTime: "desc" }],
      ...(filters.limit ? { take: filters.limit } : {}),
    });
  },

  async adminCancel(actor: Actor, courtId: string, bookingId: string) {
    const court = await prisma.court.findFirst({ where: { id: courtId, quadraId: actor.quadraId } });
    if (!court) {
      throw new NotFoundError("Quadra não encontrada");
    }
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, courtId } });
    if (!booking) {
      throw new NotFoundError("Reserva não encontrada");
    }
    if (booking.status === "CANCELADA") {
      throw new AppError("Essa reserva já está cancelada");
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({ where: { id: bookingId }, data: { status: "CANCELADA" } });
      await auditService.record(
        actor,
        {
          action: "booking.cancel",
          entity: "booking",
          entityId: bookingId,
          summary: `Cancelou a reserva de ${booking.customerName} em ${court.name}, ${booking.date.toISOString().slice(0, 10).split("-").reverse().join("/")} às ${booking.startTime}`,
        },
        tx,
      );
      return updated;
    });
  },
};
