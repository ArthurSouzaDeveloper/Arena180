import { BookingStatus } from "@prisma/client";
import { prisma } from "../../config/database";
import { NotFoundError, AppError, ConflictError } from "../../domain/errors";
import { overlaps } from "../../domain/time";

const DEFAULT_OPEN_TIME = "08:00";
const DEFAULT_CLOSE_TIME = "23:00";

interface CreateCourtInput {
  quadraId: string;
  name: string;
  hourlyRate: number;
  slotMinutes?: number;
  extraBlockMinutes?: number;
  extraBlockPrice?: number;
  mensalistaHourlyRate?: number | null;
  sport?: string | null;
  description?: string | null;
}

interface UpdateCourtInput {
  name?: string;
  hourlyRate?: number;
  slotMinutes?: number;
  extraBlockMinutes?: number;
  extraBlockPrice?: number;
  mensalistaHourlyRate?: number | null;
  sport?: string | null;
  description?: string | null;
  active?: boolean;
}

interface CourtHoursInput {
  weekday: number;
  openTime: string;
  closeTime: string;
  closed: boolean;
}

interface CreateBlockInput {
  date: string;
  startTime?: string;
  endTime?: string;
  reason?: string;
}

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = ["CONFIRMADA", "PENDENTE_PAGAMENTO"];

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function assertValidTime(value: string, field: string) {
  if (!TIME_REGEX.test(value)) {
    throw new AppError(`${field} inválido, use o formato HH:MM`);
  }
}

function assertValidSlotMinutes(value: number) {
  if (!Number.isInteger(value) || value < 5 || value > 480) {
    throw new AppError("Duração do horário deve ser um número inteiro de minutos entre 5 e 480");
  }
}

async function assertOwnership(id: string, quadraId: string) {
  const court = await prisma.court.findFirst({ where: { id, quadraId, archivedAt: null } });
  if (!court) {
    throw new NotFoundError("Quadra não encontrada");
  }
  return court;
}

export const courtService = {
  list(quadraId: string) {
    return prisma.court.findMany({
      where: { quadraId, archivedAt: null },
      orderBy: { name: "asc" },
      include: {
        hours: { orderBy: { weekday: "asc" } },
        blocks: { where: { date: { gte: new Date() } }, orderBy: { date: "asc" } },
      },
    });
  },

  async create({
    quadraId,
    name,
    hourlyRate,
    slotMinutes,
    extraBlockMinutes,
    extraBlockPrice,
    mensalistaHourlyRate,
    sport,
    description,
  }: CreateCourtInput) {
    if (slotMinutes !== undefined) assertValidSlotMinutes(slotMinutes);

    return prisma.court.create({
      data: {
        quadraId,
        name,
        hourlyRate,
        slotMinutes: slotMinutes ?? 60,
        extraBlockMinutes: extraBlockMinutes ?? 0,
        extraBlockPrice,
        mensalistaHourlyRate,
        sport: sport || null,
        description: description || null,
        hours: {
          create: Array.from({ length: 7 }, (_, weekday) => ({
            weekday,
            openTime: DEFAULT_OPEN_TIME,
            closeTime: DEFAULT_CLOSE_TIME,
            closed: false,
          })),
        },
      },
      include: { hours: true },
    });
  },

  async update(id: string, quadraId: string, data: UpdateCourtInput) {
    await assertOwnership(id, quadraId);
    if (data.slotMinutes !== undefined) assertValidSlotMinutes(data.slotMinutes);
    return prisma.court.update({ where: { id }, data: { ...data, description: data.description === undefined ? undefined : data.description || null } });
  },

  /** Saves or removes the court's photo on the public page; the old file stays on disk. */
  async setPhoto(id: string, quadraId: string, photoUrl: string | null) {
    await assertOwnership(id, quadraId);
    return prisma.court.update({ where: { id }, data: { photoUrl } });
  },

  /**
   * A court with any booking or mensalista history is archived (hidden from
   * the panel and the public page) instead of deleted, so revenue and
   * customer history survive. Only a court that was never used is deleted.
   */
  async remove(id: string, quadraId: string) {
    const court = await assertOwnership(id, quadraId);
    const [bookings, subscriptions] = await Promise.all([
      prisma.booking.count({ where: { courtId: id } }),
      prisma.subscription.count({ where: { courtId: id } }),
    ]);
    if (bookings + subscriptions === 0) {
      await prisma.court.delete({ where: { id } });
      return { archived: false, name: court.name };
    }

    const today = new Date(new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10));
    const [upcoming, activeSubscriptions] = await Promise.all([
      prisma.booking.count({ where: { courtId: id, status: { in: ACTIVE_BOOKING_STATUSES }, date: { gte: today } } }),
      prisma.subscription.count({ where: { courtId: id, status: { in: ["ATIVA", "AGUARDANDO_PAGAMENTO"] } } }),
    ]);
    if (upcoming > 0 || activeSubscriptions > 0) {
      throw new ConflictError(
        `Essa quadra tem ${upcoming} reserva(s) futura(s) e ${activeSubscriptions} mensalista(s) ativo(s). Cancele ou remarque antes de excluir.`,
      );
    }

    await prisma.court.update({ where: { id }, data: { active: false, archivedAt: new Date() } });
    return { archived: true, name: court.name };
  },

  async setHours(id: string, quadraId: string, hours: CourtHoursInput[]) {
    await assertOwnership(id, quadraId);

    for (const entry of hours) {
      if (entry.weekday < 0 || entry.weekday > 6) {
        throw new AppError("Dia da semana inválido");
      }
      if (!entry.closed) {
        assertValidTime(entry.openTime, "Horário de abertura");
        assertValidTime(entry.closeTime, "Horário de fechamento");
        if (entry.openTime >= entry.closeTime) {
          throw new AppError("Horário de abertura deve ser antes do fechamento");
        }
      }
    }

    await prisma.$transaction(
      hours.map((entry) =>
        prisma.courtHours.upsert({
          where: { courtId_weekday: { courtId: id, weekday: entry.weekday } },
          create: { courtId: id, ...entry },
          update: {
            openTime: entry.openTime,
            closeTime: entry.closeTime,
            closed: entry.closed,
          },
        }),
      ),
    );

    return prisma.courtHours.findMany({ where: { courtId: id }, orderBy: { weekday: "asc" } });
  },

  async addBlock(id: string, quadraId: string, { date, startTime, endTime, reason }: CreateBlockInput) {
    await assertOwnership(id, quadraId);

    if (Boolean(startTime) !== Boolean(endTime)) {
      throw new AppError("Informe o horário inicial e o final, ou deixe os dois vazios para bloquear o dia todo");
    }
    if (startTime) assertValidTime(startTime, "Horário inicial");
    if (endTime) assertValidTime(endTime, "Horário final");
    if (startTime && endTime && startTime >= endTime) {
      throw new AppError("Horário inicial deve ser antes do horário final");
    }

    // Never block a slot someone already booked: the customer would keep a
    // reservation for a court that is closed. The owner must cancel or move
    // those bookings first.
    const dateValue = new Date(date);
    const bookings = await prisma.booking.findMany({
      where: {
        courtId: id,
        date: dateValue,
        status: { in: ACTIVE_BOOKING_STATUSES },
        OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gte: new Date() } }, { status: "CONFIRMADA" }],
      },
      orderBy: { startTime: "asc" },
    });
    const affected = bookings.filter(
      (b) => !startTime || !endTime || overlaps(startTime, endTime, b.startTime, b.endTime),
    );
    if (affected.length > 0) {
      const list = affected.map((b) => `${b.startTime} (${b.customerName})`).join(", ");
      throw new ConflictError(`Há reservas nesse período: ${list}. Cancele ou remarque antes de bloquear.`);
    }

    return prisma.courtBlock.create({
      data: { courtId: id, date: new Date(date), startTime, endTime, reason },
    });
  },

  async removeBlock(id: string, quadraId: string, blockId: string) {
    await assertOwnership(id, quadraId);
    const block = await prisma.courtBlock.findFirst({ where: { id: blockId, courtId: id } });
    if (!block) {
      throw new NotFoundError("Bloqueio não encontrado");
    }
    await prisma.courtBlock.delete({ where: { id: blockId } });
  },
};
