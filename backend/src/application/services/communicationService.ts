import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { addDaysIso, brazilTodayIso } from "../../domain/time";
import { Actor, auditService } from "./auditService";
import { paidByBooking } from "./financeService";

/**
 * Ready-to-send WhatsApp messages. Nothing is sent by the system: the panel
 * opens WhatsApp with the text filled in and a person sends it.
 */
export const TEMPLATE_KEYS = ["lembrete", "cobranca", "saudade"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const DEFAULT_TEMPLATES: Record<TemplateKey, string> = {
  lembrete: "Oi, {nome}! Passando para lembrar do seu jogo amanhã, {data}, às {hora}, na {quadra}. Te esperamos na {arena}!",
  cobranca: "Oi, {nome}! A mensalidade de {mes} do seu horário fixo na {arena} está em aberto: {valor}. Pode acertar no próximo jogo ou por aqui. Obrigado!",
  saudade: "Oi, {nome}! Faz um tempo que você não joga na {arena}. Temos horários livres essa semana, quer que eu reserve um para você?",
};

/** Customers whose last game was this many days ago show up as "sumidos". */
const INACTIVE_FROM_DAYS = 30;
const INACTIVE_TO_DAYS = 120;

const money = (v: number) => Math.round(v * 100) / 100;

function templatesOf(raw: Prisma.JsonValue | null) {
  const stored = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    TEMPLATE_KEYS.map((k) => [k, typeof stored[k] === "string" && (stored[k] as string).trim() ? (stored[k] as string) : DEFAULT_TEMPLATES[k]]),
  ) as Record<TemplateKey, string>;
}

export const communicationService = {
  async overview(quadraId: string) {
    const quadra = await prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: { name: true, messageTemplates: true } });
    const today = brazilTodayIso();
    const tomorrow = addDaysIso(today, 1);
    const month = today.slice(0, 7);
    const monthStart = new Date(`${month}-01`);
    const monthEnd = new Date(addDaysIso(`${addDaysIso(`${month}-28`, 4).slice(0, 7)}-01`, -1));

    const [reminders, monthGames, customers] = await Promise.all([
      prisma.booking.findMany({
        where: { court: { quadraId }, date: new Date(tomorrow), status: "CONFIRMADA" },
        select: { id: true, customerName: true, customerPhone: true, startTime: true, endTime: true, subscriptionId: true, court: { select: { name: true } } },
        orderBy: { startTime: "asc" },
      }),
      prisma.booking.findMany({
        where: { court: { quadraId }, status: "CONFIRMADA", subscriptionId: { not: null }, date: { gte: monthStart, lte: monthEnd } },
        select: { id: true, subscriptionId: true, totalPrice: true, date: true, subscription: { select: { customerName: true, customerPhone: true, status: true } } },
      }),
      prisma.customer.findMany({
        where: { quadraId, anonymizedAt: null, phone: { not: null }, subscriptions: { none: { status: "ATIVA" } } },
        select: { id: true, name: true, phone: true, bookings: { where: { status: "CONFIRMADA" }, select: { date: true }, orderBy: { date: "desc" }, take: 1 } },
      }),
    ]);

    // Only games already played (or today) are charged as overdue.
    const due = monthGames.filter((g) => g.date <= new Date(today) && g.subscription?.status === "ATIVA");
    const paid = await paidByBooking(due.map((g) => g.id));
    const bySub = new Map<string, { subscriptionId: string; customerName: string; customerPhone: string; remaining: number; games: number }>();
    for (const g of due) {
      const remaining = Number(g.totalPrice) - (paid.get(g.id) ?? 0);
      if (remaining <= 0) continue;
      const cur = bySub.get(g.subscriptionId!) ?? {
        subscriptionId: g.subscriptionId!,
        customerName: g.subscription!.customerName,
        customerPhone: g.subscription!.customerPhone,
        remaining: 0,
        games: 0,
      };
      cur.remaining = money(cur.remaining + remaining);
      cur.games += 1;
      bySub.set(g.subscriptionId!, cur);
    }

    const lower = new Date(addDaysIso(today, -INACTIVE_TO_DAYS));
    const upper = new Date(addDaysIso(today, -INACTIVE_FROM_DAYS));
    const inactive = customers
      .filter((c) => c.bookings[0] && c.bookings[0].date >= lower && c.bookings[0].date <= upper)
      .map((c) => ({ customerId: c.id, name: c.name, phone: c.phone!, lastGame: c.bookings[0].date.toISOString().slice(0, 10) }))
      .sort((a, b) => b.lastGame.localeCompare(a.lastGame))
      .slice(0, 50);

    return {
      arenaName: quadra.name,
      month,
      tomorrow,
      templates: templatesOf(quadra.messageTemplates),
      defaults: DEFAULT_TEMPLATES,
      reminders: reminders.map((b) => ({ ...b, courtName: b.court.name, court: undefined })),
      dues: [...bySub.values()].sort((a, b) => b.remaining - a.remaining),
      inactive,
    };
  },

  async saveTemplates(actor: Actor, input: Partial<Record<TemplateKey, string>>) {
    const quadra = await prisma.quadra.findUniqueOrThrow({ where: { id: actor.quadraId }, select: { messageTemplates: true } });
    const next = { ...templatesOf(quadra.messageTemplates), ...input };
    await prisma.$transaction(async (tx) => {
      await tx.quadra.update({ where: { id: actor.quadraId }, data: { messageTemplates: next } });
      await auditService.record(actor, { action: "arena.templates", entity: "arena", entityId: actor.quadraId, summary: "Alterou os modelos de mensagem" }, tx);
    });
    return next;
  },
};
