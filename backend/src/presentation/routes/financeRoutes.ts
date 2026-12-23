import { Router } from "express";
import { z } from "zod";
import { financeService } from "../../application/services/financeService";
import { actorFrom } from "../../application/services/auditService";
import { brazilTodayIso } from "../../domain/time";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const router = Router();
router.use(authMiddleware, staffMiddleware, requirePermission("finance.manage"));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const method = z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"]);

const entrySchema = z.object({
  type: z.enum(["RECEITA", "DESPESA"]),
  category: z.string().trim().min(1, "Escolha a categoria").max(60),
  description: z.string().trim().min(2, "Descreva o lançamento").max(160),
  amount: z.coerce.number().positive("Informe o valor").max(10_000_000),
  dueDate: date,
  paidAt: date.nullable().optional(),
  method: method.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

router.get(
  "/resumo",
  asyncHandler(async (req, res) => {
    const today = brazilTodayIso();
    const { from, to } = z.object({ from: date.default(`${today.slice(0, 8)}01`), to: date.default(today) }).parse(req.query);
    res.json(await financeService.summary(req.auth!.quadraId!, from, to));
  }),
);

router.get(
  "/lancamentos",
  asyncHandler(async (req, res) => {
    const filters = z
      .object({ from: date.optional(), to: date.optional(), type: z.enum(["RECEITA", "DESPESA"]).optional(), status: z.enum(["pago", "pendente"]).optional() })
      .parse(req.query);
    res.json(await financeService.listEntries(req.auth!.quadraId!, filters));
  }),
);

router.post(
  "/lancamentos",
  asyncHandler(async (req, res) => {
    res.status(201).json(await financeService.createEntry(actorFrom(req), entrySchema.parse(req.body)));
  }),
);

router.put(
  "/lancamentos/:id",
  asyncHandler(async (req, res) => {
    res.json(await financeService.updateEntry(actorFrom(req), req.params.id, entrySchema.omit({ type: true }).partial().parse(req.body)));
  }),
);

router.delete(
  "/lancamentos/:id",
  asyncHandler(async (req, res) => {
    await financeService.voidEntry(actorFrom(req), req.params.id);
    res.status(204).send();
  }),
);

router.post(
  "/pagamentos/:id/estornar",
  asyncHandler(async (req, res) => {
    await financeService.voidPayment(actorFrom(req), req.params.id);
    res.status(204).send();
  }),
);

export default router;
