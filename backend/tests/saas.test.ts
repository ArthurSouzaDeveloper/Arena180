import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";
import { addDaysIso, brazilTodayIso } from "../src/domain/time";
import { addMonthsIso, billingState } from "../src/domain/billing";
import { app, book, createArena, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

const signup = (over: Record<string, unknown> = {}) =>
  request(app)
    .post("/api/cadastro")
    .send({ arenaName: "Arena São João", ownerName: "Júlia Prado", email: "julia@teste.local", phone: "(11) 98888-7777", password: "senha-forte-123", acceptedTerms: true, ...over });

async function superadmin() {
  await prisma.user.create({ data: { name: "Suporte", email: "root@teste.local", role: "SUPERADMIN", password: await bcrypt.hash("senha-teste", 4) } });
  const login = await request(app).post("/api/auth/login").send({ email: "root@teste.local", password: "senha-teste" });
  return { Authorization: `Bearer ${login.body.token as string}` };
}

describe("cadastro de arena", () => {
  it("cria a arena vazia com teste grátis, e o dono já entra", async () => {
    expect((await signup({ acceptedTerms: false })).status).toBe(400);

    const res = await signup();
    expect(res.status).toBe(201);
    expect(res.body.slug).toBe("arena-sao-joao");
    const auth = { Authorization: `Bearer ${res.body.token}` };

    const arena = await prisma.quadra.findUniqueOrThrow({ where: { slug: "arena-sao-joao" } });
    expect(Number(arena.monthlyFee)).toBe(149);
    expect(arena.trialEndsAt?.toISOString().slice(0, 10)).toBe(addDaysIso(brazilTodayIso(), 14));
    expect(await prisma.court.count({ where: { quadraId: arena.id } })).toBe(0);

    const billing = await request(app).get("/api/arena/assinatura").set(auth);
    expect(billing.body).toMatchObject({ status: "TESTE", fee: 149 });

    const steps = await request(app).get("/api/arena/primeiros-passos").set(auth);
    expect(steps.body.steps.find((s: { key: string }) => s.key === "quadra").done).toBe(false);

    // Same e-mail again is refused; same name gets another address.
    expect((await signup()).status).toBe(400);
    const second = await signup({ email: "outra@teste.local" });
    expect(second.body.slug).toBe("arena-sao-joao-2");
  });
});

describe("cobrança das arenas", () => {
  it("bloqueia alterações depois da tolerância e libera quando o pagamento é registrado", async () => {
    const { quadra, slug, court, auth } = await createArena();
    // Fee 0: an arena from before billing is never blocked.
    expect(billingState(quadra, brazilTodayIso()).status).toBe("ISENTA");

    const today = brazilTodayIso();
    await prisma.quadra.update({ where: { id: quadra.id }, data: { monthlyFee: 149, trialEndsAt: new Date(addDaysIso(today, -3)) } });
    expect((await request(app).get("/api/arena/assinatura").set(auth)).body.status).toBe("VENCIDA");
    expect((await book(slug, court.id, addDaysIso(today, 1), "18:00")).status).toBe(201);

    await prisma.quadra.update({ where: { id: quadra.id }, data: { trialEndsAt: new Date(addDaysIso(today, -8)) } });
    const blocked = await request(app).post("/api/courts").set(auth).send({ name: "Quadra 2", hourlyRate: 100, slotMinutes: 60 });
    expect(blocked.status).toBe(402);
    expect((await request(app).get("/api/clientes").set(auth)).status).toBe(200);
    expect((await book(slug, court.id, addDaysIso(today, 1), "19:00")).status).toBe(403);
    expect((await request(app).get(`/api/booking/${slug}/courts`)).body.bookingPaused).toBe(true);

    const root = await superadmin();
    const paid = await request(app).post(`/api/superadmin/arenas/${quadra.id}/pagamentos`).set(root).send({ months: 1, amount: 149 });
    expect(paid.status).toBe(201);
    // Late payment starts today: the overdue days aren't charged.
    expect(paid.body).toEqual({ coversFrom: today, coversUntil: addDaysIso(addMonthsIso(today, 1), -1) });
    expect((await request(app).post("/api/courts").set(auth).send({ name: "Quadra 2", hourlyRate: 100, slotMinutes: 60 })).status).toBe(201);

    // Paying early continues from the end of the paid period.
    const early = await request(app).post(`/api/superadmin/arenas/${quadra.id}/pagamentos`).set(root).send({ months: 2, amount: 298 });
    expect(early.body.coversFrom).toBe(addDaysIso(paid.body.coversUntil, 1));
    const list = await request(app).get("/api/superadmin/arenas").set(root);
    expect(list.body[0].billing.status).toBe("EM_DIA");
    // Arena owners can't reach the superadmin routes.
    expect((await request(app).post(`/api/superadmin/arenas/${quadra.id}/pagamentos`).set(auth).send({ months: 1, amount: 0 })).status).toBe(401);
  });
});

describe("importar clientes", () => {
  it("mostra a prévia, importa só os novos e nunca muda quem já existe", async () => {
    const { quadra, auth } = await createArena();
    await prisma.customer.create({ data: { quadraId: quadra.id, name: "Ana Editada", phone: "11911112222" } });
    const rows = [
      { name: "Ana Planilha", phone: "(11) 91111-2222" },
      { name: "Bruno Lima", phone: "11 93333-4444", email: "BRUNO@teste.local" },
      { name: "Bruno de novo", phone: "11933334444" },
      { name: "Carla Sem Fone", phone: "" },
      { name: "", phone: "11955556666" },
      { name: "Davi", phone: "123" },
    ];
    const preview = await request(app).post("/api/clientes/importar").set(auth).send({ rows, dryRun: true });
    expect(preview.body.summary).toEqual({ novos: 2, existentes: 1, repetidos: 1, invalidos: 2 });
    expect(await prisma.customer.count({ where: { quadraId: quadra.id } })).toBe(1);

    const done = await request(app).post("/api/clientes/importar").set(auth).send({ rows, dryRun: false });
    expect(done.body.summary.novos).toBe(2);
    const all = await prisma.customer.findMany({ where: { quadraId: quadra.id }, orderBy: { name: "asc" } });
    expect(all.map((c) => c.name)).toEqual(["Ana Editada", "Bruno Lima", "Carla Sem Fone"]);
    expect(all[1].email).toBe("bruno@teste.local");
  });
});
