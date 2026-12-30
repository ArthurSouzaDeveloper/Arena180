import { Router } from "express";
import { z } from "zod";
import { arenaService } from "../../application/services/arenaService";
import { billingService } from "../../application/services/billingService";
import { signupService } from "../../application/services/signupService";
import { actorFrom } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
import { saveValidatedImage, upload } from "../../config/upload";
import { AppError } from "../../domain/errors";
import { AMENITIES } from "../../domain/amenities";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const router = Router();
router.use(authMiddleware);
router.use(staffMiddleware);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await arenaService.get(req.auth!.quadraId!));
  }),
);

router.get(
  "/assinatura",
  requirePermission("settings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await billingService.forArena(req.auth!.quadraId!));
  }),
);

router.get(
  "/primeiros-passos",
  requirePermission("settings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await signupService.firstSteps(req.auth!.quadraId!));
  }),
);

router.put(
  "/",
  requirePermission("settings.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        name: z.string().trim().min(2, "Nome muito curto").max(80).optional(),
        contactPhone: z.string().trim().max(30).nullable().optional(),
        noShowDepositAfter: z.coerce.number().int().min(1).max(20).nullable().optional(),
        noShowDepositPercent: z.coerce.number().int().min(10).max(100).optional(),
        brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").nullable().optional(),
        about: z.string().max(600, "Texto muito longo (até 600 caracteres)").nullable().optional(),
        address: z.string().max(160).nullable().optional(),
        instagram: z.string().max(80).nullable().optional(),
        privacyEmail: z.union([z.string().trim().email("E-mail inválido"), z.literal("")]).nullable().optional(),
        amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length).optional(),
        showEventsPublicly: z.boolean().optional(),
      })
      .parse(req.body);
    res.json(await arenaService.update(actorFrom(req), data));
  }),
);

const imageKind = (raw: string) => {
  if (raw === "logo") return "logo" as const;
  if (raw === "capa") return "cover" as const;
  throw new AppError("Imagem desconhecida");
};

router.post(
  "/imagem/:tipo",
  requirePermission("settings.manage"),
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const kind = imageKind(req.params.tipo);
    if (!req.file) throw new AppError("Escolha uma imagem");
    res.json(await arenaService.setImage(actorFrom(req), kind, saveValidatedImage(req.file)));
  }),
);

router.delete(
  "/imagem/:tipo",
  requirePermission("settings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await arenaService.setImage(actorFrom(req), imageKind(req.params.tipo), null));
  }),
);

export default router;
