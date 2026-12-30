import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, dayFromToday, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("página pública da arena", () => {
  it("mostra comodidades, horário de funcionamento e dados da quadra", async () => {
    const { slug, court, auth } = await createArena();
    await request(app).put("/api/arena").set(auth).send({ amenities: ["wifi", "estacionamento", "wifi"] }).expect(200);
    await request(app).put(`/api/courts/${court.id}`).set(auth).send({ description: "Areia · iluminada" }).expect(200);

    const res = await request(app).get(`/api/booking/${slug}/courts`).expect(200);
    expect(res.body.amenities).toEqual(["wifi", "estacionamento"]);
    expect(res.body.openingHours).toHaveLength(7);
    expect(res.body.openingHours[1]).toMatchObject({ closed: false, openTime: "08:00", closeTime: "23:00" });
    expect(res.body.courts[0]).toMatchObject({ description: "Areia · iluminada", photoUrl: null });
    expect(res.body.courts[0].hours).toBeUndefined();
  });

  it("recusa comodidade fora da lista", async () => {
    const { auth } = await createArena();
    await request(app).put("/api/arena").set(auth).send({ amenities: ["piscina"] }).expect(400);
  });

  it("lista turmas com vagas e torneios com inscrição aberta, sem dados de alunos", async () => {
    const { slug, quadra, court } = await createArena();
    await prisma.classGroup.create({
      data: { quadraId: quadra.id, courtId: court.id, name: "Iniciante", weekdays: [2, 4], startTime: "19:00", endTime: "20:00", capacity: 8, monthlyPrice: 180 },
    });
    await prisma.tournament.create({ data: { quadraId: quadra.id, name: "Copa de Verão", format: "MATA_MATA", startDate: new Date(dayFromToday(20)) } });

    const res = await request(app).get(`/api/booking/${slug}/courts`).expect(200);
    expect(res.body.events.classes).toHaveLength(1);
    expect(res.body.events.classes[0]).toMatchObject({ name: "Iniciante", spotsLeft: 8 });
    expect(res.body.events.tournaments[0]).toMatchObject({ name: "Copa de Verão" });

    await prisma.quadra.update({ where: { id: quadra.id }, data: { showEventsPublicly: false } });
    const hidden = await request(app).get(`/api/booking/${slug}/courts`).expect(200);
    expect(hidden.body.events).toEqual({ classes: [], tournaments: [] });
  });

  it("resume a lotação de cada dia e fica lotado quando todos os horários saem", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(3);
    // One slot a day: 22:00–23:00.
    const hours = Array.from({ length: 7 }, (_, weekday) => ({ weekday, openTime: "22:00", closeTime: "23:00", closed: false }));
    await request(app).put(`/api/courts/${court.id}/hours`).set(auth).send(hours).expect(200);

    let res = await request(app).get(`/api/booking/${slug}/days`).query({ from: date, days: 2 }).expect(200);
    expect(res.body).toEqual([
      { date, free: 1, total: 1, level: "LIVRE" },
      { date: dayFromToday(4), free: 1, total: 1, level: "LIVRE" },
    ]);

    await book(slug, court.id, date, "22:00").expect(201);
    res = await request(app).get(`/api/booking/${slug}/days`).query({ from: date, days: 1 }).expect(200);
    expect(res.body[0]).toMatchObject({ free: 0, level: "LOTADO" });
  });

  it("marca dia fechado e bloqueio de dia inteiro", async () => {
    const { slug, court, auth } = await createArena();
    const date = dayFromToday(5);
    await request(app).post(`/api/courts/${court.id}/blocks`).set(auth).send({ date }).expect(201);
    const res = await request(app).get(`/api/booking/${slug}/days`).query({ from: date, days: 1 }).expect(200);
    expect(res.body[0].level).toBe("FECHADO");
  });

  it("traz todas as quadras do dia na grade, com os horários reservados", async () => {
    const { slug, court, auth } = await createArena();
    const second = await request(app).post("/api/courts").set(auth).send({ name: "Beach 2", hourlyRate: 90, slotMinutes: 90 }).expect(201);
    const date = dayFromToday(6);
    await book(slug, court.id, date, "10:00").expect(201);

    const res = await request(app).get(`/api/booking/${slug}/grid`).query({ date }).expect(200);
    expect(res.body.date).toBe(date);
    expect(res.body.courts.map((c: { name: string }) => c.name)).toEqual(["Beach 2", "Society 1"]);
    const society = res.body.courts.find((c: { id: string }) => c.id === court.id);
    expect(society.slots.find((s: { startTime: string }) => s.startTime === "10:00").available).toBe(false);
    const beach = res.body.courts.find((c: { id: string }) => c.id === second.body.id);
    expect(beach.slots[1]).toMatchObject({ startTime: "09:30", endTime: "11:00", available: true });
  });

  it("limita a consulta de dias", async () => {
    const { slug } = await createArena();
    await request(app).get(`/api/booking/${slug}/days`).query({ from: dayFromToday(0), days: 60 }).expect(400);
  });
});
