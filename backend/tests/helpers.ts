import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { addDaysIso, brazilTodayIso } from "../src/domain/time";

export const app = createApp();

export async function resetDatabase() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "racha_items", "rachas", "products", "bookings", "subscriptions", "court_blocks", "court_hours", "courts", "users", "quadras" CASCADE`,
  );
}

let counter = 0;

/** Creates an arena with its owner and one court (60-min slots, open 08–23 every day). */
export async function createArena(courtOverrides: { hourlyRate?: number; slotMinutes?: number; mensalistaHourlyRate?: number } = {}) {
  counter += 1;
  const slug = `arena-teste-${counter}`;
  const email = `dono${counter}@teste.local`;
  const quadra = await prisma.quadra.create({ data: { name: `Arena Teste ${counter}`, slug } });
  await prisma.user.create({
    data: { name: "Dono", email, password: await bcrypt.hash("senha-teste", 4), quadraId: quadra.id },
  });
  const login = await request(app).post("/api/auth/login").send({ email, password: "senha-teste" });
  const token: string = login.body.token;
  const auth = { Authorization: `Bearer ${token}` };

  const courtRes = await request(app)
    .post("/api/courts")
    .set(auth)
    .send({ name: "Society 1", hourlyRate: 120, slotMinutes: 60, ...courtOverrides });

  return { quadra, slug, auth, court: courtRes.body as { id: string; slotMinutes: number } };
}

/** A calendar day `days` from today in Brazil, as YYYY-MM-DD. */
export function dayFromToday(days: number) {
  return addDaysIso(brazilTodayIso(), days);
}

export function book(slug: string, courtId: string, date: string, startTime: string, name = "Cliente Teste") {
  return request(app)
    .post(`/api/booking/${slug}/courts/${courtId}`)
    .send({ date, startTime, customerName: name, customerPhone: "11999990000" });
}

export { prisma, request };
