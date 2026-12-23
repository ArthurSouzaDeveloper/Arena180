import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

async function playedBooking(slug: string, courtId: string, auth: Record<string, string>, daysAgo = 1) {
  const res = await book(slug, courtId, dayFromToday(3), "18:00", "Gabi");
  // Move it to the past, as a game already played.
  await prisma.booking.update({ where: { id: res.body.id }, data: { date: new Date(dayFromToday(-daysAgo)) } });
  void auth;
  return res.body.id as string;
}

describe("pagamentos de reserva", () => {
  it("recepção registra pagamento parcial e depois o resto; não aceita pagar a mais", async () => {
    const { quadra, slug, court } = await createArena({ hourlyRate: 120 });
    const { auth } = await createStaff(quadra.id, "RECEPTION", "Carla");
    await prisma.quadra.update({ where: { id: quadra.id }, data: { financeStartDate: new Date(dayFromToday(-30)) } });
    const id = await playedBooking(slug, court.id, auth);

    expect((await request(app).post(`/api/reservas/${id}/pagamentos`).set(auth).send({ amount: 50, method: "PIX" })).status).toBe(201);
    const over = await request(app).post(`/api/reservas/${id}/pagamentos`).set(auth).send({ amount: 100, method: "DINHEIRO" });
    expect(over.status).toBe(409);
    expect((await request(app).post(`/api/reservas/${id}/pagamentos`).set(auth).send({ amount: 70, method: "DINHEIRO" })).status).toBe(201);

    const status = await request(app).get(`/api/reservas/${id}/pagamentos`).set(auth);
    expect(status.body).toMatchObject({ total: 120, paid: 120, remaining: 0 });
    const event = await prisma.auditEvent.findFirstOrThrow({ where: { action: "payment.create" } });
    expect(event.userName).toBe("Carla");
    // Reception can't open the finance screen.
    expect((await request(app).get("/api/financeiro/resumo").set(auth)).status).toBe(403);
  });

  it("estorno devolve o valor para 'a receber' e fica no histórico", async () => {
    const { quadra, slug, court, auth } = await createArena({ hourlyRate: 100 });
    await prisma.quadra.update({ where: { id: quadra.id }, data: { financeStartDate: new Date(dayFromToday(-30)) } });
    const id = await playedBooking(slug, court.id, auth);
    const pay = await request(app).post(`/api/reservas/${id}/pagamentos`).set(auth).send({ amount: 100, method: "CARTAO_DEBITO" });

    let summary = await request(app).get("/api/financeiro/resumo").query({ from: dayFromToday(-5), to: dayFromToday(0) }).set(auth);
    expect(summary.body.receivablesTotal).toBe(0);
    expect(summary.body.byMethod).toEqual([{ method: "CARTAO_DEBITO", total: 100 }]);

    expect((await request(app).post(`/api/financeiro/pagamentos/${pay.body.id}/estornar`).set(auth)).status).toBe(204);
    summary = await request(app).get("/api/financeiro/resumo").query({ from: dayFromToday(-5), to: dayFromToday(0) }).set(auth);
    expect(summary.body.receivablesTotal).toBe(100);
    expect(summary.body.received).toBe(0);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("reservas de antes do início do controle não aparecem como a receber", async () => {
    const { slug, court, auth } = await createArena();
    await playedBooking(slug, court.id, auth, 3);
    const summary = await request(app).get("/api/financeiro/resumo").set(auth);
    expect(summary.body.receivables).toHaveLength(0);
  });
});

describe("lançamentos", () => {
  it("despesa paga entra no saldo; pendente aparece em contas a pagar", async () => {
    const { auth } = await createArena();
    const today = dayFromToday(0);
    await request(app).post("/api/financeiro/lancamentos").set(auth).send({ type: "DESPESA", category: "Energia", description: "Conta de luz", amount: 300, dueDate: today, paidAt: today, method: "PIX" });
    await request(app).post("/api/financeiro/lancamentos").set(auth).send({ type: "DESPESA", category: "Aluguel", description: "Aluguel", amount: 2000, dueDate: dayFromToday(3) });
    await request(app).post("/api/financeiro/lancamentos").set(auth).send({ type: "RECEITA", category: "Patrocínio", description: "Placa", amount: 500, dueDate: today, paidAt: today, method: "PIX" });

    const s = (await request(app).get("/api/financeiro/resumo").query({ from: today, to: today }).set(auth)).body;
    expect(s.expenses).toBe(300);
    expect(s.received).toBe(500);
    expect(s.balance).toBe(200);
    expect(s.upcomingBills.map((b: { description: string }) => b.description)).toEqual(["Aluguel"]);

    const pend = (await request(app).get("/api/financeiro/lancamentos?status=pendente").set(auth)).body;
    expect(pend).toHaveLength(1);
    const paid = await request(app).put(`/api/financeiro/lancamentos/${pend[0].id}`).set(auth).send({ paidAt: today, method: "PIX" });
    expect(paid.status).toBe(200);
    const s2 = (await request(app).get("/api/financeiro/resumo").query({ from: today, to: today }).set(auth)).body;
    expect(s2.expenses).toBe(2300);
    expect(s2.upcomingBills).toHaveLength(0);
  });

  it("gerente usa o financeiro; outra arena não vê os lançamentos", async () => {
    const a = await createArena();
    const b = await createArena();
    const { auth } = await createStaff(a.quadra.id, "MANAGER");
    const created = await request(app).post("/api/financeiro/lancamentos").set(auth).send({ type: "DESPESA", category: "Limpeza", description: "Material", amount: 80, dueDate: dayFromToday(0) });
    expect(created.status).toBe(201);
    expect((await request(app).get("/api/financeiro/lancamentos").set(b.auth)).body).toHaveLength(0);
    expect((await request(app).delete(`/api/financeiro/lancamentos/${created.body.id}`).set(b.auth)).status).toBe(404);
  });
});
