import { Router } from "express";
import { z } from "zod";
import { bookingService } from "../../application/services/bookingService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, ownerMiddleware, requirePermission } from "../middlewares/auth";
import { actorFrom } from "../../application/services/auditService";
import { can } from "../../domain/permissions";
import { financeService } from "../../application/services/financeService";
import { noShowService } from "../../application/services/noShowService";

const router = Router();

router.use(authMiddleware);
router.use(ownerMiddleware);

const listQuerySchema = z.object({
  courtId: z.string().optional(),
  status: z.enum(["CONFIRMADA", "PENDENTE_PAGAMENTO", "CANCELADA"]).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  q: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filters = listQuerySchema.parse(req.query);
    const bookings = await bookingService.listAllForQuadra(req.auth!.quadraId!, filters);
    res.json(bookings);
  }),
);

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido");

router.get(
  "/agenda",
  asyncHandler(async (req, res) => {
    const { date } = z.object({ date: dateSchema }).parse(req.query);
    res.json(await bookingService.agenda(req.auth!.quadraId!, date));
  }),
);

router.post(
  "/",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        courtId: z.string().uuid(),
        date: dateSchema,
        startTime: timeSchema,
        slots: z.coerce.number().int().min(1).max(8).default(1),
        customerId: z.string().uuid().optional(),
        customerName: z.string().trim().max(120).optional(),
        customerPhone: z.string().trim().max(30).optional(),
        price: z.coerce.number().min(0).max(100000).optional(),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(req.body);
    const booking = await bookingService.adminCreate(actorFrom(req), { canSetPrice: can(req.auth!.role, "courts.manage") }, data);
    res.status(201).json(booking);
  }),
);

router.get(
  "/:bookingId/pagamentos",
  asyncHandler(async (req, res) => {
    res.json(await financeService.bookingPayments(req.auth!.quadraId!, req.params.bookingId));
  }),
);

router.post(
  "/:bookingId/pagamentos",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        amount: z.coerce.number().positive("Informe o valor").max(100000),
        method: z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"]),
        notes: z.string().trim().max(300).optional(),
      })
      .parse(req.body);
    res.status(201).json(await financeService.registerPayment(actorFrom(req), req.params.bookingId, data));
  }),
);

router.put(
  "/:bookingId/remarcar",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z.object({ courtId: z.string().uuid(), date: dateSchema, startTime: timeSchema }).parse(req.body);
    res.json(await bookingService.reschedule(actorFrom(req), req.params.bookingId, data));
  }),
);

router.post(
  "/:bookingId/falta",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await noShowService.mark(actorFrom(req), req.params.bookingId));
  }),
);

router.delete(
  "/:bookingId/falta",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await noShowService.unmark(actorFrom(req), req.params.bookingId));
  }),
);

router.post(
  "/:bookingId/dispensar-sinal",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    res.json(await noShowService.waiveDeposit(actorFrom(req), req.params.bookingId));
  }),
);

router.put(
  "/:courtId/:bookingId/cancel",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const booking = await bookingService.adminCancel(actorFrom(req), req.params.courtId, req.params.bookingId);
    res.json(booking);
  }),
);

export default router;
