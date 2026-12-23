import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("reserva no balcão", () => {
  it("recepção reserva para um cliente novo e ele vira cliente da arena", async () => {
    const { quadra, court } = await createArena({ hourlyRate: 100 });
    const { auth } = await createStaff(quadra.id, "RECEPTION");
    const res = await request(app)
      .post("/api/reservas")
      .set(auth)
      .send({ courtId: court.id, date: dayFromToday(2), startTime: "19:00", slots: 2, customerName: "Diego", customerPhone: "(11) 91234-5678", price: 1 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ endTime: "21:00", source: "BALCAO" });
    // Reception can't change the price: two slots at R$ 100.
    expect(Number(res.body.totalPrice)).toBe(200);
    const customer = await prisma.customer.findFirstOrThrow({ where: { phone: "11912345678" } });
    expect(res.body.customerId).toBe(customer.id);
  });

  it("dono pode dar outro preço e escolher um cliente já cadastrado", async () => {
    const { court, auth } = await createArena({ hourlyRate: 100 });
    const c = await request(app).post("/api/clientes").set(auth).send({ name: "Ana", phone: "11977776666" });
    const res = await request(app)
      .post("/api/reservas")
      .set(auth)
      .send({ courtId: court.id, date: dayFromToday(2), startTime: "10:00", customerId: c.body.id, price: 80, notes: "Aniversário" });
    expect(res.status).toBe(201);
    expect(Number(res.body.totalPrice)).toBe(80);
    expect(res.body.customerName).toBe("Ana");
  });

  it("não deixa o balcão e o link pegarem o mesmo horário", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(3);
    expect((await book(slug, court.id, date, "20:00")).status).toBe(201);
    const res = await request(app).post("/api/reservas").set(auth).send({ courtId: court.id, date, startTime: "19:00", slots: 2, customerName: "Outro" });
    expect(res.status).toBe(409);
  });

  it("recusa fora do horário de funcionamento e dia que já passou", async () => {
    const { court, auth } = await createArena();
    const late = await request(app).post("/api/reservas").set(auth).send({ courtId: court.id, date: dayFromToday(1), startTime: "22:00", slots: 2, customerName: "Zé" });
    expect(late.status).toBe(400);
    const past = await request(app).post("/api/reservas").set(auth).send({ courtId: court.id, date: dayFromToday(-1), startTime: "10:00", customerName: "Zé" });
    expect(past.status).toBe(400);
  });
});

describe("agenda e remarcação", () => {
  it("agenda do dia traz quadras, horário e reservas", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(4);
    await book(slug, court.id, date, "18:00", "Léo");
    const res = await request(app).get(`/api/reservas/agenda?date=${date}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.courts[0]).toMatchObject({ id: court.id, hours: { openTime: "08:00", closeTime: "23:00" } });
    expect(res.body.bookings).toHaveLength(1);
    expect(res.body.bookings[0].customerName).toBe("Léo");
  });

  it("remarca mantendo a duração e recusa horário ocupado", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(5);
    const a = await book(slug, court.id, date, "18:00", "A");
    await book(slug, court.id, date, "20:00", "B");

    const clash = await request(app).put(`/api/reservas/${a.body.id}/remarcar`).set(auth).send({ courtId: court.id, date, startTime: "20:00" });
    expect(clash.status).toBe(409);

    const ok = await request(app).put(`/api/reservas/${a.body.id}/remarcar`).set(auth).send({ courtId: court.id, date: dayFromToday(6), startTime: "21:00" });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ startTime: "21:00", endTime: "22:00" });
    expect(await prisma.auditEvent.count({ where: { action: "booking.reschedule" } })).toBe(1);
  });
});
