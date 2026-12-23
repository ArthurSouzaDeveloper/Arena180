import { beforeEach, describe, expect, it } from "vitest";
import { addDaysIso, brazilTodayIso, weekdayOfIso } from "../src/domain/time";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("relatórios", () => {
  it("ocupação, receita por origem e mais assíduos; recepção não acessa", async () => {
    const { quadra, slug, court, auth } = await createArena();
    const day = dayFromToday(1);
    await book(slug, court.id, day, "18:00", "Ana", "11911110000");
    await book(slug, court.id, day, "19:00", "Ana", "11911110000");
    await request(app).post("/api/reservas").set(auth).send({ courtId: court.id, date: day, startTime: "20:00", slots: 1, customerName: "Beto" });
    const cancelled = await book(slug, court.id, day, "21:00", "Caio", "11933330000");
    await request(app).put(`/api/reservas/${court.id}/${cancelled.body.id}/cancel`).set(auth);

    const res = await request(app).get(`/api/relatorios?from=${day}&to=${day}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.games).toBe(3);
    expect(res.body.cancellations).toBe(1);
    expect(res.body.bySource).toEqual({ online: 240, balcao: 120, mensalistas: 0 });
    // The test court opens 08–23: 15 hours, 3 booked.
    expect(res.body.occupancy).toBe(20);
    expect(res.body.topCustomers[0]).toMatchObject({ name: "Ana", games: 2, total: 240 });
    const cell = res.body.heatmap.find((h: { weekday: number; hour: number }) => h.weekday === weekdayOfIso(day) && h.hour === 18);
    expect(cell.rate).toBe(100);

    const reception = await createStaff(quadra.id, "RECEPTION");
    expect((await request(app).get(`/api/relatorios?from=${day}&to=${day}`).set(reception.auth)).status).toBe(403);
  });
});

describe("comunicação", () => {
  it("lista lembretes de amanhã, mensalidades em aberto e clientes sumidos com modelo editável", async () => {
    const { slug, court, auth, quadra } = await createArena({ mensalistaHourlyRate: 100 });
    await book(slug, court.id, dayFromToday(1), "18:00", "Ana", "11911110000");

    // A mensalista with a game played earlier this month and not paid.
    const sub = await request(app)
      .post("/api/mensalistas")
      .set(auth)
      .send({ courtId: court.id, weekday: weekdayOfIso(dayFromToday(2)), startTime: "20:00", customerName: "Duda", customerPhone: "11922221111" });
    const today = brazilTodayIso();
    if (today.slice(8) !== "01") {
      await prisma.booking.create({
        data: { courtId: court.id, date: new Date(`${today.slice(0, 7)}-01`), startTime: "07:00", endTime: "08:00", customerName: "Duda", customerPhone: "11922221111", totalPrice: 100, subscriptionId: sub.body.id },
      });
    }

    // Someone who last played 45 days ago.
    const old = await request(app).post("/api/clientes").set(auth).send({ name: "Sumido", phone: "11944440000" });
    await prisma.booking.create({
      data: { courtId: court.id, customerId: old.body.id, date: new Date(addDaysIso(today, -45)), startTime: "10:00", endTime: "11:00", customerName: "Sumido", customerPhone: "11944440000", totalPrice: 120 },
    });

    const res = await request(app).get("/api/comunicacao").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.reminders.map((r: { customerName: string }) => r.customerName)).toContain("Ana");
    if (today.slice(8) !== "01") expect(res.body.dues[0]).toMatchObject({ customerName: "Duda", remaining: 100 });
    expect(res.body.inactive.map((c: { name: string }) => c.name)).toEqual(["Sumido"]);

    const reception = await createStaff(quadra.id, "RECEPTION");
    expect((await request(app).get("/api/comunicacao").set(reception.auth)).status).toBe(200);
    expect((await request(app).put("/api/comunicacao/modelos").set(reception.auth).send({ lembrete: "Oi {nome}, até amanhã!" })).status).toBe(403);
    const saved = await request(app).put("/api/comunicacao/modelos").set(auth).send({ lembrete: "Oi {nome}, até amanhã!" });
    expect(saved.body.lembrete).toBe("Oi {nome}, até amanhã!");
    expect(saved.body.saudade).toContain("{nome}");
  });
});
