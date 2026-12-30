import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("reservas públicas", () => {
  it("cria a reserva confirmada com o preço do horário", async () => {
    const { slug, court } = await createArena({ hourlyRate: 150, slotMinutes: 90 });
    const res = await book(slug, court.id, dayFromToday(7), "18:00");
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("CONFIRMADA");
    expect(res.body.endTime).toBe("19:30");
    // The price is per slot: a 90-minute slot at R$ 150 costs R$ 150, as the public page shows.
    expect(Number(res.body.totalPrice)).toBe(150);
  });

  it("recusa celular inválido na reserva online", async () => {
    const { slug, court } = await createArena();
    const res = await book(slug, court.id, dayFromToday(7), "18:00", "Cliente", "1199999000012");
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Telefone inválido/);
  });

  it("recusa o mesmo horário duas vezes", async () => {
    const { slug, court } = await createArena();
    const date = dayFromToday(7);
    expect((await book(slug, court.id, date, "19:00")).status).toBe(201);
    expect((await book(slug, court.id, date, "19:00")).status).toBe(409);
  });

  it("só uma de 5 reservas simultâneas no mesmo horário passa", async () => {
    const { slug, court } = await createArena();
    const date = dayFromToday(8);
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => book(slug, court.id, date, "20:00", `Cliente ${i}`)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(4);
    expect(await prisma.booking.count({ where: { courtId: court.id, status: "CONFIRMADA" } })).toBe(1);
  });

  it("não aceita horário que já passou", async () => {
    const { slug, court } = await createArena();
    const res = await book(slug, court.id, dayFromToday(-1), "10:00");
    expect(res.status).toBe(400);
  });

  it("não aceita reserva em horário bloqueado", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(9);
    await request(app).post(`/api/courts/${court.id}/blocks`).set(auth).send({ date, startTime: "14:00", endTime: "16:00" });
    expect((await book(slug, court.id, date, "15:00")).status).toBe(400);
    expect((await book(slug, court.id, date, "16:00")).status).toBe(201);
  });

  it("cancela pelo link do cliente com mais de 24h de antecedência", async () => {
    const { slug, court } = await createArena();
    const created = (await book(slug, court.id, dayFromToday(5), "10:00")).body;
    const res = await request(app)
      .post(`/api/booking/${slug}/bookings/${created.id}/cancel`)
      .send({ token: created.cancelToken });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CANCELADA");
    // The slot is free again.
    expect((await book(slug, court.id, dayFromToday(5), "10:00")).status).toBe(201);
  });

  it("não deixa uma arena ver as quadras de outra", async () => {
    const a = await createArena();
    const b = await createArena();
    const res = await request(app).put(`/api/courts/${a.court.id}`).set(b.auth).send({ name: "Invasão" });
    expect(res.status).toBe(404);
  });
});

describe("saúde da API", () => {
  it("responde ok quando o banco está acessível", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("busca de reservas no painel", () => {
  it("encontra por nome sem diferenciar maiúsculas e limita o resultado", async () => {
    const { slug, court, auth } = await createArena();
    await book(slug, court.id, dayFromToday(3), "10:00", "Rafael Costa");
    await book(slug, court.id, dayFromToday(3), "11:00", "Marina Rocha");
    const res = await request(app).get("/api/reservas").query({ q: "rafa", limit: 5 }).set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].customerName).toBe("Rafael Costa");
    expect(res.body[0].court.name).toBe("Society 1");
  });
});
