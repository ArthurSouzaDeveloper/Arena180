import { onlineBookingPaused } from "../../domain/billing";
import { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { addDaysIso, addMinutes, brazilTodayIso, overlaps, toBrazilDateTime, weekdayOfIso } from "../../domain/time";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";
import { Actor, auditService } from "./auditService";
import { customerService } from "./customerService";
import { withPaidAmount } from "./financeService";
import { noShowService } from "./noShowService";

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
  customerId: true,
  source: true,
  notes: true,
  noShowAt: true,
  noShowBy: true,
  holdExpiresAt: true,
  classGroupId: true,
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


type Slot = { startTime: string; endTime: string; available: boolean };
type Span = { startTime: string | null; endTime: string | null };

/** Splits a court's day into slots and marks the ones blocked, booked or already past. */
function buildSlots(date: string, hours: { openTime: string; closeTime: string }, slotMinutes: number, blocks: Span[], bookings: Span[]): Slot[] {
  const slots: Slot[] = [];
  let cursor = hours.openTime;
  while (cursor < hours.closeTime) {
    const end = addMinutes(cursor, slotMinutes);
    if (end > hours.closeTime || end <= cursor) break;
    const blocked = blocks.some((b) => overlaps(cursor, end, b.startTime!, b.endTime!));
    const booked = bookings.some((b) => overlaps(cursor, end, b.startTime!, b.endTime!));
    slots.push({ startTime: cursor, endTime: end, available: !blocked && !booked && !hasStartTimePassed(date, cursor) });
    cursor = end;
  }
  return slots;
}

/**
 * Every active court's slots for each day from `from`, in a fixed number of
 * queries whatever the number of courts and days. Closed days and full-day
 * blocks come back with open: false.
 */
async function slotsByCourtAndDay(quadraId: string, from: string, days: number, courtId?: string) {
  const courts = await prisma.court.findMany({
    where: { quadraId, active: true, ...(courtId ? { id: courtId } : {}) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, sport: true, photoUrl: true, hourlyRate: true, slotMinutes: true, hours: true },
  });
  const ids = courts.map((c) => c.id);
  const to = addDaysIso(from, days - 1);
  const range = { gte: new Date(from), lte: new Date(to) };
  await prisma.booking.updateMany({
    where: { courtId: { in: ids }, date: range, status: "PENDENTE_PAGAMENTO", holdExpiresAt: { lt: new Date() } },
    data: { status: "CANCELADA" },
  });
  const [blocks, bookings] = await Promise.all([
    prisma.courtBlock.findMany({ where: { courtId: { in: ids }, date: range } }),
    prisma.booking.findMany({
      where: { courtId: { in: ids }, date: range, status: { in: ACTIVE_BOOKING_STATUSES } },
      select: { courtId: true, date: true, startTime: true, endTime: true },
    }),
  ]);
  const key = (id: string, d: Date | string) => `${id}|${typeof d === "string" ? d : d.toISOString().slice(0, 10)}`;
  const group = <T extends { courtId: string; date: Date }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) {
      const k = key(r.courtId, r.date);
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return map;
  };
  const blocksBy = group(blocks);
  const bookingsBy = group(bookings);

  return Array.from({ length: days }, (_, i) => {
    const date = addDaysIso(from, i);
    const weekday = weekdayOfIso(date);
    return {
      date,
      courts: courts.map((court) => {
        const hours = court.hours.find((h) => h.weekday === weekday);
        const dayBlocks = blocksBy.get(key(court.id, date)) ?? [];
        const open = Boolean(hours && !hours.closed) && !dayBlocks.some((b) => b.startTime === null);
        const slots = open ? buildSlots(date, hours!, court.slotMinutes, dayBlocks, bookingsBy.get(key(court.id, date)) ?? []) : [];
        const { hours: _hours, ...info } = court;
        return { ...info, open, slots };
      }),
    };
  });
}

/** How full a day is, for the date strip: more than 40% of the slots free is "livre". */
function occupancyLevel(open: boolean, free: number, total: number) {
  if (!open || total === 0) return "FECHADO" as const;
  if (free === 0) return "LOTADO" as const;
  return free / total > 0.4 ? ("LIVRE" as const) : ("POUCAS" as const);
}

/** Opening hours shown on the public page: the earliest and latest time any court is open on each weekday. */
function openingHours(courts: { hours: { weekday: number; openTime: string; closeTime: string; closed: boolean }[] }[]) {
  return Array.from({ length: 7 }, (_, weekday) => {
    const open = courts.flatMap((c) => c.hours.filter((h) => h.weekday === weekday && !h.closed));
    if (open.length === 0) return { weekday, closed: true };
    return {
      weekday,
      closed: false,
      openTime: open.map((h) => h.openTime).sort()[0],
      closeTime: open.map((h) => h.closeTime).sort().reverse()[0],
    };
  });
}

/** Classes still running and tournaments taking sign-ups, without anyone's personal data. */
async function publicEvents(quadraId: string) {
  const [groups, tournaments] = await Promise.all([
    prisma.classGroup.findMany({
      where: { quadraId, endedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        weekdays: true,
        startTime: true,
        endTime: true,
        capacity: true,
        monthlyPrice: true,
        court: { select: { name: true, sport: true } },
        _count: { select: { enrollments: { where: { endedAt: null } } } },
      },
    }),
    prisma.tournament.findMany({
      where: { quadraId, status: "INSCRICOES", startDate: { gte: new Date(brazilTodayIso()) } },
      orderBy: { startDate: "asc" },
      select: { id: true, name: true, sport: true, format: true, startDate: true, entryFee: true },
    }),
  ]);
  return {
    classes: groups.map(({ _count, ...g }) => ({ ...g, spotsLeft: Math.max(0, g.capacity - _count.enrollments) })),
    tournaments,
  };
}

interface InsertBookingParams {
  quadraId: string;
  courtId: string;
  date: string;
  startTime: string;
  endTime: string;
  totalPrice: number;
  /** privacyAccepted: the person ticked the privacy notice on the public page. */
  customer: { id?: string; name: string; phone: string; privacyAccepted?: boolean };
  source: "ONLINE" | "BALCAO";
  notes?: string | null;
  createdById?: string;
  /** The player must pay this at the arena before the hold expires, or the slot is released. */
  deposit?: { amount: number; holdExpiresAt: Date };
}

/**
 * Books a slot. Blocks and overlapping bookings are re-checked inside a
 * Serializable transaction, so two people can never get the same slot,
 * whether they book online or at the counter.
 */
async function insertBooking(p: InsertBookingParams) {
  const dateValue = new Date(p.date);
  await expireStaleHolds(p.courtId, dateValue);

  try {
    return await prisma.$transaction(
      async (tx) => {
        const fullDayBlock = await tx.courtBlock.findFirst({ where: { courtId: p.courtId, date: dateValue, startTime: null } });
        if (fullDayBlock) {
          throw new AppError("Quadra indisponível nessa data");
        }
        const partialBlocks = await tx.courtBlock.findMany({ where: { courtId: p.courtId, date: dateValue, startTime: { not: null } } });
        if (partialBlocks.some((b) => overlaps(p.startTime, p.endTime, b.startTime!, b.endTime!))) {
          throw new AppError("Horário indisponível");
        }
        const existing = await tx.booking.findMany({
          where: { courtId: p.courtId, date: dateValue, status: { in: ACTIVE_BOOKING_STATUSES } },
        });
        if (existing.some((b) => overlaps(p.startTime, p.endTime, b.startTime, b.endTime))) {
          throw new ConflictError("Esse horário acabou de ser reservado. Escolha outro.");
        }

        const customerId = p.customer.id ?? (await customerService.linkByPhone(tx, p.quadraId, p.customer.name, p.customer.phone, { privacyAccepted: p.customer.privacyAccepted }));

        return tx.booking.create({
          data: {
            courtId: p.courtId,
            date: dateValue,
            startTime: p.startTime,
            endTime: p.endTime,
            customerName: p.customer.name.trim(),
            customerPhone: p.customer.phone.trim(),
            customerId,
            totalPrice: p.totalPrice,
            status: p.deposit ? "PENDENTE_PAGAMENTO" : "CONFIRMADA",
            depositAmount: p.deposit?.amount,
            holdExpiresAt: p.deposit?.holdExpiresAt,
            source: p.source,
            notes: p.notes || null,
            createdById: p.createdById,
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
        sport: true,
        description: true,
        photoUrl: true,
        hourlyRate: true,
        slotMinutes: true,
        extraBlockMinutes: true,
        extraBlockPrice: true,
        mensalistaHourlyRate: true,
        hours: { select: { weekday: true, openTime: true, closeTime: true, closed: true } },
      },
    });
    return {
      arenaName: quadra.name,
      contactPhone: quadra.contactPhone,
      bookingPaused: onlineBookingPaused(quadra, brazilTodayIso()),
      brand: {
        logoUrl: quadra.logoUrl,
        coverUrl: quadra.coverUrl,
        color: quadra.brandColor,
        about: quadra.about,
        address: quadra.address,
        instagram: quadra.instagram,
      },
      amenities: quadra.amenities,
      openingHours: openingHours(courts),
      events: quadra.showEventsPublicly ? await publicEvents(quadra.id) : { classes: [], tournaments: [] },
      courts: courts.map(({ hours: _hours, ...c }) => c),
    };
  },

  /** How full each of the next days is, across all courts or one, for the date strip. */
  async daySummary(quadraSlug: string, from: string, days: number, courtId?: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    if (courtId) await findActiveCourt(quadra.id, courtId);
    const byDay = await slotsByCourtAndDay(quadra.id, from, days, courtId);
    return byDay.map(({ date, courts }) => {
      const slots = courts.flatMap((c) => c.slots);
      const free = slots.filter((s) => s.available).length;
      const open = courts.some((c) => c.open);
      return { date, free, total: slots.length, level: occupancyLevel(open, free, slots.length) };
    });
  },

  /** Every court's slots on one day, for the grid view. */
  async dayGrid(quadraSlug: string, date: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    const [day] = await slotsByCourtAndDay(quadra.id, date, 1);
    return day;
  },

  /** What the privacy notice on the public page needs to name. */
  async privacyInfo(quadraSlug: string) {
    const quadra = await findQuadraBySlug(quadraSlug);
    return { arenaName: quadra.name, contactPhone: quadra.contactPhone, privacyEmail: quadra.privacyEmail, address: quadra.address };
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
    const slots = buildSlots(date, hours, court.slotMinutes, partialBlocks, bookings);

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
    if (!isValidPhone(normalizePhone(input.customerPhone))) throw new AppError(PHONE_ERROR);
    const quadra = await findQuadraBySlug(quadraSlug);
    const court = await findActiveCourt(quadra.id, courtId);

    if (onlineBookingPaused(quadra, brazilTodayIso())) {
      throw new AppError("As reservas online desta arena estão pausadas. Fale direto com a arena.", 403);
    }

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
    const deposit = await noShowService.depositFor(quadra, input.customerPhone, totalPrice, toBrazilDateTime(input.date, input.startTime));

    const booking = await insertBooking({
      quadraId: quadra.id,
      courtId,
      date: input.date,
      startTime: input.startTime,
      endTime,
      totalPrice,
      customer: { name: input.customerName, phone: input.customerPhone, privacyAccepted: true },
      source: "ONLINE",
      deposit: deposit ?? undefined,
    });
    return {
      ...booking,
      depositRequired: deposit ? { amount: deposit.amount, holdExpiresAt: deposit.holdExpiresAt, contactPhone: quadra.contactPhone } : null,
    };
  },

  async getByToken(quadraSlug: string, bookingId: string, token: string) {
    const booking = await findBookingByToken(quadraSlug, bookingId, token);
    const cancellable =
      booking.status === "PENDENTE_PAGAMENTO" || (booking.status === "CONFIRMADA" && hoursUntilStart(booking) >= CANCEL_MIN_HOURS_BEFORE);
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
      // A booking still waiting for its deposit can always be given up.
      cancellable:
        booking.status === "PENDENTE_PAGAMENTO" || (booking.status === "CONFIRMADA" && hoursUntilStart(booking) >= CANCEL_MIN_HOURS_BEFORE),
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

    const rows = await prisma.booking.findMany({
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
    return withPaidAmount(rows);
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

  /** Everything the day view needs for one date: open courts, their hours and blocks, and the bookings. */
  async agenda(quadraId: string, date: string) {
    const dateValue = new Date(date);
    const weekday = weekdayOf(date);
    await prisma.booking.updateMany({
      where: { court: { quadraId }, date: dateValue, status: "PENDENTE_PAGAMENTO", holdExpiresAt: { lt: new Date() } },
      data: { status: "CANCELADA" },
    });
    const [courts, bookings] = await Promise.all([
      prisma.court.findMany({
        where: { quadraId, archivedAt: null, active: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          sport: true,
          slotMinutes: true,
          hourlyRate: true,
          hours: { where: { weekday } },
          blocks: { where: { date: dateValue } },
        },
      }),
      prisma.booking.findMany({
        where: { court: { quadraId }, date: dateValue, status: { in: ACTIVE_BOOKING_STATUSES } },
        select: BOOKING_ADMIN_SELECT,
        orderBy: { startTime: "asc" },
      }),
    ]);
    return {
      date,
      courts: courts.map(({ hours, ...c }) => ({ ...c, hours: hours[0] ?? null })),
      bookings: await withPaidAmount(bookings),
    };
  },

  /** A booking made by staff at the counter or by phone. */
  async adminCreate(
    actor: Actor,
    opts: { canSetPrice: boolean },
    input: {
      courtId: string;
      date: string;
      startTime: string;
      slots: number;
      customerId?: string;
      customerName?: string;
      customerPhone?: string;
      price?: number;
      notes?: string;
    },
  ) {
    const court = await prisma.court.findFirst({ where: { id: input.courtId, quadraId: actor.quadraId, archivedAt: null } });
    if (!court) throw new NotFoundError("Quadra não encontrada");

    const hours = await prisma.courtHours.findUnique({
      where: { courtId_weekday: { courtId: court.id, weekday: weekdayOf(input.date) } },
    });
    if (!hours || hours.closed) throw new AppError("A quadra está fechada nesse dia");

    const endTime = addMinutes(input.startTime, court.slotMinutes * input.slots);
    if (input.startTime < hours.openTime || endTime <= input.startTime || endTime > hours.closeTime) {
      throw new AppError(`Fora do horário de funcionamento (${hours.openTime} às ${hours.closeTime})`);
    }
    // Staff may register a game that already started today (walk-ins), never a past day.
    if (input.date < brazilTodayIso()) throw new AppError("Não dá para reservar em um dia que já passou");

    let customer: { id?: string; name: string; phone: string };
    if (input.customerId) {
      const found = await prisma.customer.findFirst({ where: { id: input.customerId, quadraId: actor.quadraId, anonymizedAt: null } });
      if (!found) throw new NotFoundError("Cliente não encontrado");
      customer = { id: found.id, name: found.name, phone: found.phone ?? "" };
    } else {
      const name = input.customerName?.trim();
      if (!name || name.length < 2) throw new AppError("Informe o nome do cliente");
      const phone = normalizePhone(input.customerPhone);
      if (input.customerPhone && !isValidPhone(phone)) throw new AppError(PHONE_ERROR);
      if (phone) {
        customer = { name, phone };
      } else {
        // Walk-in without a phone still becomes a customer, so the history isn't lost.
        const created = await prisma.customer.create({ data: { quadraId: actor.quadraId, name } });
        customer = { id: created.id, name, phone: "" };
      }
    }

    const defaultPrice = Number(court.hourlyRate) * input.slots;
    const totalPrice = opts.canSetPrice && input.price !== undefined ? input.price : defaultPrice;

    const booking = await insertBooking({
      quadraId: actor.quadraId,
      courtId: court.id,
      date: input.date,
      startTime: input.startTime,
      endTime,
      totalPrice,
      customer,
      source: "BALCAO",
      notes: input.notes,
      createdById: actor.userId,
    });
    await auditService.record(actor, {
      action: "booking.create",
      entity: "booking",
      entityId: booking.id,
      summary: `Reservou ${court.name} para ${customer.name}, ${input.date.split("-").reverse().join("/")} às ${input.startTime}`,
    });
    return booking;
  },

  /** Moves a booking to another time or court, keeping its length and price. */
  async reschedule(actor: Actor, bookingId: string, input: { courtId: string; date: string; startTime: string }) {
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, court: { quadraId: actor.quadraId } },
      include: { court: true },
    });
    if (!booking) throw new NotFoundError("Reserva não encontrada");
    if (booking.status !== "CONFIRMADA") throw new AppError("Só dá para remarcar reservas confirmadas");

    const court = await prisma.court.findFirst({ where: { id: input.courtId, quadraId: actor.quadraId, archivedAt: null, active: true } });
    if (!court) throw new NotFoundError("Quadra não encontrada");

    const [sh, sm] = booking.startTime.split(":").map(Number);
    const [eh, em] = booking.endTime.split(":").map(Number);
    const endTime = addMinutes(input.startTime, eh * 60 + em - (sh * 60 + sm));

    const hours = await prisma.courtHours.findUnique({ where: { courtId_weekday: { courtId: court.id, weekday: weekdayOf(input.date) } } });
    if (!hours || hours.closed) throw new AppError("A quadra está fechada nesse dia");
    if (input.startTime < hours.openTime || endTime <= input.startTime || endTime > hours.closeTime) {
      throw new AppError(`Fora do horário de funcionamento (${hours.openTime} às ${hours.closeTime})`);
    }
    if (input.date < brazilTodayIso()) throw new AppError("Não dá para remarcar para um dia que já passou");

    const dateValue = new Date(input.date);
    try {
      const updated = await prisma.$transaction(
        async (tx) => {
          const blocks = await tx.courtBlock.findMany({ where: { courtId: court.id, date: dateValue } });
          if (blocks.some((b) => !b.startTime || overlaps(input.startTime, endTime, b.startTime, b.endTime!))) {
            throw new AppError("A quadra está bloqueada nesse horário");
          }
          const existing = await tx.booking.findMany({
            where: { courtId: court.id, date: dateValue, status: { in: ACTIVE_BOOKING_STATUSES }, id: { not: bookingId } },
          });
          const clash = existing.find((b) => overlaps(input.startTime, endTime, b.startTime, b.endTime));
          if (clash) throw new ConflictError(`Esse horário já é de ${clash.customerName} (${clash.startTime}).`);
          return tx.booking.update({
            where: { id: bookingId },
            data: { courtId: court.id, date: dateValue, startTime: input.startTime, endTime, reminderSentAt: null },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      const fmt = (d: string) => d.split("-").reverse().join("/");
      await auditService.record(actor, {
        action: "booking.reschedule",
        entity: "booking",
        entityId: bookingId,
        summary: `Remarcou ${booking.customerName}: ${booking.court.name} ${fmt(booking.date.toISOString().slice(0, 10))} ${booking.startTime} para ${court.name} ${fmt(input.date)} ${input.startTime}`,
      });
      return updated;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictError("Esse horário acabou de ser reservado. Escolha outro.");
      }
      throw err;
    }
  },
};
