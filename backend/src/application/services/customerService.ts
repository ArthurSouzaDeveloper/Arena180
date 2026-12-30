import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";
import { brazilTodayIso } from "../../domain/time";
import { noShowService } from "./noShowService";
import { Actor, auditService } from "./auditService";

type Client = Prisma.TransactionClient | typeof prisma;

const ANONYMIZED_NAME = "Cliente anonimizado";

interface CustomerInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}

function cleanInput(input: CustomerInput) {
  const phone = input.phone ? normalizePhone(input.phone) : null;
  if (input.phone && (!phone || !isValidPhone(phone))) {
    throw new AppError(PHONE_ERROR);
  }
  return {
    name: input.name.trim(),
    phone: phone || null,
    email: input.email?.trim() || null,
    notes: input.notes?.trim() || null,
  };
}

async function findOwned(quadraId: string, id: string) {
  const customer = await prisma.customer.findFirst({ where: { id, quadraId } });
  if (!customer) throw new NotFoundError("Cliente não encontrado");
  return customer;
}

function uniqueViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export const customerService = {
  /**
   * Finds the arena's customer with this phone, or creates one. Called inside
   * the booking transaction so every booking is linked to a customer.
   */
  async linkByPhone(client: Client, quadraId: string, name: string, rawPhone: string, opts: { privacyAccepted?: boolean } = {}) {
    const phone = normalizePhone(rawPhone);
    if (!phone) return null;
    const acceptedAt = opts.privacyAccepted ? new Date() : null;
    const existing = await client.customer.findUnique({ where: { quadraId_phone: { quadraId, phone } } });
    if (existing) {
      // Keeps the first acceptance: that is when the arena started holding the data on that basis.
      if (acceptedAt && !existing.privacyAcceptedAt) {
        await client.customer.update({ where: { id: existing.id }, data: { privacyAcceptedAt: acceptedAt } });
      }
      return existing.id;
    }
    const created = await client.customer.create({ data: { quadraId, name: name.trim(), phone, privacyAcceptedAt: acceptedAt } });
    return created.id;
  },

  async list(quadraId: string, { q, limit = 50, offset = 0 }: { q?: string; limit?: number; offset?: number }) {
    const term = q?.trim();
    const digits = term ? normalizePhone(term) : "";
    const where: Prisma.CustomerWhereInput = {
      quadraId,
      anonymizedAt: null,
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
              { email: { contains: term, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, customers] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({ where, orderBy: { name: "asc" }, take: Math.min(limit, 200), skip: offset }),
    ]);

    const ids = customers.map((c) => c.id);
    const stats = ids.length
      ? await prisma.booking.groupBy({
          by: ["customerId"],
          where: { customerId: { in: ids }, status: "CONFIRMADA" },
          _count: true,
          _sum: { totalPrice: true },
          _max: { date: true },
        })
      : [];
    const byId = new Map(stats.map((s) => [s.customerId, s]));
    const noShows = await noShowService.countsFor(ids);

    return {
      total,
      customers: customers.map((c) => {
        const s = byId.get(c.id);
        return {
          ...c,
          bookingsCount: s?._count ?? 0,
          noShowCount: noShows.get(c.id) ?? 0,
          totalSpent: Number(s?._sum.totalPrice ?? 0),
          lastBookingDate: s?._max.date ?? null,
        };
      }),
    };
  },

  async get(quadraId: string, id: string) {
    const customer = await findOwned(quadraId, id);
    const [bookings, subscriptions, stats] = await Promise.all([
      prisma.booking.findMany({
        where: { customerId: id },
        orderBy: [{ date: "desc" }, { startTime: "desc" }],
        take: 100,
        select: {
          id: true,
          courtId: true,
          date: true,
          startTime: true,
          endTime: true,
          totalPrice: true,
          status: true,
          subscriptionId: true,
          noShowAt: true,
          court: { select: { name: true } },
        },
      }),
      prisma.subscription.findMany({
        where: { customerId: id },
        orderBy: { createdAt: "desc" },
        select: { id: true, courtId: true, weekday: true, startTime: true, endTime: true, status: true, pricePerOccurrence: true, court: { select: { name: true } } },
      }),
      prisma.booking.aggregate({
        // A game the player missed doesn't count as played.
        where: { customerId: id, status: "CONFIRMADA", noShowAt: null, date: { lte: new Date(brazilTodayIso()) } },
        _count: true,
        _sum: { totalPrice: true },
      }),
    ]);
    const [noShowCount, quadra] = await Promise.all([
      noShowService.countsFor([id]).then((m) => m.get(id) ?? 0),
      prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: { noShowDepositAfter: true } }),
    ]);
    return {
      ...customer,
      bookings,
      subscriptions,
      stats: { playedCount: stats._count, totalSpent: Number(stats._sum.totalPrice ?? 0) },
      noShowCount,
      depositRequired: Boolean(quadra.noShowDepositAfter && noShowCount >= quadra.noShowDepositAfter),
    };
  },

  async create(actor: Actor, input: CustomerInput) {
    const data = cleanInput(input);
    try {
      const customer = await prisma.customer.create({ data: { ...data, quadraId: actor.quadraId } });
      await auditService.record(actor, { action: "customer.create", entity: "customer", entityId: customer.id, summary: `Cadastrou o cliente ${customer.name}` });
      return customer;
    } catch (err) {
      if (uniqueViolation(err)) throw new ConflictError("Já existe um cliente com esse telefone");
      throw err;
    }
  },

  async update(actor: Actor, id: string, input: CustomerInput) {
    const current = await findOwned(actor.quadraId, id);
    if (current.anonymizedAt) throw new AppError("Este cliente foi anonimizado e não pode ser editado");
    const data = cleanInput(input);
    try {
      const customer = await prisma.customer.update({ where: { id }, data });
      await auditService.record(actor, { action: "customer.update", entity: "customer", entityId: id, summary: `Editou o cliente ${customer.name}` });
      return customer;
    } catch (err) {
      if (uniqueViolation(err)) throw new ConflictError("Já existe um cliente com esse telefone");
      throw err;
    }
  },

  /** LGPD: everything the arena holds about this person, as data they can take. */
  async exportData(actor: Actor, id: string) {
    const customer = await this.get(actor.quadraId, id);
    await auditService.record(actor, { action: "customer.export", entity: "customer", entityId: id, summary: `Exportou os dados de ${customer.name}` });
    return {
      exportedAt: new Date().toISOString(),
      customer: { name: customer.name, phone: customer.phone, email: customer.email, notes: customer.notes, createdAt: customer.createdAt, privacyAcceptedAt: customer.privacyAcceptedAt },
      bookings: customer.bookings.map((b) => ({ court: b.court.name, date: b.date, startTime: b.startTime, endTime: b.endTime, totalPrice: b.totalPrice, status: b.status })),
      subscriptions: customer.subscriptions.map((s) => ({ court: s.court.name, weekday: s.weekday, startTime: s.startTime, endTime: s.endTime, status: s.status })),
    };
  },

  /**
   * LGPD: removes the person's name, phone, e-mail and notes from the customer
   * and from every booking, keeping the bookings themselves (dates, values)
   * so the arena's revenue history stays correct.
   */
  async anonymize(actor: Actor, id: string) {
    const customer = await findOwned(actor.quadraId, id);
    if (customer.anonymizedAt) throw new AppError("Este cliente já foi anonimizado");

    const today = new Date(brazilTodayIso());
    const [upcoming, activeSubs] = await Promise.all([
      prisma.booking.count({ where: { customerId: id, status: { in: ["CONFIRMADA", "PENDENTE_PAGAMENTO"] }, date: { gte: today } } }),
      prisma.subscription.count({ where: { customerId: id, status: { in: ["ATIVA", "AGUARDANDO_PAGAMENTO"] } } }),
    ]);
    if (upcoming > 0 || activeSubs > 0) {
      throw new ConflictError("Cancele as reservas futuras e o horário fixo deste cliente antes de anonimizar.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.booking.updateMany({ where: { customerId: id }, data: { customerName: ANONYMIZED_NAME, customerPhone: "" } });
      await tx.subscription.updateMany({ where: { customerId: id }, data: { customerName: ANONYMIZED_NAME, customerPhone: "" } });
      await tx.customer.update({
        where: { id },
        data: { name: ANONYMIZED_NAME, phone: null, email: null, notes: null, anonymizedAt: new Date() },
      });
      await auditService.record(actor, { action: "customer.anonymize", entity: "customer", entityId: id, summary: "Anonimizou um cliente a pedido (LGPD)" }, tx);
    });
  },
};
