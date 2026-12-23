import { Router } from "express";
import { z } from "zod";
import { subscriptionService } from "../../application/services/subscriptionService";
import { actorFrom } from "../../application/services/auditService";
import { can } from "../../domain/permissions";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const router = Router();
router.use(authMiddleware);
router.use(staffMiddleware);

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido");
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido");
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const priceSchema = z.coerce.number().min(0, "Valor inválido").max(100000);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { mes } = z.object({ mes: monthSchema }).parse(req.query);
    const data = await subscriptionService.overview(req.auth!.quadraId!, mes);
    // Reception sees what each player owes, not the arena's monthly totals.
    res.json(can(req.auth!.role, "revenue.view") ? data : { ...data, totals: { active: data.totals.active } });
  }),
);

router.post(
  "/",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        courtId: z.string().uuid(),
        weekday: z.coerce.number().int().min(0).max(6),
        startTime: timeSchema,
        startDate: dateSchema.optional(),
        customerId: z.string().uuid().optional(),
        customerName: z.string().trim().max(120).optional(),
        customerPhone: z.string().trim().max(30).optional(),
        price: priceSchema.optional(),
      })
      .parse(req.body);
    const created = await subscriptionService.adminCreate(actorFrom(req), { canSetPrice: can(req.auth!.role, "courts.manage") }, data);
    res.status(201).json(created);
  }),
);

router.put(
  "/:id/valor",
  requirePermission("courts.manage"),
  asyncHandler(async (req, res) => {
    const { price } = z.object({ price: priceSchema }).parse(req.body);
    res.json(await subscriptionService.updatePrice(actorFrom(req), req.params.id, price));
  }),
);

router.post(
  "/:id/receber",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({ month: monthSchema, method: z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"]) })
      .parse(req.body);
    res.status(201).json(await subscriptionService.receiveMonth(actorFrom(req), req.params.id, data));
  }),
);

router.post(
  "/:id/cancelar",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await subscriptionService.adminCancelById(actorFrom(req), req.params.id));
  }),
);

export default router;
