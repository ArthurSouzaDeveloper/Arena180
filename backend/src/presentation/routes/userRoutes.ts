import { Router } from "express";
import { z } from "zod";
import { userService } from "../../application/services/userService";
import { actorFrom, auditService } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const roleSchema = z.enum(["OWNER", "MANAGER", "RECEPTION"]);
const passwordSchema = z.string().min(8, "A senha precisa ter pelo menos 8 caracteres").max(100);

export const userRouter = Router();
userRouter.use(authMiddleware, staffMiddleware, requirePermission("users.manage"));

userRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await userService.list(req.auth!.quadraId!));
  }),
);

userRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const data = z
      .object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email("E-mail inválido"), role: roleSchema, password: passwordSchema })
      .parse(req.body);
    res.status(201).json(await userService.create(actorFrom(req), data));
  }),
);

userRouter.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const data = z
      .object({ name: z.string().trim().min(2).max(120).optional(), role: roleSchema.optional(), active: z.boolean().optional() })
      .parse(req.body);
    res.json(await userService.update(actorFrom(req), req.params.id, data));
  }),
);

userRouter.put(
  "/:id/senha",
  asyncHandler(async (req, res) => {
    const { password } = z.object({ password: passwordSchema }).parse(req.body);
    await userService.resetPassword(actorFrom(req), req.params.id, password);
    res.status(204).send();
  }),
);

export const auditRouter = Router();
auditRouter.use(authMiddleware, staffMiddleware, requirePermission("audit.view"));

auditRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }).parse(req.query);
    res.json(await auditService.list(req.auth!.quadraId!, limit));
  }),
);
