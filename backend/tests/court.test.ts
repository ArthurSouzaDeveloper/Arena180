import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("cadastrar quadra", () => {
  it("aceita os campos opcionais vazios, como a tela envia", async () => {
    const { auth } = await createArena();
    const res = await request(app)
      .post("/api/courts")
      .set(auth)
      .send({ name: "Society 2", hourlyRate: 150.5, slotMinutes: 60, extraBlockMinutes: 0, mensalistaHourlyRate: null, sport: null, description: null });
    expect(res.status).toBe(201);
  });

  it("recusa preço acima do limite", async () => {
    const { auth } = await createArena();
    const res = await request(app).post("/api/courts").set(auth).send({ name: "Cara", hourlyRate: 1e9, slotMinutes: 60 });
    expect(res.status).toBe(400);
  });
});

describe("excluir quadra", () => {
  it("apaga de vez uma quadra que nunca teve reserva", async () => {
    const { court, auth } = await createArena();
    const res = await request(app).delete(`/api/courts/${court.id}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ archived: false });
    expect(await prisma.court.count({ where: { id: court.id } })).toBe(0);
  });

  it("arquiva a quadra com histórico e mantém as reservas", async () => {
    const { court, auth } = await createArena();
    // A booking that was already played.
    await prisma.booking.create({
      data: {
        courtId: court.id,
        date: new Date(dayFromToday(-3)),
        startTime: "19:00",
        endTime: "20:00",
        customerName: "Antigo",
        customerPhone: "11",
        totalPrice: 120,
        status: "CONFIRMADA",
      },
    });

    const res = await request(app).delete(`/api/courts/${court.id}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ archived: true });
    expect(await prisma.booking.count({ where: { courtId: court.id } })).toBe(1);

    const stored = await prisma.court.findUnique({ where: { id: court.id } });
    expect(stored?.archivedAt).not.toBeNull();
    expect(stored?.active).toBe(false);

    const list = await request(app).get("/api/courts").set(auth);
    expect(list.body.map((c: { id: string }) => c.id)).not.toContain(court.id);
  });

  it("recusa excluir quadra com reserva futura", async () => {
    const { slug, court, auth } = await createArena();
    await book(slug, court.id, dayFromToday(4), "18:00");
    const res = await request(app).delete(`/api/courts/${court.id}`).set(auth);
    expect(res.status).toBe(409);
    expect(await prisma.court.count({ where: { id: court.id, archivedAt: null } })).toBe(1);
  });

  it("o banco impede apagar uma quadra que tem reservas", async () => {
    const { slug, court } = await createArena();
    await book(slug, court.id, dayFromToday(4), "18:00");
    await expect(prisma.court.delete({ where: { id: court.id } })).rejects.toThrow();
  });
});

describe("bloqueios", () => {
  it("recusa bloqueio por cima de reserva confirmada", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(6);
    await book(slug, court.id, date, "19:00", "Rafael");

    const partial = await request(app)
      .post(`/api/courts/${court.id}/blocks`)
      .set(auth)
      .send({ date, startTime: "18:30", endTime: "19:30", reason: "Manutenção" });
    expect(partial.status).toBe(409);
    expect(partial.body.message).toContain("19:00");

    const fullDay = await request(app).post(`/api/courts/${court.id}/blocks`).set(auth).send({ date });
    expect(fullDay.status).toBe(409);
    expect(await prisma.courtBlock.count()).toBe(0);
  });

  it("aceita bloqueio que não encosta nas reservas", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(6);
    await book(slug, court.id, date, "19:00");
    const res = await request(app)
      .post(`/api/courts/${court.id}/blocks`)
      .set(auth)
      .send({ date, startTime: "08:00", endTime: "12:00" });
    expect(res.status).toBe(201);
  });

  it("exige início e fim juntos", async () => {
    const { court, auth } = await createArena();
    const res = await request(app)
      .post(`/api/courts/${court.id}/blocks`)
      .set(auth)
      .send({ date: dayFromToday(6), startTime: "08:00" });
    expect(res.status).toBe(400);
  });
});
