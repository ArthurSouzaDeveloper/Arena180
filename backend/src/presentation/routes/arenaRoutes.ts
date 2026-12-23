import { Router } from "express";
import { z } from "zod";
import { arenaService } from "../../application/services/arenaService";
import { actorFrom } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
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
      })
      .parse(req.body);
    res.json(await arenaService.update(actorFrom(req), data));
  }),
);

export default router;
