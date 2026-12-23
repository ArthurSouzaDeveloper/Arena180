import { beforeEach, describe, expect, it } from "vitest";
import { app, book, createArena, createStaff, dayFromToday, prisma, request, resetDatabase } from "./helpers";

// 1x1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

describe("marca da arena e privacidade", () => {
  beforeEach(resetDatabase);

  it("mostra a marca da arena na página pública e só dono e gerente mudam", async () => {
    const { quadra, slug, auth } = await createArena();

    const bad = await request(app).put("/api/arena").set(auth).send({ brandColor: "azul" });
    expect(bad.status).toBe(400);

    const saved = await request(app)
      .put("/api/arena")
      .set(auth)
      .send({ brandColor: "#0f766e", about: "  Areia nova.  ", instagram: "https://instagram.com/arena.teste/", address: "", privacyEmail: "lgpd@arena.local" });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ brandColor: "#0F766E", about: "Areia nova.", instagram: "arena.teste", address: null, privacyEmail: "lgpd@arena.local" });

    const logo = await request(app).post("/api/arena/imagem/logo").set(auth).attach("image", PNG, { filename: "logo.png", contentType: "image/png" });
    expect(logo.status).toBe(200);
    expect(logo.body.logoUrl).toMatch(/^\/uploads\/.+\.png$/);

    // A file that only claims to be an image is refused.
    const fake = await request(app)
      .post("/api/arena/imagem/capa")
      .set(auth)
      .attach("image", Buffer.from("<html></html>"), { filename: "capa.png", contentType: "image/png" });
    expect(fake.status).toBe(400);

    const pub = await request(app).get(`/api/booking/${slug}/courts`);
    expect(pub.body.brand).toMatchObject({ color: "#0F766E", about: "Areia nova.", instagram: "arena.teste", logoUrl: logo.body.logoUrl, coverUrl: null });

    const privacy = await request(app).get(`/api/booking/${slug}/privacy`);
    expect(privacy.body).toMatchObject({ arenaName: quadra.name, privacyEmail: "lgpd@arena.local" });

    const reception = await createStaff(quadra.id, "RECEPTION");
    expect((await request(app).put("/api/arena").set(reception.auth).send({ brandColor: "#000000" })).status).toBe(403);
    expect((await request(app).delete("/api/arena/imagem/logo").set(reception.auth)).status).toBe(403);

    const removed = await request(app).delete("/api/arena/imagem/logo").set(auth);
    expect(removed.body.logoUrl).toBeNull();
  });

  it("só reserva online quem aceita o aviso de privacidade, e guarda quando aceitou", async () => {
    const { quadra, slug, court } = await createArena();
    const date = dayFromToday(2);

    const refused = await request(app)
      .post(`/api/booking/${slug}/courts/${court.id}`)
      .send({ date, startTime: "18:00", customerName: "Ana", customerPhone: "11977776666" });
    expect(refused.status).toBe(400);
    expect(await prisma.booking.count()).toBe(0);

    // Registered at the counter first: no acceptance yet.
    await prisma.customer.create({ data: { quadraId: quadra.id, name: "Ana", phone: "11977776666" } });

    expect((await book(slug, court.id, date, "18:00", "Ana", "11977776666")).status).toBe(201);
    const first = await prisma.customer.findFirstOrThrow({ where: { phone: "11977776666" } });
    expect(first.privacyAcceptedAt).not.toBeNull();

    expect((await book(slug, court.id, date, "19:00", "Ana", "11977776666")).status).toBe(201);
    const again = await prisma.customer.findFirstOrThrow({ where: { phone: "11977776666" } });
    expect(again.privacyAcceptedAt).toEqual(first.privacyAcceptedAt);
  });
});
