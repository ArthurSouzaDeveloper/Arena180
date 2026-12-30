import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("clientes", () => {
  it("liga reservas do mesmo telefone, em formatos diferentes, ao mesmo cliente", async () => {
    const { slug, court, auth } = await createArena();
    await book(slug, court.id, dayFromToday(3), "18:00", "Marcos", "(11) 98888-7777");
    await book(slug, court.id, dayFromToday(4), "18:00", "Marcos Silva", "+55 11 98888-7777");

    const list = await request(app).get("/api/clientes").set(auth);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.customers[0]).toMatchObject({ name: "Marcos", phone: "11988887777", bookingsCount: 2, totalSpent: 240 });

    const bookings = await prisma.booking.findMany();
    expect(new Set(bookings.map((b) => b.customerId)).size).toBe(1);
  });

  it("cada arena tem os seus clientes", async () => {
    const a = await createArena();
    const b = await createArena();
    await book(a.slug, a.court.id, dayFromToday(3), "18:00", "Ana", "11977776666");
    await book(b.slug, b.court.id, dayFromToday(3), "18:00", "Ana", "11977776666");

    const listB = await request(app).get("/api/clientes").set(b.auth);
    expect(listB.body.total).toBe(1);
    const fromA = await request(app).get("/api/clientes").set(a.auth);
    const res = await request(app).get(`/api/clientes/${fromA.body.customers[0].id}`).set(b.auth);
    expect(res.status).toBe(404);
  });

  it("recusa telefone fora do padrão brasileiro", async () => {
    const { auth } = await createArena();
    for (const phone of ["119555544441234", "(20) 95555-4444", "11 85555-4444", "1195555"]) {
      const res = await request(app).post("/api/clientes").set(auth).send({ name: "Fulano", phone });
      expect(res.status, phone).toBe(400);
    }
    expect((await request(app).post("/api/clientes").set(auth).send({ name: "Fixo", phone: "(11) 3333-4444" })).status).toBe(201);
  });

  it("busca por nome ou telefone e recusa telefone repetido", async () => {
    const { auth } = await createArena();
    expect((await request(app).post("/api/clientes").set(auth).send({ name: "Júlia Lima", phone: "11 95555-4444" })).status).toBe(201);
    const dup = await request(app).post("/api/clientes").set(auth).send({ name: "Outra", phone: "11955554444" });
    expect(dup.status).toBe(409);

    expect((await request(app).get("/api/clientes?q=júlia").set(auth)).body.total).toBe(1);
    expect((await request(app).get("/api/clientes?q=5555").set(auth)).body.total).toBe(1);
    expect((await request(app).get("/api/clientes?q=pedro").set(auth)).body.total).toBe(0);
  });

  it("anonimiza só sem reservas futuras e preserva valores das reservas passadas", async () => {
    const { slug, court, auth } = await createArena();
    await book(slug, court.id, dayFromToday(5), "18:00", "Rafael", "11944443333");
    const customer = (await request(app).get("/api/clientes").set(auth)).body.customers[0];

    const blocked = await request(app).post(`/api/clientes/${customer.id}/anonimizar`).set(auth);
    expect(blocked.status).toBe(409);

    // Turn the booking into past history.
    await prisma.booking.updateMany({ data: { date: new Date(dayFromToday(-10)) } });
    const ok = await request(app).post(`/api/clientes/${customer.id}/anonimizar`).set(auth);
    expect(ok.status).toBe(204);

    const stored = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
    expect(stored).toMatchObject({ name: "Cliente anonimizado", phone: null, email: null });
    const booking = await prisma.booking.findFirstOrThrow();
    expect(booking.customerName).toBe("Cliente anonimizado");
    expect(booking.customerPhone).toBe("");
    expect(Number(booking.totalPrice)).toBe(120);

    const events = await request(app).get("/api/auditoria").set(auth);
    expect(events.body.map((e: { action: string }) => e.action)).toContain("customer.anonymize");
  });

  it("exporta os dados do cliente e registra quem exportou", async () => {
    const { slug, court, auth } = await createArena();
    await book(slug, court.id, dayFromToday(5), "18:00", "Bia", "11933332222");
    const customer = (await request(app).get("/api/clientes").set(auth)).body.customers[0];
    const res = await request(app).get(`/api/clientes/${customer.id}/exportar`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.customer.name).toBe("Bia");
    expect(res.body.bookings).toHaveLength(1);
    expect(await prisma.auditEvent.count({ where: { action: "customer.export" } })).toBe(1);
  });
});

describe("perfis de acesso", () => {
  it("recepção vê clientes e cancela reservas, mas não vê faturamento nem mexe em quadras", async () => {
    const { quadra, slug, court } = await createArena();
    const { auth } = await createStaff(quadra.id, "RECEPTION", "Carla");
    const booked = await book(slug, court.id, dayFromToday(2), "19:00");

    expect((await request(app).get("/api/clientes").set(auth)).status).toBe(200);
    expect((await request(app).get("/api/courts").set(auth)).status).toBe(200);
    expect((await request(app).get("/api/dashboard/summary").set(auth)).status).toBe(403);
    expect((await request(app).put(`/api/courts/${court.id}`).set(auth).send({ name: "X" })).status).toBe(403);
    expect((await request(app).post("/api/products").set(auth).send({ name: "Água", price: 3 })).status).toBe(403);
    expect((await request(app).get("/api/usuarios").set(auth)).status).toBe(403);
    expect((await request(app).get("/api/auditoria").set(auth)).status).toBe(403);
    const customer = (await request(app).get("/api/clientes").set(auth)).body.customers[0];
    expect((await request(app).post(`/api/clientes/${customer.id}/anonimizar`).set(auth)).status).toBe(403);

    const cancel = await request(app).put(`/api/reservas/${court.id}/${booked.body.id}/cancel`).set(auth);
    expect(cancel.status).toBe(200);
    const event = await prisma.auditEvent.findFirstOrThrow({ where: { action: "booking.cancel" } });
    expect(event.userName).toBe("Carla");
  });

  it("gerente vê faturamento e mexe em quadras, mas não gerencia a equipe", async () => {
    const { quadra, court } = await createArena();
    const { auth } = await createStaff(quadra.id, "MANAGER");
    expect((await request(app).get("/api/dashboard/summary").set(auth)).status).toBe(200);
    expect((await request(app).put(`/api/courts/${court.id}`).set(auth).send({ name: "Quadra A" })).status).toBe(200);
    expect((await request(app).get("/api/usuarios").set(auth)).status).toBe(403);
  });

  it("desativar o usuário corta o acesso na hora, mesmo com token válido", async () => {
    const { quadra, auth: ownerAuth } = await createArena();
    const { user, auth } = await createStaff(quadra.id, "RECEPTION");
    expect((await request(app).get("/api/clientes").set(auth)).status).toBe(200);

    const off = await request(app).put(`/api/usuarios/${user.id}`).set(ownerAuth).send({ active: false });
    expect(off.status).toBe(200);
    expect((await request(app).get("/api/clientes").set(auth)).status).toBe(401);
    const login = await request(app).post("/api/auth/login").send({ email: user.email, password: "senha-teste" });
    expect(login.status).toBe(401);
  });

  it("dono cadastra equipe, mas a arena nunca fica sem dono", async () => {
    const { quadra, auth } = await createArena();
    const created = await request(app)
      .post("/api/usuarios")
      .set(auth)
      .send({ name: "Paulo", email: "paulo@teste.local", role: "MANAGER", password: "senha-segura" });
    expect(created.status).toBe(201);
    expect(created.body.password).toBeUndefined();

    const owner = await prisma.user.findFirstOrThrow({ where: { quadraId: quadra.id, role: "OWNER" } });
    const demoteSelf = await request(app).put(`/api/usuarios/${owner.id}`).set(auth).send({ role: "MANAGER" });
    expect(demoteSelf.status).toBe(400);

    const me = await request(app).get("/api/auth/me").set(auth);
    expect(me.body.permissions).toContain("users.manage");
  });
});
