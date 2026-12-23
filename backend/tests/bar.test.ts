import { beforeEach, describe, expect, it } from "vitest";
import { app, createArena, createStaff, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

async function setup() {
  const arena = await createArena();
  const { auth: rec } = await createStaff(arena.quadra.id, "RECEPTION", "Carla");
  const beer = await request(app).post("/api/products").set(arena.auth).send({ name: "Cerveja", price: 10, initialStock: 5, minStock: 2 });
  const water = await request(app).post("/api/products").set(arena.auth).send({ name: "Água", price: 4 });
  return { ...arena, rec, beer: beer.body, water: water.body };
}

describe("comandas e estoque", () => {
  it("venda baixa o estoque, item cancelado devolve, e não vende o que não tem", async () => {
    const { rec, beer, water } = await setup();
    const tab = (await request(app).post("/api/comandas").set(rec).send({ label: "Mesa 3" })).body;

    let res = await request(app).post(`/api/comandas/${tab.id}/itens`).set(rec).send({ productId: beer.id, quantity: 3 });
    expect(res.status).toBe(201);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: beer.id } })).stockQty).toBe(2);

    res = await request(app).post(`/api/comandas/${tab.id}/itens`).set(rec).send({ productId: beer.id, quantity: 3 });
    expect(res.status).toBe(409);
    expect(res.body.message).toContain("Só tem 2");

    // Untracked product sells freely.
    res = await request(app).post(`/api/comandas/${tab.id}/itens`).set(rec).send({ productId: water.id, quantity: 2 });
    expect(res.body.total).toBe(38);

    const beerItem = res.body.items.find((i: { name: string }) => i.name === "Cerveja");
    res = await request(app).delete(`/api/comandas/${tab.id}/itens/${beerItem.id}`).set(rec);
    expect(res.body.total).toBe(8);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: beer.id } })).stockQty).toBe(5);
  });

  it("só fecha a comanda paga; pagamento em dinheiro entra no caixa aberto", async () => {
    const { rec, beer, auth } = await setup();
    expect((await request(app).post("/api/caixa/abrir").set(rec).send({ openingAmount: 100 })).status).toBe(201);
    expect((await request(app).post("/api/caixa/abrir").set(rec).send({ openingAmount: 50 })).status).toBe(409);

    const tab = (await request(app).post("/api/comandas").set(rec).send({ label: "Time do Léo" })).body;
    await request(app).post(`/api/comandas/${tab.id}/itens`).set(rec).send({ productId: beer.id, quantity: 4 });
    expect((await request(app).post(`/api/comandas/${tab.id}/fechar`).set(rec)).status).toBe(409);

    await request(app).post(`/api/comandas/${tab.id}/pagamentos`).set(rec).send({ amount: 25, method: "DINHEIRO" });
    await request(app).post(`/api/comandas/${tab.id}/pagamentos`).set(rec).send({ amount: 15, method: "PIX" });
    const closed = await request(app).post(`/api/comandas/${tab.id}/fechar`).set(rec);
    expect(closed.status).toBe(200);
    expect(closed.body.status).toBe("FECHADA");

    await request(app).post("/api/caixa/movimentos").set(rec).send({ type: "SANGRIA", amount: 50, reason: "Depósito" });
    const current = (await request(app).get("/api/caixa/atual").set(rec)).body;
    expect(current.expectedCash).toBe(75); // 100 + 25 - 50
    expect(current.totalReceived).toBe(40);

    const close = await request(app).post("/api/caixa/fechar").set(rec).send({ countedAmount: 70 });
    expect(close.body.difference).toBe(-5);
    expect((await request(app).get("/api/caixa/atual").set(rec)).body).toBeNull();
    // Reception doesn't see the cash history; the owner does.
    expect((await request(app).get("/api/caixa/historico").set(rec)).status).toBe(403);
    expect((await request(app).get("/api/caixa/historico").set(auth)).body[0].difference).toBe(-5);

    const summary = (await request(app).get("/api/financeiro/resumo").set(auth)).body;
    expect(summary.receivedBreakdown.tabs).toBe(40);
  });

  it("recepção vende mas não mexe no estoque; dono dá entrada e ajuste", async () => {
    const { rec, beer, auth } = await setup();
    expect((await request(app).post(`/api/products/${beer.id}/estoque`).set(rec).send({ type: "ENTRADA", quantity: 10 })).status).toBe(403);
    const entry = await request(app).post(`/api/products/${beer.id}/estoque`).set(auth).send({ type: "ENTRADA", quantity: 12, unitCost: 4.5 });
    expect(entry.body.stockQty).toBe(17);
    const adjust = await request(app).post(`/api/products/${beer.id}/estoque`).set(auth).send({ type: "AJUSTE", quantity: 15, reason: "Contagem" });
    expect(adjust.body.stockQty).toBe(15);
    const moves = (await request(app).get(`/api/products/${beer.id}/movimentos`).set(auth)).body;
    expect(moves.map((m: { quantity: number }) => m.quantity)).toEqual([-2, 12, 5]);
  });

  it("cancelar comanda devolve o estoque; produto vendido é arquivado, não apagado", async () => {
    const { rec, beer, auth } = await setup();
    const tab = (await request(app).post("/api/comandas").set(rec).send({ label: "Balcão" })).body;
    await request(app).post(`/api/comandas/${tab.id}/itens`).set(rec).send({ productId: beer.id, quantity: 2 });
    expect((await request(app).post(`/api/comandas/${tab.id}/cancelar`).set(rec)).status).toBe(204);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: beer.id } })).stockQty).toBe(5);

    expect((await request(app).delete(`/api/products/${beer.id}`).set(auth)).status).toBe(204);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: beer.id } })).active).toBe(false);
    expect((await request(app).get("/api/products").set(auth)).body).toHaveLength(1);
  });
});
