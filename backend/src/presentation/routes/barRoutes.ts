import { Router } from "express";
import { z } from "zod";
import { tabService } from "../../application/services/tabService";
import { cashService } from "../../application/services/cashService";
import { actorFrom } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const method = z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"]);

/** Comandas: open tabs at the bar, paid when they close. */
export const tabRouter = Router();
tabRouter.use(authMiddleware, staffMiddleware, requirePermission("cash.operate"));

tabRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(["ABERTA", "FECHADA"]).optional() }).parse(req.query);
    res.json(await tabService.list(req.auth!.quadraId!, status));
  }),
);

tabRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const data = z
      .object({ label: z.string().trim().min(1, "Dê um nome para a comanda").max(60), customerId: z.string().uuid().optional(), bookingId: z.string().uuid().optional() })
      .parse(req.body);
    res.status(201).json(await tabService.open(actorFrom(req), data));
  }),
);

tabRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await tabService.get(req.auth!.quadraId!, req.params.id));
  }),
);

tabRouter.post(
  "/:id/itens",
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        productId: z.string().uuid().optional(),
        name: z.string().trim().max(80).optional(),
        unitPrice: z.coerce.number().positive().max(100000).optional(),
        quantity: z.coerce.number().int().min(1).max(500),
      })
      .parse(req.body);
    res.status(201).json(await tabService.addItem(actorFrom(req), req.params.id, data));
  }),
);

tabRouter.delete(
  "/:id/itens/:itemId",
  asyncHandler(async (req, res) => {
    res.json(await tabService.cancelItem(actorFrom(req), req.params.id, req.params.itemId));
  }),
);

tabRouter.post(
  "/:id/pagamentos",
  asyncHandler(async (req, res) => {
    const data = z.object({ amount: z.coerce.number().positive().max(100000), method }).parse(req.body);
    res.status(201).json(await tabService.pay(actorFrom(req), req.params.id, data));
  }),
);

tabRouter.post(
  "/:id/fechar",
  asyncHandler(async (req, res) => {
    res.json(await tabService.close(actorFrom(req), req.params.id));
  }),
);

tabRouter.post(
  "/:id/cancelar",
  asyncHandler(async (req, res) => {
    await tabService.cancel(actorFrom(req), req.params.id);
    res.status(204).send();
  }),
);

/** Caixa: the cash drawer of the shift. */
export const cashRouter = Router();
cashRouter.use(authMiddleware, staffMiddleware, requirePermission("cash.operate"));

cashRouter.get(
  "/atual",
  asyncHandler(async (req, res) => {
    res.json(await cashService.current(req.auth!.quadraId!));
  }),
);

cashRouter.post(
  "/abrir",
  asyncHandler(async (req, res) => {
    const { openingAmount } = z.object({ openingAmount: z.coerce.number().min(0).max(1_000_000) }).parse(req.body);
    res.status(201).json(await cashService.open(actorFrom(req), openingAmount));
  }),
);

cashRouter.post(
  "/movimentos",
  asyncHandler(async (req, res) => {
    const data = z
      .object({ type: z.enum(["SANGRIA", "SUPRIMENTO"]), amount: z.coerce.number().positive().max(1_000_000), reason: z.string().trim().min(2, "Diga o motivo").max(200) })
      .parse(req.body);
    res.status(201).json(await cashService.move(actorFrom(req), data));
  }),
);

cashRouter.post(
  "/fechar",
  asyncHandler(async (req, res) => {
    const data = z.object({ countedAmount: z.coerce.number().min(0).max(1_000_000), notes: z.string().trim().max(500).optional() }).parse(req.body);
    res.json(await cashService.close(actorFrom(req), data));
  }),
);

cashRouter.get(
  "/historico",
  requirePermission("finance.manage"),
  asyncHandler(async (req, res) => {
    res.json(await cashService.history(req.auth!.quadraId!));
  }),
);

cashRouter.get(
  "/:id",
  requirePermission("finance.manage"),
  asyncHandler(async (req, res) => {
    res.json(await cashService.get(req.auth!.quadraId!, req.params.id));
  }),
);
