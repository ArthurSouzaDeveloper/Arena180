import { beforeEach, describe, expect, it } from "vitest";
import { subscriptionService } from "../src/application/services/subscriptionService";
import { addDaysIso, brazilTodayIso, weekdayOfIso } from "../src/domain/time";
import { app, createArena, prisma, request, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("mensalistas", () => {
  it("renova as ocorrências pulando data bloqueada, sem quebrar a rotina", async () => {
    const { slug, court, auth } = await createArena({ mensalistaHourlyRate: 100 });
    const weekday = weekdayOfIso(addDaysIso(brazilTodayIso(), 2));

    const created = await request(app)
      .post(`/api/booking/${slug}/courts/${court.id}/mensalista`)
      .send({ weekday, startTime: "20:00", customerName: "Mensalista", customerPhone: "11988887777", acceptedPrivacy: true });
    expect(created.status).toBe(201);
    const initial = await prisma.booking.count({ where: { subscriptionId: created.body.id } });
    expect(initial).toBeGreaterThan(0);

    // Block one future occurrence that has not been generated yet.
    const lastInitial = await prisma.booking.findFirst({
      where: { subscriptionId: created.body.id },
      orderBy: { date: "desc" },
    });
    const blockedDate = addDaysIso(lastInitial!.date.toISOString().slice(0, 10), 7);
    const block = await request(app).post(`/api/courts/${court.id}/blocks`).set(auth).send({ date: blockedDate, reason: "Feriado" });
    expect(block.status).toBe(201);

    await subscriptionService.extendOccurrences();

    const dates = (await prisma.booking.findMany({ where: { subscriptionId: created.body.id }, select: { date: true } })).map(
      (b) => b.date.toISOString().slice(0, 10),
    );
    expect(dates).not.toContain(blockedDate);
    expect(dates).toContain(addDaysIso(blockedDate, 7));
    expect(dates.length).toBeGreaterThan(initial);

    // Running the routine again creates nothing new and never duplicates.
    await subscriptionService.extendOccurrences();
    expect(await prisma.booking.count({ where: { subscriptionId: created.body.id } })).toBe(dates.length);
  });
});
