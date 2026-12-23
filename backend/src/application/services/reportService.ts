import { prisma } from "../../config/database";
import { AppError } from "../../domain/errors";
import { addDaysIso, weekdayOfIso } from "../../domain/time";

const money = (v: number) => Math.round(v * 100) / 100;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const MAX_DAYS = 366;

/**
 * Numbers for the owner: how full the courts were, where the money came from,
 * who plays most, and what sells at the bar. Booked values (what was sold),
 * not cash received: the cash view lives in the finance module.
 */
export const reportService = {
  async overview(quadraId: string, from: string, to: string) {
    if (to < from) throw new AppError("A data final é antes da inicial");
    const days: string[] = [];
    for (let d = from; d <= to; d = addDaysIso(d, 1)) {
      days.push(d);
      if (days.length > MAX_DAYS) throw new AppError("Escolha um período de até 1 ano");
    }
    const dayFrom = new Date(from);
    const dayTo = new Date(to);
    const instantFrom = new Date(`${from}T00:00:00-03:00`);
    const instantTo = new Date(`${addDaysIso(to, 1)}T00:00:00-03:00`);

    const [courts, bookings, tabItems, rachaItems, newCustomers] = await Promise.all([
      prisma.court.findMany({
        where: { quadraId, archivedAt: null },
        select: { id: true, name: true, hours: true, blocks: { where: { date: { gte: dayFrom, lte: dayTo } } } },
        orderBy: { name: "asc" },
      }),
      prisma.booking.findMany({
        where: { court: { quadraId }, date: { gte: dayFrom, lte: dayTo } },
        select: {
          courtId: true,
          date: true,
          startTime: true,
          endTime: true,
          totalPrice: true,
          status: true,
          source: true,
          subscriptionId: true,
          customerId: true,
          customerName: true,
          noShowAt: true,
        },
      }),
      prisma.tabItem.findMany({
        where: { canceledAt: null, tab: { quadraId, status: { not: "CANCELADA" } }, createdAt: { gte: instantFrom, lt: instantTo } },
        select: { name: true, unitPrice: true, quantity: true, productId: true },
      }),
      prisma.rachaItem.findMany({
        where: { racha: { quadraId, status: "FECHADA", playedAt: { gte: instantFrom, lt: instantTo } } },
        select: { name: true, unitPrice: true, quantity: true, productId: true },
      }),
      prisma.customer.count({ where: { quadraId, anonymizedAt: null, createdAt: { gte: instantFrom, lt: instantTo } } }),
    ]);

    // Occupancy: open hours of each court (minus blocks) against booked hours.
    const capacity: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
    const used: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
    const byCourt = new Map(courts.map((c) => [c.id, { courtId: c.id, name: c.name, openMinutes: 0, bookedMinutes: 0, revenue: 0, games: 0 }]));
    const openHours = new Map<string, Set<number>>(); // `${courtId}|${day}` -> hours open

    for (const c of courts) {
      for (const day of days) {
        const wd = weekdayOfIso(day);
        const h = c.hours.find((x) => x.weekday === wd);
        if (!h || h.closed) continue;
        const blocks = c.blocks.filter((b) => b.date.toISOString().slice(0, 10) === day);
        if (blocks.some((b) => !b.startTime)) continue;
        const open = new Set<number>();
        for (let m = toMin(h.openTime); m + 60 <= toMin(h.closeTime); m += 60) {
          const hh = Math.floor(m / 60);
          const blocked = blocks.some((b) => toMin(b.startTime!) < m + 60 && m < toMin(b.endTime!));
          if (blocked) continue;
          open.add(hh);
          capacity[wd][hh] += 1;
        }
        openHours.set(`${c.id}|${day}`, open);
        byCourt.get(c.id)!.openMinutes += open.size * 60;
      }
    }

    const confirmed = bookings.filter((b) => b.status === "CONFIRMADA");
    const bySource = { online: 0, balcao: 0, mensalistas: 0 };
    const customers = new Map<string, { customerId: string; name: string; games: number; total: number }>();
    for (const b of confirmed) {
      const day = b.date.toISOString().slice(0, 10);
      const wd = weekdayOfIso(day);
      const value = Number(b.totalPrice);
      const court = byCourt.get(b.courtId);
      if (court) {
        court.bookedMinutes += toMin(b.endTime) - toMin(b.startTime);
        court.revenue = money(court.revenue + value);
        court.games += 1;
      }
      const open = openHours.get(`${b.courtId}|${day}`);
      for (let hh = Math.floor(toMin(b.startTime) / 60); hh * 60 < toMin(b.endTime); hh++) {
        if (open?.has(hh)) used[wd][hh] += 1;
      }
      if (b.subscriptionId) bySource.mensalistas = money(bySource.mensalistas + value);
      else if (b.source === "BALCAO") bySource.balcao = money(bySource.balcao + value);
      else bySource.online = money(bySource.online + value);
      if (b.customerId) {
        const cur = customers.get(b.customerId) ?? { customerId: b.customerId, name: b.customerName, games: 0, total: 0 };
        cur.games += 1;
        cur.total = money(cur.total + value);
        customers.set(b.customerId, cur);
      }
    }

    const products = new Map<string, { name: string; quantity: number; total: number }>();
    let barTotal = 0;
    for (const i of [...tabItems, ...rachaItems]) {
      const key = i.productId ?? `avulso:${i.name.toLowerCase()}`;
      const cur = products.get(key) ?? { name: i.name, quantity: 0, total: 0 };
      const value = Number(i.unitPrice) * i.quantity;
      cur.quantity += i.quantity;
      cur.total = money(cur.total + value);
      products.set(key, cur);
      barTotal = money(barTotal + value);
    }

    const totalOpen = [...byCourt.values()].reduce((s, c) => s + c.openMinutes, 0);
    const totalBooked = [...byCourt.values()].reduce((s, c) => s + c.bookedMinutes, 0);
    const played = confirmed.filter((b) => b.date <= new Date());
    const heatmap: { weekday: number; hour: number; rate: number }[] = [];
    for (let wd = 0; wd < 7; wd++) {
      for (let hh = 0; hh < 24; hh++) {
        if (capacity[wd][hh] > 0) heatmap.push({ weekday: wd, hour: hh, rate: Math.round((used[wd][hh] / capacity[wd][hh]) * 100) });
      }
    }

    return {
      from,
      to,
      occupancy: totalOpen ? Math.round((totalBooked / totalOpen) * 100) : 0,
      games: confirmed.length,
      bookedRevenue: money(bySource.online + bySource.balcao + bySource.mensalistas),
      barRevenue: barTotal,
      bySource,
      cancellations: bookings.filter((b) => b.status === "CANCELADA").length,
      noShows: played.filter((b) => b.noShowAt).length,
      noShowRate: played.length ? Math.round((played.filter((b) => b.noShowAt).length / played.length) * 1000) / 10 : 0,
      newCustomers,
      courts: [...byCourt.values()].map((c) => ({
        courtId: c.courtId,
        name: c.name,
        games: c.games,
        revenue: c.revenue,
        occupancy: c.openMinutes ? Math.round((c.bookedMinutes / c.openMinutes) * 100) : 0,
      })),
      heatmap,
      topCustomers: [...customers.values()].sort((a, b) => b.total - a.total || b.games - a.games).slice(0, 10),
      topProducts: [...products.values()].sort((a, b) => b.total - a.total).slice(0, 10),
    };
  },
};
