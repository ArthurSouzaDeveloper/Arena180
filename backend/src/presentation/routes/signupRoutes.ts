import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { env } from "../../config/env";
import { signupService } from "../../application/services/signupService";
import { AppError } from "../../domain/errors";
import { TRIAL_DAYS } from "../../domain/billing";
import { asyncHandler } from "../middlewares/errorHandler";

const router = Router();

// Each call creates an arena and an account: a tight cap keeps scripts from filling the database.
const signupRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  message: { message: "Muitos cadastros a partir desta conexão. Tente de novo mais tarde." },
});

const signupSchema = z.object({
  arenaName: z.string().trim().min(3, "Nome da arena muito curto").max(80),
  ownerName: z.string().trim().min(2, "Informe seu nome").max(120),
  email: z.string().trim().email("E-mail inválido").max(160),
  phone: z.string().trim().min(10, "Informe o celular com DDD").max(30),
  password: z.string().min(10, "A senha precisa ter pelo menos 10 caracteres").max(200),
  acceptedTerms: z.literal(true, { errorMap: () => ({ message: "Aceite os termos de uso para continuar" }) }),
});

router.get("/", (_req, res) => {
  res.json({ open: env.publicSignup, trialDays: env.saasMonthlyFee > 0 ? TRIAL_DAYS : null, monthlyFee: env.saasMonthlyFee || null });
});

router.post(
  "/",
  signupRateLimit,
  asyncHandler(async (req, res) => {
    if (!env.publicSignup) throw new AppError("O cadastro de novas arenas está fechado no momento.", 403);
    const data = signupSchema.parse(req.body);
    res.status(201).json(await signupService.signup(data));
  }),
);

export default router;
