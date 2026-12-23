import { Router } from "express";
import { z } from "zod";
import { reportService } from "../../application/services/reportService";
import { communicationService } from "../../application/services/communicationService";
import { actorFrom } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");

export const reportRouter = Router();
reportRouter.use(authMiddleware, staffMiddleware, requirePermission("revenue.view"));
reportRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { from, to } = z.object({ from: dateSchema, to: dateSchema }).parse(req.query);
    res.json(await reportService.overview(req.auth!.quadraId!, from, to));
  }),
);

export const communicationRouter = Router();
communicationRouter.use(authMiddleware, staffMiddleware, requirePermission("customers.manage"));
communicationRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await communicationService.overview(req.auth!.quadraId!));
  }),
);
communicationRouter.put(
  "/modelos",
  requirePermission("settings.manage"),
  asyncHandler(async (req, res) => {
    const text = z.string().trim().min(5, "Mensagem muito curta").max(600, "Mensagem muito longa");
    const data = z.object({ lembrete: text.optional(), cobranca: text.optional(), saudade: text.optional() }).parse(req.body);
    res.json(await communicationService.saveTemplates(actorFrom(req), data));
  }),
);
