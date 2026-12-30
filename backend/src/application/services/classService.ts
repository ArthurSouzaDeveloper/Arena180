import { EnrollmentPlan, PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";
import { addDaysIso, brazilTodayIso, overlaps, weekdayOfIso } from "../../domain/time";
import { logger } from "../../infrastructure/logging/logger";
import { Actor, auditService } from "./auditService";
import { openSessionId } from "./cashService";
import { customerService } from "./customerService";
import { METHOD_LABELS } from "./financeService";

const log = logger.child({ component: "classService" });
const FIRST_WINDOW_DAYS = 30;
const EXTEND_HORIZON_DAYS = 60;
const ACTIVE = ["CONFIRMADA", "PENDENTE_PAGAMENTO"] as const;
const money = (v: number) => Math.round(v * 100) / 100;
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDate = (iso: string) => iso.split("-").reverse().join("/");

interface GroupInput {
  name: string;
  teacherId?: string | null;
  courtId: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  capacity: number;
  monthlyPrice: number;
  classPrice?: number | null;
}

type Group = { id: string; name: string; courtId: string; weekdays: number[]; startTime: string; endTime: string; teacher?: { phone: string | null } | null };

function datesFor(weekdays: number[], from: string, days: number) {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDaysIso(from, i);
    if (weekdays.includes(weekdayOfIso(d))) out.push(d);
  }
  return out;
}

/** Why a class can't use the court on a date, or null if it can. */
async function conflictOn(tx: Prisma.TransactionClient, g: Group, date: string) {
  const day = new Date(date);
  const blocks = await tx.courtBlock.findMany({ where: { courtId: g.courtId, date: day } });
  if (blocks.some((b) => !b.startTime || !b.endTime || overlaps(g.startTime, g.endTime, b.startTime, b.endTime))) return "bloqueada";
  const hours = await tx.courtHours.findUnique({ where: { courtId_weekday: { courtId: g.courtId, weekday: weekdayOfIso(date) } } });
  if (!hours || hours.closed || g.startTime < hours.openTime || g.endTime > hours.closeTime) return "fechada";
  const existing = await tx.booking.findMany({ where: { courtId: g.courtId, date: day, status: { in: [...ACTIVE] } } });
  if (existing.some((b) => overlaps(g.startTime, g.endTime, b.startTime, b.endTime))) return "ocupada";
  return null;
}

function classBooking(g: Group, date: string) {
  return {
    courtId: g.courtId,
    date: new Date(date),
    startTime: g.startTime,
    endTime: g.endTime,
    customerName: `Aula: ${g.name}`,
    customerPhone: g.teacher?.phone ?? "",
    totalPrice: 0,
    status: "CONFIRMADA" as const,
    source: "BALCAO" as const,
    classGroupId: g.id,
  };
}

async function findGroup(quadraId: string, id: string) {
  const g = await prisma.classGroup.findFirst({ where: { id, quadraId }, include: { teacher: true, court: { select: { name: true } } } });
  if (!g) throw new NotFoundError("Turma não encontrada");
  return g;
}

async function findEnrollment(quadraId: string, id: string) {
  const e = await prisma.classEnrollment.findFirst({ where: { id, classGroup: { quadraId } }, include: { classGroup: true, customer: true } });
  if (!e) throw new NotFoundError("Aluno não encontrado nessa turma");
  return e;
}

export const classService = {
  // Teachers -----------------------------------------------------------------
  listTeachers(quadraId: string) {
    return prisma.teacher.findMany({ where: { quadraId }, orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { classes: { where: { endedAt: null } } } } } });
  },

  async saveTeacher(actor: Actor, id: string | null, input: { name: string; phone?: string | null; active?: boolean }) {
    const phone = input.phone ? normalizePhone(input.phone) : null;
    if (phone && !isValidPhone(phone)) throw new AppError(PHONE_ERROR);
    if (id) {
      const t = await prisma.teacher.findFirst({ where: { id, quadraId: actor.quadraId } });
      if (!t) throw new NotFoundError("Professor não encontrado");
      return prisma.teacher.update({ where: { id }, data: { name: input.name.trim(), phone, active: input.active } });
    }
    const created = await prisma.teacher.create({ data: { quadraId: actor.quadraId, name: input.name.trim(), phone } });
    await auditService.record(actor, { action: "teacher.create", entity: "teacher", entityId: created.id, summary: `Cadastrou o professor ${created.name}` });
    return created;
  },

  // Classes ------------------------------------------------------------------
  async list(quadraId: string) {
    const groups = await prisma.classGroup.findMany({
      where: { quadraId, endedAt: null },
      include: {
        teacher: { select: { id: true, name: true } },
        court: { select: { name: true } },
        _count: { select: { enrollments: { where: { endedAt: null } } } },
      },
      orderBy: [{ startTime: "asc" }, { name: "asc" }],
    });
    const next = await prisma.booking.groupBy({
      by: ["classGroupId"],
      where: { classGroupId: { in: groups.map((g) => g.id) }, status: "CONFIRMADA", date: { gte: new Date(brazilTodayIso()) } },
      _min: { date: true },
    });
    const nextBy = new Map(next.map((n) => [n.classGroupId, n._min.date]));
    return groups.map(({ _count, ...g }) => ({
      ...g,
      monthlyPrice: Number(g.monthlyPrice),
      classPrice: g.classPrice === null ? null : Number(g.classPrice),
      students: _count.enrollments,
      nextDate: nextBy.get(g.id)?.toISOString().slice(0, 10) ?? null,
    }));
  },

  async get(quadraId: string, id: string, month = brazilTodayIso().slice(0, 7)) {
    const g = await findGroup(quadraId, id);
    const [enrollments, sessions] = await Promise.all([
      prisma.classEnrollment.findMany({
        where: { classGroupId: id, endedAt: null },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          payments: { where: { voidedAt: null, period: month }, select: { amount: true } },
          _count: { select: { attendances: { where: { present: true } } } },
        },
        orderBy: { customer: { name: "asc" } },
      }),
      prisma.booking.findMany({
        where: { classGroupId: id, status: "CONFIRMADA", date: { gte: new Date(addDaysIso(brazilTodayIso(), -21)), lte: new Date(addDaysIso(brazilTodayIso(), 14)) } },
        select: { id: true, date: true, startTime: true, endTime: true, attendances: { select: { enrollmentId: true, present: true } } },
        orderBy: { date: "asc" },
      }),
    ]);
    return {
      ...g,
      monthlyPrice: Number(g.monthlyPrice),
      classPrice: g.classPrice === null ? null : Number(g.classPrice),
      month,
      students: enrollments.map(({ payments, _count, ...e }) => ({
        ...e,
        presences: _count.attendances,
        paidThisMonth: e.plan === "MENSAL" ? money(payments.reduce((s, p) => s + Number(p.amount), 0)) >= Number(g.monthlyPrice) : null,
      })),
      sessions: sessions.map((s) => ({ ...s, date: s.date.toISOString().slice(0, 10) })),
    };
  },

  async create(actor: Actor, input: GroupInput) {
    if (input.endTime <= input.startTime) throw new AppError("O horário de fim tem que ser depois do início");
    if (input.weekdays.length === 0) throw new AppError("Escolha pelo menos um dia da semana");
    const court = await prisma.court.findFirst({ where: { id: input.courtId, quadraId: actor.quadraId, archivedAt: null, active: true } });
    if (!court) throw new NotFoundError("Quadra não encontrada");
    let teacher = null;
    if (input.teacherId) {
      teacher = await prisma.teacher.findFirst({ where: { id: input.teacherId, quadraId: actor.quadraId, active: true } });
      if (!teacher) throw new NotFoundError("Professor não encontrado");
    }
    const dates = datesFor(input.weekdays, brazilTodayIso(), FIRST_WINDOW_DAYS);

    try {
      const created = await prisma.$transaction(
        async (tx) => {
          const g = await tx.classGroup.create({
            data: {
              quadraId: actor.quadraId,
              name: input.name.trim(),
              teacherId: teacher?.id ?? null,
              courtId: court.id,
              weekdays: [...new Set(input.weekdays)].sort(),
              startTime: input.startTime,
              endTime: input.endTime,
              capacity: input.capacity,
              monthlyPrice: input.monthlyPrice,
              classPrice: input.classPrice ?? null,
            },
          });
          const group = { ...g, teacher };
          for (const d of dates) {
            const why = await conflictOn(tx, group, d);
            if (why) throw new ConflictError(`A ${court.name} está ${why} em ${fmtDate(d)} nesse horário`);
          }
          await tx.booking.createMany({ data: dates.map((d) => classBooking(group, d)) });
          return g;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      await auditService.record(actor, { action: "class.create", entity: "class", entityId: created.id, summary: `Criou a turma ${created.name} em ${court.name}` });
      return created;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictError("Um dos horários acabou de ser reservado. Tente novamente.");
      }
      throw err;
    }
  },

  /** Ends a class: future court time is freed, history stays. */
  async end(actor: Actor, id: string) {
    const g = await findGroup(actor.quadraId, id);
    if (g.endedAt) throw new AppError("Essa turma já foi encerrada");
    await prisma.$transaction(async (tx) => {
      await tx.classGroup.update({ where: { id }, data: { endedAt: new Date() } });
      await tx.booking.updateMany({ where: { classGroupId: id, date: { gt: new Date(brazilTodayIso()) }, status: "CONFIRMADA" }, data: { status: "CANCELADA" } });
      await tx.classEnrollment.updateMany({ where: { classGroupId: id, endedAt: null }, data: { endedAt: new Date() } });
      await auditService.record(actor, { action: "class.end", entity: "class", entityId: id, summary: `Encerrou a turma ${g.name}` }, tx);
    });
  },

  /** Keeps 60 days of classes on the agenda. A taken date is skipped, never double-booked. */
  async extendOccurrences() {
    const groups = await prisma.classGroup.findMany({ where: { endedAt: null }, include: { teacher: true } });
    const today = brazilTodayIso();
    for (const g of groups) {
      const needed = datesFor(g.weekdays, today, EXTEND_HORIZON_DAYS);
      const existing = await prisma.booking.findMany({ where: { classGroupId: g.id, date: { in: needed.map((d) => new Date(d)) } }, select: { date: true } });
      const have = new Set(existing.map((b) => b.date.toISOString().slice(0, 10)));
      for (const d of needed.filter((x) => !have.has(x))) {
        try {
          await prisma.$transaction(
            async (tx) => {
              const why = await conflictOn(tx, g, d);
              if (why) {
                log.warn({ classGroupId: g.id, date: d, reason: why }, "Aula não criada: horário indisponível");
                return;
              }
              await tx.booking.create({ data: classBooking(g, d) });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
          );
        } catch (err) {
          if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034")) throw err;
        }
      }
    }
  },

  // Students -----------------------------------------------------------------
  async enroll(actor: Actor, groupId: string, input: { customerId?: string; customerName?: string; customerPhone?: string; plan: EnrollmentPlan }) {
    const g = await findGroup(actor.quadraId, groupId);
    if (g.endedAt) throw new AppError("Essa turma foi encerrada");
    if (input.plan === "PACOTE" && g.classPrice === null) throw new AppError("Essa turma não vende pacote de aulas");
    return prisma.$transaction(
      async (tx) => {
        const count = await tx.classEnrollment.count({ where: { classGroupId: groupId, endedAt: null } });
        if (count >= g.capacity) throw new ConflictError(`A turma está cheia (${g.capacity} alunos)`);
        let customerId: string;
        if (input.customerId) {
          customerId = input.customerId;
          const c = await tx.customer.findFirst({ where: { id: customerId, quadraId: actor.quadraId, anonymizedAt: null } });
          if (!c) throw new NotFoundError("Cliente não encontrado");
        } else {
          const name = input.customerName?.trim();
          if (!name || name.length < 2) throw new AppError("Informe o nome do aluno");
          const phone = normalizePhone(input.customerPhone);
          if (!phone) throw new AppError("Informe o celular do aluno com DDD");
          if (!isValidPhone(phone)) throw new AppError(PHONE_ERROR);
          const linked = await customerService.linkByPhone(tx, actor.quadraId, name, phone);
          if (!linked) throw new AppError("Informe o celular do aluno com DDD");
          customerId = linked;
        }
        const already = await tx.classEnrollment.findFirst({ where: { classGroupId: groupId, customerId, endedAt: null } });
        if (already) throw new ConflictError("Esse aluno já está na turma");
        const e = await tx.classEnrollment.create({ data: { classGroupId: groupId, customerId, plan: input.plan }, include: { customer: true } });
        await auditService.record(actor, { action: "class.enroll", entity: "class", entityId: groupId, summary: `Matriculou ${e.customer.name} na turma ${g.name}` }, tx);
        return e;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  async unenroll(actor: Actor, enrollmentId: string) {
    const e = await findEnrollment(actor.quadraId, enrollmentId);
    if (e.endedAt) throw new AppError("Esse aluno já saiu da turma");
    await prisma.$transaction(async (tx) => {
      await tx.classEnrollment.update({ where: { id: enrollmentId }, data: { endedAt: new Date() } });
      await auditService.record(actor, { action: "class.unenroll", entity: "class", entityId: e.classGroupId, summary: `Tirou ${e.customer.name} da turma ${e.classGroup.name}` }, tx);
    });
  },

  /**
   * Records who came to one class. A student on a package uses one class
   * when marked present, and gets it back if the mark is undone.
   */
  async attendance(actor: Actor, bookingId: string, marks: { enrollmentId: string; present: boolean }[]) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, classGroup: { quadraId: actor.quadraId } } });
    if (!booking || !booking.classGroupId) throw new NotFoundError("Aula não encontrada");
    return prisma.$transaction(
      async (tx) => {
        for (const m of marks) {
          const e = await tx.classEnrollment.findFirst({ where: { id: m.enrollmentId, classGroupId: booking.classGroupId! }, include: { customer: true } });
          if (!e) throw new NotFoundError("Aluno não encontrado nessa turma");
          const prev = await tx.classAttendance.findUnique({ where: { bookingId_enrollmentId: { bookingId, enrollmentId: e.id } } });
          const wasPresent = prev?.present ?? false;
          if (e.plan === "PACOTE" && m.present !== wasPresent) {
            if (m.present && e.credits <= 0) throw new ConflictError(`${e.customer.name} não tem mais aulas no pacote`);
            await tx.classEnrollment.update({ where: { id: e.id }, data: { credits: { increment: m.present ? -1 : 1 } } });
          }
          await tx.classAttendance.upsert({
            where: { bookingId_enrollmentId: { bookingId, enrollmentId: e.id } },
            create: { bookingId, enrollmentId: e.id, present: m.present },
            update: { present: m.present },
          });
        }
        return tx.classAttendance.findMany({ where: { bookingId } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  /** A monthly fee for a month, or a package of classes. Money goes through the open cash session like any payment. */
  async receive(actor: Actor, enrollmentId: string, input: { method: PaymentMethod; month?: string; classes?: number }) {
    const e = await findEnrollment(actor.quadraId, enrollmentId);
    const g = e.classGroup;
    try {
      return await prisma.$transaction(
        async (tx) => {
          let amount: number;
          let period: string | null = null;
          let summary: string;
          if (e.plan === "MENSAL") {
            if (!input.month) throw new AppError("Informe o mês da mensalidade");
            const paid = await tx.payment.aggregate({ where: { enrollmentId, period: input.month, voidedAt: null }, _sum: { amount: true } });
            amount = money(Number(g.monthlyPrice) - Number(paid._sum.amount ?? 0));
            if (amount <= 0) throw new AppError("Essa mensalidade já está paga");
            period = input.month;
            summary = `Recebeu ${fmtMoney(amount)} (${METHOD_LABELS[input.method]}) da mensalidade de ${e.customer.name} na turma ${g.name}, ${input.month.split("-").reverse().join("/")}`;
          } else {
            const classes = input.classes ?? 0;
            if (classes < 1) throw new AppError("Informe quantas aulas o pacote tem");
            amount = money(Number(g.classPrice ?? 0) * classes);
            await tx.classEnrollment.update({ where: { id: enrollmentId }, data: { credits: { increment: classes } } });
            summary = `Vendeu pacote de ${classes} aulas da turma ${g.name} para ${e.customer.name} por ${fmtMoney(amount)} (${METHOD_LABELS[input.method]})`;
          }
          const payment = await tx.payment.create({
            data: {
              quadraId: actor.quadraId,
              enrollmentId,
              amount,
              method: input.method,
              period,
              notes: e.plan === "PACOTE" ? `Pacote de ${input.classes} aulas` : `Mensalidade ${input.month}`,
              cashSessionId: await openSessionId(tx, actor.quadraId),
              receivedById: actor.userId,
              receivedBy: actor.userName,
            },
          });
          await auditService.record(actor, { action: "payment.create", entity: "class", entityId: g.id, summary }, tx);
          return payment;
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
};
