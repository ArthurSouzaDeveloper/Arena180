import { Router } from "express";
import { z } from "zod";
import { courtService } from "../../application/services/courtService";
import { bookingService } from "../../application/services/bookingService";
import { subscriptionService } from "../../application/services/subscriptionService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, ownerMiddleware, requirePermission } from "../middlewares/auth";
import { actorFrom, auditService } from "../../application/services/auditService";
import { saveValidatedImage, upload } from "../../config/upload";
import { AppError } from "../../domain/errors";

const router = Router();

router.use(authMiddleware);
router.use(ownerMiddleware);

const manage = requirePermission("courts.manage");
const bookings = requirePermission("bookings.manage");

const createSchema = z.object({
  name: z.string().min(1),
  hourlyRate: z.coerce.number().positive().max(100000),
  slotMinutes: z.coerce.number().int().min(5).max(480).optional(),
  extraBlockMinutes: z.coerce.number().int().min(0).max(480).optional(),
  extraBlockPrice: z.coerce.number().min(0).max(100000).optional(),
  mensalistaHourlyRate: z.coerce.number().positive().max(100000).nullable().optional(),
  sport: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(60, "Descrição muito longa (até 60 caracteres)").nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  hourlyRate: z.coerce.number().positive().max(100000).optional(),
  slotMinutes: z.coerce.number().int().min(5).max(480).optional(),
  extraBlockMinutes: z.coerce.number().int().min(0).max(480).optional(),
  extraBlockPrice: z.coerce.number().min(0).max(100000).optional(),
  mensalistaHourlyRate: z.coerce.number().positive().max(100000).nullable().optional(),
  sport: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(60, "Descrição muito longa (até 60 caracteres)").nullable().optional(),
  active: z.boolean().optional(),
});

const hoursSchema = z.array(
  z.object({
    weekday: z.number().int().min(0).max(6),
    openTime: z.string(),
    closeTime: z.string(),
    closed: z.boolean(),
  }),
);

const blockSchema = z.object({
  date: z.string().min(1),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  reason: z.string().optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const courts = await courtService.list(req.auth!.quadraId!);
    res.json(courts);
  }),
);

router.post(
  "/",
  manage,
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    const court = await courtService.create({ quadraId: req.auth!.quadraId!, ...data });
    res.status(201).json(court);
  }),
);

router.put(
  "/:id",
  manage,
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const court = await courtService.update(req.params.id, req.auth!.quadraId!, data);
    await auditService.record(actorFrom(req), { action: "court.update", entity: "court", entityId: court.id, summary: `Alterou a quadra ${court.name}` });
    res.json(court);
  }),
);

router.delete(
  "/:id",
  manage,
  asyncHandler(async (req, res) => {
    const result = await courtService.remove(req.params.id, req.auth!.quadraId!);
    await auditService.record(actorFrom(req), {
      action: result.archived ? "court.archive" : "court.delete",
      entity: "court",
      entityId: req.params.id,
      summary: result.archived ? `Arquivou a quadra ${result.name}` : `Excluiu a quadra ${result.name}`,
    });
    res.json(result);
  }),
);

router.post(
  "/:id/foto",
  manage,
  upload.single("image"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError("Escolha uma imagem");
    const court = await courtService.setPhoto(req.params.id, req.auth!.quadraId!, saveValidatedImage(req.file));
    await auditService.record(actorFrom(req), { action: "court.photo", entity: "court", entityId: court.id, summary: `Trocou a foto da quadra ${court.name}` });
    res.json(court);
  }),
);

router.delete(
  "/:id/foto",
  manage,
  asyncHandler(async (req, res) => {
    const court = await courtService.setPhoto(req.params.id, req.auth!.quadraId!, null);
    await auditService.record(actorFrom(req), { action: "court.photo", entity: "court", entityId: court.id, summary: `Tirou a foto da quadra ${court.name}` });
    res.json(court);
  }),
);

router.put(
  "/:id/hours",
  manage,
  asyncHandler(async (req, res) => {
    const hours = hoursSchema.parse(req.body);
    const result = await courtService.setHours(req.params.id, req.auth!.quadraId!, hours);
    await auditService.record(actorFrom(req), { action: "court.hours", entity: "court", entityId: req.params.id, summary: "Alterou os horários de funcionamento de uma quadra" });
    res.json(result);
  }),
);

router.post(
  "/:id/blocks",
  manage,
  asyncHandler(async (req, res) => {
    const data = blockSchema.parse(req.body);
    const block = await courtService.addBlock(req.params.id, req.auth!.quadraId!, data);
    const when = `${data.date.split("-").reverse().join("/")}${data.startTime ? ` das ${data.startTime} às ${data.endTime}` : " (dia todo)"}`;
    await auditService.record(actorFrom(req), { action: "block.create", entity: "court", entityId: req.params.id, summary: `Bloqueou uma quadra em ${when}` });
    res.status(201).json(block);
  }),
);

router.delete(
  "/:id/blocks/:blockId",
  manage,
  asyncHandler(async (req, res) => {
    await courtService.removeBlock(req.params.id, req.auth!.quadraId!, req.params.blockId);
    await auditService.record(actorFrom(req), { action: "block.delete", entity: "court", entityId: req.params.id, summary: "Removeu um bloqueio de quadra" });
    res.status(204).send();
  }),
);

router.get(
  "/:id/bookings",
  asyncHandler(async (req, res) => {
    const bookings = await bookingService.listForCourt(req.auth!.quadraId!, req.params.id);
    res.json(bookings);
  }),
);

router.put(
  "/:id/bookings/:bookingId/cancel",
  bookings,
  asyncHandler(async (req, res) => {
    const booking = await bookingService.adminCancel(actorFrom(req), req.params.id, req.params.bookingId);
    res.json(booking);
  }),
);

router.get(
  "/:id/subscriptions",
  asyncHandler(async (req, res) => {
    const subscriptions = await subscriptionService.adminList(req.auth!.quadraId!, req.params.id);
    res.json(subscriptions);
  }),
);

router.put(
  "/:id/subscriptions/:subscriptionId/cancel",
  bookings,
  asyncHandler(async (req, res) => {
    const subscription = await subscriptionService.adminCancel(
      actorFrom(req),
      req.params.id,
      req.params.subscriptionId,
    );
    res.json(subscription);
  }),
);

export default router;
