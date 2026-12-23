import { FinanceEntryType, PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { addDaysIso, brazilTodayIso, toBrazilDateTime } from "../../domain/time";
import { noShowService } from "./noShowService";
import { Actor, auditService } from "./auditService";
import { openSessionId } from "./cashService";

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  CARTAO_DEBITO: "Cartão de débito",
  CARTAO_CREDITO: "Cartão de crédito",
  OUTRO: "Outro",
};

const money = (v: Prisma.Decimal | number | null | undefined) => Math.round(Number(v ?? 0) * 100) / 100;
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDate = (d: Date | string) => (typeof d === "string" ? d : d.toISOString().slice(0, 10)).split("-").reverse().join("/");

/** Sum of the valid (not voided) payments of each booking. */
export async function paidByBooking(bookingIds: string[]) {
  if (bookingIds.length === 0) return new Map<string, number>();
  const rows = await prisma.payment.groupBy({
    by: ["bookingId"],
    where: { bookingId: { in: bookingIds }, voidedAt: null },
    _sum: { amount: true },
  });
  return new Map(rows.map((r) => [r.bookingId!, money(r._sum.amount)]));
}

/** Adds paidAmount to booking rows, for the panel's "pago / falta" labels. */
export async function withPaidAmount<T extends { id: string }>(bookings: T[]) {
  const paid = await paidByBooking(bookings.map((b) => b.id));
  return bookings.map((b) => ({ ...b, paidAmount: paid.get(b.id) ?? 0 }));
}

function periodBounds(from: string, to: string) {
  if (from > to) throw new AppError("A data inicial deve ser antes da final");
  return { gte: toBrazilDateTime(from), lt: toBrazilDateTime(addDaysIso(to, 1)) };
}

interface EntryInput {
  type: FinanceEntryType;
  category: string;
  description: string;
  amount: number;
  dueDate: string;
  paidAt?: string | null;
  method?: PaymentMethod | null;
  notes?: string | null;
}

async function findEntry(quadraId: string, id: string) {
  const entry = await prisma.financeEntry.findFirst({ where: { id, quadraId, voidedAt: null } });
  if (!entry) throw new NotFoundError("Lançamento não encontrado");
  return entry;
}

export const financeService = {
  async bookingPayments(quadraId: string, bookingId: string) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, court: { quadraId } } });
    if (!booking) throw new NotFoundError("Reserva não encontrada");
    const payments = await prisma.payment.findMany({ where: { bookingId }, orderBy: { paidAt: "asc" } });
    const paid = money(payments.filter((p) => !p.voidedAt).reduce((s, p) => s + Number(p.amount), 0));
    const depositDue =
      booking.status === "PENDENTE_PAGAMENTO" && booking.depositAmount ? Math.max(0, money(Number(booking.depositAmount) - paid)) : null;
    return { total: money(booking.totalPrice), paid, remaining: Math.max(0, money(Number(booking.totalPrice) - paid)), depositDue, payments };
  },

  async registerPayment(actor: Actor, bookingId: string, input: { amount: number; method: PaymentMethod; notes?: string }) {
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, court: { quadraId: actor.quadraId } },
      include: { court: { select: { name: true } } },
    });
    if (!booking) throw new NotFoundError("Reserva não encontrada");
    const awaitingDeposit = booking.status === "PENDENTE_PAGAMENTO" && booking.holdExpiresAt && booking.holdExpiresAt > new Date();
    if (booking.status !== "CONFIRMADA" && !awaitingDeposit) throw new AppError("Só dá para receber de reservas confirmadas");

    return prisma.$transaction(
      async (tx) => {
        const agg = await tx.payment.aggregate({ where: { bookingId, voidedAt: null }, _sum: { amount: true } });
        const remaining = money(Number(booking.totalPrice) - Number(agg._sum.amount ?? 0));
        if (remaining <= 0) throw new ConflictError("Essa reserva já está paga");
        if (input.amount > remaining + 0.001) {
          throw new ConflictError(`O valor é maior do que falta pagar (${fmtMoney(remaining)})`);
        }
        const payment = await tx.payment.create({
          data: {
            quadraId: actor.quadraId,
            bookingId,
            amount: input.amount,
            method: input.method,
            notes: input.notes || null,
            cashSessionId: await openSessionId(tx, actor.quadraId),
            receivedById: actor.userId,
            receivedBy: actor.userName,
          },
        });
        await auditService.record(
          actor,
          {
            action: "payment.create",
            entity: "booking",
            entityId: bookingId,
            summary: `Recebeu ${fmtMoney(input.amount)} (${METHOD_LABELS[input.method]}) de ${booking.customerName}, ${booking.court.name} ${fmtDate(booking.date)} ${booking.startTime}`,
          },
          tx,
        );
        await noShowService.confirmIfDepositPaid(tx, bookingId);
        return payment;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  async voidPayment(actor: Actor, paymentId: string) {
    const payment = await prisma.payment.findFirst({ where: { id: paymentId, quadraId: actor.quadraId }, include: { booking: true, tab: true } });
    if (!payment) throw new NotFoundError("Pagamento não encontrado");
    if (payment.voidedAt) throw new AppError("Esse pagamento já foi estornado");
    if (payment.tab && payment.tab.status !== "ABERTA") throw new AppError("A comanda já foi fechada e não pode ser estornada. Lance a devolução como despesa no financeiro.");
    // A package already turned into class credits; undoing it is a refund, not a void.
    if (payment.enrollmentId && !payment.period) throw new AppError("Pacote de aulas não pode ser estornado. Lance a devolução como despesa no financeiro.");
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: paymentId }, data: { voidedAt: new Date(), voidedBy: actor.userName } });
      await auditService.record(
        actor,
        {
          action: "payment.void",
          entity: "booking",
          entityId: payment.bookingId ?? undefined,
          summary: `Estornou ${fmtMoney(money(payment.amount))} (${METHOD_LABELS[payment.method]})${payment.booking ? ` de ${payment.booking.customerName}` : payment.tab ? ` da comanda ${payment.tab.number}` : ""}`,
        },
        tx,
      );
    });
  },

  /**
   * The arena's money for a period, by Brazil calendar day. Received money is
   * booking payments, closed rachas and other paid income; expenses are paid
   * expense entries. "A receber" is every played booking still not fully paid
   * since payment tracking started, whatever the period.
   */
  async summary(quadraId: string, from: string, to: string) {
    const bounds = periodBounds(from, to);
    const dayFrom = new Date(from);
    const dayTo = new Date(to);
    const quadra = await prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: { financeStartDate: true } });
    const today = brazilTodayIso();

    const [payments, rachas, entries, played] = await Promise.all([
      prisma.payment.findMany({ where: { quadraId, voidedAt: null, paidAt: bounds }, select: { amount: true, method: true, paidAt: true, tabId: true, enrollmentId: true, tournamentTeamId: true } }),
      prisma.racha.findMany({ where: { quadraId, status: "FECHADA", playedAt: bounds }, select: { totalValue: true, playedAt: true } }),
      prisma.financeEntry.findMany({
        where: { quadraId, voidedAt: null, paidAt: { gte: dayFrom, lte: dayTo } },
        select: { type: true, amount: true, category: true, paidAt: true, method: true },
      }),
      prisma.booking.findMany({
        where: { court: { quadraId }, status: "CONFIRMADA", date: { gte: quadra.financeStartDate, lte: new Date(today) } },
        select: { id: true, courtId: true, date: true, startTime: true, endTime: true, customerName: true, customerPhone: true, customerId: true, totalPrice: true, noShowAt: true, subscriptionId: true, court: { select: { name: true } } },
        orderBy: [{ date: "desc" }, { startTime: "desc" }],
      }),
    ]);

    const byMethod = new Map<string, number>();
    const byDay = new Map<string, { received: number; expenses: number }>();
    const day = (d: Date) => brazilTodayIso(d);
    const bump = (d: string, key: "received" | "expenses", v: number) => {
      const cur = byDay.get(d) ?? { received: 0, expenses: 0 };
      cur[key] = money(cur[key] + v);
      byDay.set(d, cur);
    };

    for (const p of payments) {
      byMethod.set(p.method, money((byMethod.get(p.method) ?? 0) + Number(p.amount)));
      bump(day(p.paidAt), "received", Number(p.amount));
    }
    const rachaTotal = money(rachas.reduce((s, r) => s + Number(r.totalValue), 0));
    for (const r of rachas) bump(day(r.playedAt), "received", Number(r.totalValue));

    const expensesByCategory = new Map<string, number>();
    let otherIncome = 0;
    let expenses = 0;
    for (const e of entries) {
      const d = e.paidAt!.toISOString().slice(0, 10);
      if (e.type === "RECEITA") {
        otherIncome += Number(e.amount);
        if (e.method) byMethod.set(e.method, money((byMethod.get(e.method) ?? 0) + Number(e.amount)));
        bump(d, "received", Number(e.amount));
      } else {
        expenses += Number(e.amount);
        expensesByCategory.set(e.category, money((expensesByCategory.get(e.category) ?? 0) + Number(e.amount)));
        bump(d, "expenses", Number(e.amount));
      }
    }

    const sum = (list: typeof payments) => money(list.reduce((s, p) => s + Number(p.amount), 0));
    const bookingsReceived = sum(payments.filter((p) => !p.tabId && !p.enrollmentId && !p.tournamentTeamId));
    const tabsReceived = sum(payments.filter((p) => p.tabId));
    const classesReceived = sum(payments.filter((p) => p.enrollmentId));
    const tournamentsReceived = sum(payments.filter((p) => p.tournamentTeamId));
    const received = money(bookingsReceived + tabsReceived + classesReceived + tournamentsReceived + rachaTotal + otherIncome);

    const paid = await paidByBooking(played.map((b) => b.id));
    const receivables = played
      .map((b) => ({ ...b, paidAmount: paid.get(b.id) ?? 0, remaining: money(Number(b.totalPrice) - (paid.get(b.id) ?? 0)) }))
      // Only games that already started: tonight's 21h game isn't owed yet.
      .filter((b) => b.remaining > 0 && toBrazilDateTime(b.date.toISOString().slice(0, 10), b.startTime) <= new Date());

    const series: { date: string; received: number; expenses: number }[] = [];
    for (let d = from; d <= to && series.length < 92; d = addDaysIso(d, 1)) {
      series.push({ date: d, ...(byDay.get(d) ?? { received: 0, expenses: 0 }) });
    }

    const upcomingBills = await prisma.financeEntry.findMany({
      where: { quadraId, voidedAt: null, type: "DESPESA", paidAt: null, dueDate: { lte: new Date(addDaysIso(today, 7)) } },
      orderBy: { dueDate: "asc" },
      take: 20,
    });

    return {
      from,
      to,
      financeStartDate: quadra.financeStartDate,
      received,
      receivedBreakdown: { bookings: bookingsReceived, tabs: tabsReceived, classes: classesReceived, tournaments: tournamentsReceived, rachas: rachaTotal, otherIncome: money(otherIncome) },
      byMethod: [...byMethod.entries()].map(([method, total]) => ({ method, total })).sort((a, b) => b.total - a.total),
      expenses: money(expenses),
      expensesByCategory: [...expensesByCategory.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total),
      balance: money(received - expenses),
      receivablesTotal: money(receivables.reduce((s, b) => s + b.remaining, 0)),
      receivables: receivables.slice(0, 100),
      upcomingBills,
      series,
    };
  },

  listEntries(quadraId: string, filters: { from?: string; to?: string; type?: FinanceEntryType; status?: "pago" | "pendente" }) {
    return prisma.financeEntry.findMany({
      where: {
        quadraId,
        voidedAt: null,
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.status === "pago" ? { paidAt: { not: null } } : filters.status === "pendente" ? { paidAt: null } : {}),
        ...(filters.from || filters.to
          ? { dueDate: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
          : {}),
      },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
  },

  async createEntry(actor: Actor, input: EntryInput) {
    if (input.paidAt && !input.method && input.type === "RECEITA") throw new AppError("Informe a forma de recebimento");
    const entry = await prisma.financeEntry.create({
      data: {
        quadraId: actor.quadraId,
        type: input.type,
        category: input.category.trim(),
        description: input.description.trim(),
        amount: input.amount,
        dueDate: new Date(input.dueDate),
        paidAt: input.paidAt ? new Date(input.paidAt) : null,
        method: input.method ?? null,
        notes: input.notes || null,
        createdById: actor.userId,
      },
    });
    await auditService.record(actor, {
      action: "finance.create",
      entity: "finance_entry",
      entityId: entry.id,
      summary: `Lançou ${input.type === "DESPESA" ? "despesa" : "receita"} "${entry.description}" de ${fmtMoney(input.amount)}`,
    });
    return entry;
  },

  async updateEntry(actor: Actor, id: string, input: Partial<EntryInput>) {
    await findEntry(actor.quadraId, id);
    const entry = await prisma.financeEntry.update({
      where: { id },
      data: {
        category: input.category?.trim(),
        description: input.description?.trim(),
        amount: input.amount,
        dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
        paidAt: input.paidAt === undefined ? undefined : input.paidAt ? new Date(input.paidAt) : null,
        method: input.method === undefined ? undefined : input.method,
        notes: input.notes === undefined ? undefined : input.notes || null,
      },
    });
    await auditService.record(actor, {
      action: "finance.update",
      entity: "finance_entry",
      entityId: id,
      summary: `Alterou o lançamento "${entry.description}"${input.paidAt ? " (marcou como pago)" : ""}`,
    });
    return entry;
  },

  async voidEntry(actor: Actor, id: string) {
    const entry = await findEntry(actor.quadraId, id);
    await prisma.financeEntry.update({ where: { id }, data: { voidedAt: new Date() } });
    await auditService.record(actor, {
      action: "finance.void",
      entity: "finance_entry",
      entityId: id,
      summary: `Excluiu o lançamento "${entry.description}" de ${fmtMoney(money(entry.amount))}`,
    });
  },
};
