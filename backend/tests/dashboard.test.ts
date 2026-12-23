import { beforeEach, describe, expect, it } from "vitest";
import { app, createArena, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

async function bookingOn(courtId: string, date: string, totalPrice: number, status: "CONFIRMADA" | "CANCELADA" = "CONFIRMADA") {
  await prisma.booking.create({
    data: { courtId, date: new Date(date), startTime: "10:00", endTime: "11:00", customerName: "C", customerPhone: "1", totalPrice, status },
  });
}

describe("faturamento do painel", () => {
  it("soma as reservas jogadas e as rachas fechadas", async () => {
    const { quadra, court, auth } = await createArena();
    await bookingOn(court.id, dayFromToday(0), 120);
    await bookingOn(court.id, dayFromToday(0), 80, "CANCELADA");
    await bookingOn(court.id, dayFromToday(3), 200); // future: not revenue yet
    await prisma.racha.create({
      data: { quadraId: quadra.id, courtValue: 100, playersCount: 10, totalValue: 150, valuePerHead: 15, status: "FECHADA" },
    });

    const res = await request(app).get("/api/dashboard/summary").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.revenueToday).toBe(270);
    expect(res.body.breakdown.today).toEqual({ total: 270, bookings: 120, bookingsCount: 1, rachas: 150 });
    expect(res.body.revenueMonth).toBeGreaterThanOrEqual(270);
  });

  it("não mistura arenas", async () => {
    const a = await createArena();
    const b = await createArena();
    await bookingOn(a.court.id, dayFromToday(0), 120);
    const res = await request(app).get("/api/dashboard/summary").set(b.auth);
    expect(res.body.revenueToday).toBe(0);
  });
});
