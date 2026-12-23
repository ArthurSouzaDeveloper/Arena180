import { prisma } from "../../config/database";
import { addDaysIso, brazilTodayIso, toBrazilDateTime, weekdayOfIso } from "../../domain/time";

interface Period {
  /** First calendar day of the period (YYYY-MM-DD, Brazil time). */
  from: string;
  /** Last calendar day of the period, inclusive. */
  to: string;
}

// Bookings are paid at the arena, so a confirmed booking counts as revenue on
// the day it is played, and only once that day has arrived. Rachas count on
// the day they were closed. All boundaries are Brazil calendar days, so a
// sale at 22h does not slip into tomorrow on a UTC server.
async function bookingRevenue(quadraId: string, { from, to }: Period) {
  const result = await prisma.booking.aggregate({
    where: {
      court: { quadraId },
      status: "CONFIRMADA",
      date: { gte: new Date(from), lte: new Date(to) },
    },
    _sum: { totalPrice: true },
    _count: true,
  });
  return { total: Number(result._sum.totalPrice ?? 0), count: result._count };
}

async function rachaRevenue(quadraId: string, { from, to }: Period) {
  const result = await prisma.racha.aggregate({
    where: {
      quadraId,
      status: "FECHADA",
      playedAt: { gte: toBrazilDateTime(from), lt: toBrazilDateTime(addDaysIso(to, 1)) },
    },
    _sum: { totalValue: true },
  });
  return Number(result._sum.totalValue ?? 0);
}

async function revenue(quadraId: string, period: Period) {
  const [bookings, rachas] = await Promise.all([bookingRevenue(quadraId, period), rachaRevenue(quadraId, period)]);
  return {
    total: Math.round((bookings.total + rachas) * 100) / 100,
    bookings: bookings.total,
    bookingsCount: bookings.count,
    rachas,
  };
}

export function dashboardPeriods(now: Date = new Date()) {
  const today = brazilTodayIso(now);
  return {
    today: { from: today, to: today },
    week: { from: addDaysIso(today, -weekdayOfIso(today)), to: today },
    month: { from: `${today.slice(0, 8)}01`, to: today },
  };
}

export const dashboardService = {
  async summary(quadraId: string) {
    const periods = dashboardPeriods();

    const [today, week, month, totalRachas] = await Promise.all([
      revenue(quadraId, periods.today),
      revenue(quadraId, periods.week),
      revenue(quadraId, periods.month),
      prisma.racha.count({ where: { quadraId, status: "FECHADA" } }),
    ]);

    return {
      revenueToday: today.total,
      revenueWeek: week.total,
      revenueMonth: month.total,
      breakdown: { today, week, month },
      totalRachas,
    };
  },
};
