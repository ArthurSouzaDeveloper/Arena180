import { beforeEach, describe, expect, it } from "vitest";
import { addDaysIso, brazilTodayIso, weekdayOfIso } from "../src/domain/time";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

/** A game that already happened, so it can be marked as a no-show. */
async function pastGame(courtId: string, customerId: string, daysAgo: number) {
  return prisma.booking.create({
    data: {
      courtId,
      customerId,
      date: new Date(addDaysIso(brazilTodayIso(), -daysAgo)),
      startTime: "10:00",
      endTime: "11:00",
      customerName: "Faltoso",
      customerPhone: "11977776666",
      totalPrice: 120,
    },
  });
}

describe("mensalistas no painel", () => {
  it("recepção cadastra mensalista com cliente existente; preço do balcão é o da quadra", async () => {
    const { quadra, court, auth } = await createArena({ mensalistaHourlyRate: 100 });
    const reception = await createStaff(quadra.id, "RECEPTION");
    const customer = await request(app).post("/api/clientes").set(auth).send({ name: "Bruno", phone: "11955554444" });
    const weekday = weekdayOfIso(dayFromToday(3));

    const res = await request(app)
      .post("/api/mensalistas")
      .set(reception.auth)
      .send({ courtId: court.id, weekday, startTime: "19:00", customerId: customer.body.id, price: 10 });
    expect(res.status).toBe(201);
    const games = await prisma.booking.findMany({ where: { subscriptionId: res.body.id } });
    expect(games.length).toBeGreaterThanOrEqual(4);
    // Reception can't set the price: the court's mensalista price wins.
    expect(games.every((g) => Number(g.totalPrice) === 100 && g.customerId === customer.body.id)).toBe(true);

    // The same slot can't be sold twice.
    const again = await request(app)
      .post("/api/mensalistas")
      .set(auth)
      .send({ courtId: court.id, weekday, startTime: "19:00", customerName: "Outro", customerPhone: "11944443333" });
    expect(again.status).toBe(400);
    expect(again.body.error ?? again.body.message).toContain("reservado");

    const audit = await prisma.auditEvent.findFirst({ where: { action: "subscription.create" } });
    expect(audit?.summary).toContain("Bruno");
  });

  it("recebe o mês inteiro de uma vez e a visão do mês fica quitada", async () => {
    const { court, auth } = await createArena({ mensalistaHourlyRate: 100 });
    const weekday = weekdayOfIso(dayFromToday(2));
    const created = await request(app)
      .post("/api/mensalistas")
      .set(auth)
      .send({ courtId: court.id, weekday, startTime: "18:00", customerName: "Carlos", customerPhone: "11933332222", price: 90 });
    expect(created.status).toBe(201);
    const firstDate: string = created.body.dates[0];
    const month = firstDate.slice(0, 7);

    const before = await request(app).get(`/api/mensalistas?mes=${month}`).set(auth);
    const row = before.body.subscriptions[0];
    expect(row.total).toBe(row.games * 90);
    expect(row.remaining).toBe(row.total);

    const paid = await request(app).post(`/api/mensalistas/${created.body.id}/receber`).set(auth).send({ month, method: "PIX" });
    expect(paid.status).toBe(201);
    expect(paid.body.received).toBe(row.total);

    const after = await request(app).get(`/api/mensalistas?mes=${month}`).set(auth);
    expect(after.body.subscriptions[0].remaining).toBe(0);
    expect(after.body.totals.paid).toBe(row.total);

    const twice = await request(app).post(`/api/mensalistas/${created.body.id}/receber`).set(auth).send({ month, method: "PIX" });
    expect(twice.status).toBe(400);
  });

  it("mudar o valor só muda jogos futuros ainda não pagos; recepção não vê os totais", async () => {
    const { quadra, court, auth } = await createArena({ mensalistaHourlyRate: 100 });
    const reception = await createStaff(quadra.id, "RECEPTION");
    const created = await request(app)
      .post("/api/mensalistas")
      .set(auth)
      .send({ courtId: court.id, weekday: weekdayOfIso(dayFromToday(1)), startTime: "18:00", customerName: "Duda", customerPhone: "11922221111" });
    const games = await prisma.booking.findMany({ where: { subscriptionId: created.body.id }, orderBy: { date: "asc" } });
    await request(app).post(`/api/reservas/${games[0].id}/pagamentos`).set(auth).send({ amount: 50, method: "DINHEIRO" });

    const denied = await request(app).put(`/api/mensalistas/${created.body.id}/valor`).set(reception.auth).send({ price: 80 });
    expect(denied.status).toBe(403);
    const changed = await request(app).put(`/api/mensalistas/${created.body.id}/valor`).set(auth).send({ price: 80 });
    expect(changed.status).toBe(200);

    const after = await prisma.booking.findMany({ where: { subscriptionId: created.body.id }, orderBy: { date: "asc" } });
    expect(Number(after[0].totalPrice)).toBe(100);
    expect(after.slice(1).every((g) => Number(g.totalPrice) === 80)).toBe(true);

    const view = await request(app).get(`/api/mensalistas?mes=${games[0].date.toISOString().slice(0, 7)}`).set(reception.auth);
    expect(view.status).toBe(200);
    expect(view.body.totals.expected).toBeUndefined();
  });
});

describe("faltas e sinal", () => {
  it("marca falta só depois do horário; desfazer volta ao normal", async () => {
    const { slug, court, auth } = await createArena();
    const customer = await request(app).post("/api/clientes").set(auth).send({ name: "Faltoso", phone: "11977776666" });
    const game = await pastGame(court.id, customer.body.id, 1);

    const future = await book(slug, court.id, dayFromToday(2), "10:00", "Faltoso", "11977776666");
    expect(future.status).toBe(201);
    const early = await request(app).post(`/api/reservas/${future.body.id}/falta`).set(auth);
    expect(early.status).toBe(400);

    expect((await request(app).post(`/api/reservas/${game.id}/falta`).set(auth)).status).toBe(200);
    const detail = await request(app).get(`/api/clientes/${customer.body.id}`).set(auth);
    expect(detail.body.noShowCount).toBe(1);

    expect((await request(app).delete(`/api/reservas/${game.id}/falta`).set(auth)).status).toBe(200);
    const again = await request(app).get(`/api/clientes/${customer.body.id}`).set(auth);
    expect(again.body.noShowCount).toBe(0);
  });

  it("quem falta muito reserva online aguardando sinal; pagar o sinal confirma", async () => {
    const { slug, court, auth } = await createArena();
    await request(app).put("/api/arena").set(auth).send({ noShowDepositAfter: 2, noShowDepositPercent: 50, contactPhone: "(11) 3333-4444" });
    const customer = await request(app).post("/api/clientes").set(auth).send({ name: "Faltoso", phone: "11977776666" });
    const noShow = async (days: number) => {
      const g = await pastGame(court.id, customer.body.id, days);
      expect((await request(app).post(`/api/reservas/${g.id}/falta`).set(auth)).status).toBe(200);
    };
    // A no-show older than 90 days doesn't count: one recent one is under the limit.
    await noShow(3);
    await noShow(100);
    const under = await book(slug, court.id, dayFromToday(2), "08:00", "Faltoso", "11977776666");
    expect(under.body.status).toBe("CONFIRMADA");
    expect(under.body.depositRequired).toBeNull();
    await noShow(10);

    const res = await book(slug, court.id, dayFromToday(2), "10:00", "Faltoso", "11977776666");
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("PENDENTE_PAGAMENTO");
    expect(res.body.depositRequired.amount).toBe(60);
    expect(res.body.depositRequired.contactPhone).toBe("1133334444");

    // The slot is held while the deposit is pending.
    const taken = await book(slug, court.id, dayFromToday(2), "10:00", "Terceiro", "11900001111");
    expect(taken.status).toBe(409);

    const pay = await request(app).post(`/api/reservas/${res.body.id}/pagamentos`).set(auth).send({ amount: 60, method: "PIX" });
    expect(pay.status).toBe(201);
    const confirmed = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(confirmed.status).toBe("CONFIRMADA");
    expect(confirmed.holdExpiresAt).toBeNull();
  });

  it("sinal não pago no prazo libera o horário; a recepção pode dispensar o sinal", async () => {
    const { slug, court, auth, quadra } = await createArena();
    await prisma.quadra.update({ where: { id: quadra.id }, data: { noShowDepositAfter: 1 } });
    const reception = await createStaff(quadra.id, "RECEPTION");
    const customer = await request(app).post("/api/clientes").set(auth).send({ name: "Faltoso", phone: "11977776666" });
    const g = await pastGame(court.id, customer.body.id, 5);
    await request(app).post(`/api/reservas/${g.id}/falta`).set(auth);

    const first = await book(slug, court.id, dayFromToday(3), "10:00", "Faltoso", "11977776666");
    expect(first.body.status).toBe("PENDENTE_PAGAMENTO");
    await prisma.booking.update({ where: { id: first.body.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    const freed = await book(slug, court.id, dayFromToday(3), "10:00", "Outro", "11911112222");
    expect(freed.status).toBe(201);

    const second = await book(slug, court.id, dayFromToday(3), "12:00", "Faltoso", "11977776666");
    const waived = await request(app).post(`/api/reservas/${second.body.id}/dispensar-sinal`).set(reception.auth);
    expect(waived.status).toBe(200);
    expect(waived.body.status).toBe("CONFIRMADA");
    const audit = await prisma.auditEvent.findFirst({ where: { action: "booking.deposit_waived" } });
    expect(audit?.userName).toBe("RECEPTION");
  });

  it("só dono e gerente mudam as regras da arena", async () => {
    const { quadra, auth } = await createArena();
    const reception = await createStaff(quadra.id, "RECEPTION");
    expect((await request(app).put("/api/arena").set(reception.auth).send({ noShowDepositAfter: 1 })).status).toBe(403);
    const ok = await request(app).put("/api/arena").set(auth).send({ noShowDepositAfter: null });
    expect(ok.status).toBe(200);
    expect(ok.body.noShowDepositAfter).toBeNull();
  });
});
