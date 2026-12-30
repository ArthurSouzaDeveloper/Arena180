import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { AppError } from "../../domain/errors";
import { slugify, TRIAL_DAYS } from "../../domain/billing";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";
import { addDaysIso, brazilTodayIso } from "../../domain/time";

/** Paths the app already uses, so no arena can take them as its slug. */
const RESERVED = new Set(["admin", "api", "login", "cadastro", "superadmin", "tv", "agendar", "uploads"]);

export interface SignupInput {
  arenaName: string;
  ownerName: string;
  email: string;
  password: string;
  phone: string;
}

async function freeSlug(name: string) {
  const base = slugify(name) || "arena";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    if (RESERVED.has(candidate)) continue;
    if (!(await prisma.quadra.findUnique({ where: { slug: candidate }, select: { id: true } }))) return candidate;
  }
  throw new AppError("Não foi possível criar o endereço da arena. Tente outro nome.");
}

export const signupService = {
  /**
   * Self-service sign-up: creates the arena, its owner and a free trial.
   * The arena starts empty: courts, hours and prices are set up by the owner
   * in the first-steps checklist. Nothing fictitious is created.
   */
  async signup(input: SignupInput) {
    const email = input.email.trim().toLowerCase();
    const phone = normalizePhone(input.phone);
    if (!isValidPhone(phone)) throw new AppError(PHONE_ERROR);
    if (await prisma.user.findUnique({ where: { email } })) {
      throw new AppError("Já existe uma conta com esse e-mail. Entre pela tela de login.");
    }
    const slug = await freeSlug(input.arenaName);
    const password = await bcrypt.hash(input.password, 12);
    const fee = env.saasMonthlyFee > 0 ? env.saasMonthlyFee : 0;

    try {
      const quadra = await prisma.quadra.create({
        data: {
          name: input.arenaName.trim(),
          slug,
          contactPhone: phone,
          monthlyFee: new Prisma.Decimal(fee),
          trialEndsAt: fee > 0 ? new Date(addDaysIso(brazilTodayIso(), TRIAL_DAYS)) : null,
          users: { create: { name: input.ownerName.trim(), email, password, phone, role: "OWNER" } },
        },
        include: { users: true },
      });
      const owner = quadra.users[0];
      await prisma.auditEvent.create({
        data: { quadraId: quadra.id, userId: owner.id, userName: owner.name, action: "arena.signup", entity: "arena", entityId: quadra.id, summary: "Criou a arena pelo cadastro" },
      });
      const token = jwt.sign({ userId: owner.id, quadraId: quadra.id, role: owner.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn } as jwt.SignOptions);
      return { token, slug };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError("Esse e-mail ou endereço acabou de ser usado. Tente de novo.");
      }
      throw err;
    }
  },

  /** What a new arena still has to do before it can take bookings. */
  async firstSteps(quadraId: string) {
    const [quadra, courts, bookings, customers, staff] = await Promise.all([
      prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: { slug: true, logoUrl: true, brandColor: true, contactPhone: true } }),
      prisma.court.count({ where: { quadraId, active: true } }),
      prisma.booking.count({ where: { court: { quadraId } } }),
      prisma.customer.count({ where: { quadraId } }),
      prisma.user.count({ where: { quadraId } }),
    ]);
    return {
      slug: quadra.slug,
      steps: [
        { key: "quadra", done: courts > 0 },
        { key: "reserva", done: bookings > 0 },
        { key: "marca", done: Boolean(quadra.logoUrl || quadra.brandColor) },
        { key: "clientes", done: customers > 0 },
        { key: "equipe", done: staff > 1 },
      ],
    };
  },
};
