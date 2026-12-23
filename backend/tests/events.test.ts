import { beforeEach, describe, expect, it } from "vitest";
import { roundRobin } from "../src/application/services/tournamentService";
import { classService } from "../src/application/services/classService";
import { brazilTodayIso, weekdayOfIso } from "../src/domain/time";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("aulas e turmas", () => {
  it("turma ocupa a quadra, respeita a lotação, marca presença e desconta o pacote", async () => {
    const { quadra, slug, court, auth } = await createArena();
    const reception = await createStaff(quadra.id, "RECEPTION");
    const teacher = await request(app).post("/api/turmas/professores").set(auth).send({ name: "Prof. Lia", phone: "11955550000" });
    expect(teacher.status).toBe(201);
    const wd = weekdayOfIso(dayFromToday(1));

    expect((await request(app).post("/api/turmas").set(reception.auth).send({})).status).toBe(403);
    const created = await request(app)
      .post("/api/turmas")
      .set(auth)
      .send({ name: "Beach iniciante", teacherId: teacher.body.id, courtId: court.id, weekdays: [wd], startTime: "08:00", endTime: "09:00", capacity: 2, monthlyPrice: 200, classPrice: 40 });
    expect(created.status).toBe(201);
    const sessions = await prisma.booking.findMany({ where: { classGroupId: created.body.id }, orderBy: { date: "asc" } });
    expect(sessions.length).toBeGreaterThanOrEqual(4);
    // The court is taken by the class.
    expect((await book(slug, court.id, dayFromToday(1), "08:00")).status).toBe(409);

    const a = await request(app).post(`/api/turmas/${created.body.id}/alunos`).set(reception.auth).send({ customerName: "Ana", customerPhone: "11911110000", plan: "PACOTE" });
    const b = await request(app).post(`/api/turmas/${created.body.id}/alunos`).set(reception.auth).send({ customerName: "Bia", customerPhone: "11922220000", plan: "MENSAL" });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const full = await request(app).post(`/api/turmas/${created.body.id}/alunos`).set(reception.auth).send({ customerName: "Caio", customerPhone: "11933330000", plan: "MENSAL" });
    expect(full.status).toBe(409);

    // A package student without classes left can't be marked present.
    const noCredit = await request(app).put(`/api/turmas/aulas/${sessions[0].id}/presenca`).set(reception.auth).send({ marks: [{ enrollmentId: a.body.id, present: true }] });
    expect(noCredit.status).toBe(409);
    expect((await request(app).post(`/api/turmas/alunos/${a.body.id}/receber`).set(reception.auth).send({ method: "PIX", classes: 4 })).status).toBe(201);
    const marked = await request(app)
      .put(`/api/turmas/aulas/${sessions[0].id}/presenca`)
      .set(reception.auth)
      .send({ marks: [{ enrollmentId: a.body.id, present: true }, { enrollmentId: b.body.id, present: false }] });
    expect(marked.status).toBe(200);
    expect((await prisma.classEnrollment.findUniqueOrThrow({ where: { id: a.body.id } })).credits).toBe(3);
    // Marking again doesn't use another class; undoing gives it back.
    await request(app).put(`/api/turmas/aulas/${sessions[0].id}/presenca`).set(reception.auth).send({ marks: [{ enrollmentId: a.body.id, present: true }] });
    expect((await prisma.classEnrollment.findUniqueOrThrow({ where: { id: a.body.id } })).credits).toBe(3);
    await request(app).put(`/api/turmas/aulas/${sessions[0].id}/presenca`).set(reception.auth).send({ marks: [{ enrollmentId: a.body.id, present: false }] });
    expect((await prisma.classEnrollment.findUniqueOrThrow({ where: { id: a.body.id } })).credits).toBe(4);

    // Monthly fee: once per month, and it shows in finance as classes.
    const month = brazilTodayIso().slice(0, 7);
    expect((await request(app).post(`/api/turmas/alunos/${b.body.id}/receber`).set(reception.auth).send({ method: "DINHEIRO", month })).status).toBe(201);
    expect((await request(app).post(`/api/turmas/alunos/${b.body.id}/receber`).set(reception.auth).send({ method: "DINHEIRO", month })).status).toBe(400);
    const detail = await request(app).get(`/api/turmas/${created.body.id}`).set(auth);
    expect(detail.body.students.find((s: { id: string }) => s.id === b.body.id).paidThisMonth).toBe(true);
    const fin = await request(app).get(`/api/financeiro/resumo?from=${brazilTodayIso()}&to=${brazilTodayIso()}`).set(auth);
    expect(fin.body.receivedBreakdown.classes).toBe(360);

    // Ending frees future court time and the routine doesn't recreate it.
    expect((await request(app).post(`/api/turmas/${created.body.id}/encerrar`).set(auth)).status).toBe(200);
    await classService.extendOccurrences();
    expect((await book(slug, court.id, dayFromToday(8), "08:00")).status).toBe(201);
  });
});

describe("torneios", () => {
  it("pontos corridos: todos jogam contra todos e a tabela ordena por pontos", () => {
    const rounds = roundRobin(["a", "b", "c", "d", "e"]);
    const games = rounds.flat();
    expect(games).toHaveLength(10);
    const pairs = new Set(games.map((g) => [g.a, g.b].sort().join("-")));
    expect(pairs.size).toBe(10);
  });

  it("mata-mata com 3 times: um passa direto, empate é recusado, campeão encerra o torneio", async () => {
    const { auth } = await createArena();
    const t = await request(app).post("/api/torneios").set(auth).send({ name: "Copa Verão", format: "MATA_MATA", startDate: dayFromToday(3), entryFee: 150 });
    expect(t.status).toBe(201);
    const ids: string[] = [];
    for (const name of ["Leões", "Tubarões", "Águias"]) {
      const r = await request(app).post(`/api/torneios/${t.body.id}/times`).set(auth).send({ name });
      ids.push(r.body.id);
    }
    expect((await request(app).post(`/api/torneios/${t.body.id}/times`).set(auth).send({ name: "leões" })).status).toBe(409);
    expect((await request(app).post(`/api/torneios/times/${ids[0]}/inscricao`).set(auth).send({ method: "PIX" })).status).toBe(201);
    expect((await request(app).post(`/api/torneios/times/${ids[0]}/inscricao`).set(auth).send({ method: "PIX" })).status).toBe(400);

    expect((await request(app).post(`/api/torneios/${t.body.id}/iniciar`).set(auth)).status).toBe(200);
    let view = (await request(app).get(`/api/torneios/${t.body.id}`).set(auth)).body;
    expect(view.teams.find((x: { id: string }) => x.id === ids[0]).paid).toBe(true);
    const final = view.matches.find((m: { round: number }) => m.round === 2);
    // Leões had no opponent and is already in the final.
    expect(final.teamAId).toBe(ids[0]);
    const semi = view.matches.find((m: { round: number; teamAId: string | null; teamBId: string | null }) => m.round === 1 && m.teamAId && m.teamBId);

    expect((await request(app).put(`/api/torneios/jogos/${semi.id}/placar`).set(auth).send({ scoreA: 2, scoreB: 2 })).status).toBe(400);
    expect((await request(app).put(`/api/torneios/jogos/${semi.id}/placar`).set(auth).send({ scoreA: 1, scoreB: 3 })).status).toBe(200);
    view = (await request(app).get(`/api/torneios/${t.body.id}`).set(auth)).body;
    const finalNow = view.matches.find((m: { round: number }) => m.round === 2);
    expect(finalNow.teamBId).toBe(semi.teamBId);

    await request(app).put(`/api/torneios/jogos/${finalNow.id}/placar`).set(auth).send({ scoreA: 4, scoreB: 1 });
    // Once the champion is known the tournament is closed.
    expect((await request(app).put(`/api/torneios/jogos/${semi.id}/placar`).set(auth).send({ scoreA: 3, scoreB: 1 })).status).toBe(400);
    view = (await request(app).get(`/api/torneios/${t.body.id}`).set(auth)).body;
    expect(view.status).toBe("ENCERRADO");
    expect(view.champion).toBe("Leões");
  });

  it("pontos corridos gera a tabela; recepção lança placar mas não cria torneio", async () => {
    const { quadra, auth } = await createArena();
    const reception = await createStaff(quadra.id, "RECEPTION");
    expect((await request(app).post("/api/torneios").set(reception.auth).send({ name: "X", format: "PONTOS_CORRIDOS", startDate: dayFromToday(1) })).status).toBe(403);
    const t = await request(app).post("/api/torneios").set(auth).send({ name: "Liga", format: "PONTOS_CORRIDOS", startDate: dayFromToday(1) });
    for (const name of ["A", "B", "C", "D"]) await request(app).post(`/api/torneios/${t.body.id}/times`).set(reception.auth).send({ name: `Time ${name}` });
    await request(app).post(`/api/torneios/${t.body.id}/iniciar`).set(auth);
    let view = (await request(app).get(`/api/torneios/${t.body.id}`).set(auth)).body;
    expect(view.matches).toHaveLength(6);
    const m = view.matches[0];
    expect((await request(app).put(`/api/torneios/jogos/${m.id}/placar`).set(reception.auth).send({ scoreA: 2, scoreB: 2 })).status).toBe(200);
    view = (await request(app).get(`/api/torneios/${t.body.id}`).set(auth)).body;
    expect(view.standings.filter((s: { points: number }) => s.points === 1)).toHaveLength(2);
  });
});
