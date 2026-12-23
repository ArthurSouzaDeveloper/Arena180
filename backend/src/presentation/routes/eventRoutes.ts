import { Router } from "express";
import { z } from "zod";
import { classService } from "../../application/services/classService";
import { tournamentService } from "../../application/services/tournamentService";
import { actorFrom } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido");
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido");
const methodSchema = z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO", "OUTRO"]);
const money = z.coerce.number().min(0, "Valor inválido").max(100000);
const name = z.string().trim().min(2, "Nome muito curto").max(80);
const phone = z.string().trim().max(30).nullable().optional();

// Classes -------------------------------------------------------------------
export const classRouter = Router();
classRouter.use(authMiddleware, staffMiddleware);

classRouter.get("/", asyncHandler(async (req, res) => res.json(await classService.list(req.auth!.quadraId!))));
classRouter.get("/professores", asyncHandler(async (req, res) => res.json(await classService.listTeachers(req.auth!.quadraId!))));
classRouter.post(
  "/professores",
  requirePermission("events.manage"),
  asyncHandler(async (req, res) => {
    const data = z.object({ name, phone }).parse(req.body);
    res.status(201).json(await classService.saveTeacher(actorFrom(req), null, data));
  }),
);
classRouter.put(
  "/professores/:id",
  requirePermission("events.manage"),
  asyncHandler(async (req, res) => {
    const data = z.object({ name, phone, active: z.boolean().optional() }).parse(req.body);
    res.json(await classService.saveTeacher(actorFrom(req), req.params.id, data));
  }),
);
classRouter.post(
  "/",
  requirePermission("events.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        name,
        teacherId: z.string().uuid().nullable().optional(),
        courtId: z.string().uuid(),
        weekdays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Escolha pelo menos um dia"),
        startTime: timeSchema,
        endTime: timeSchema,
        capacity: z.coerce.number().int().min(1).max(200),
        monthlyPrice: money,
        classPrice: money.nullable().optional(),
      })
      .parse(req.body);
    res.status(201).json(await classService.create(actorFrom(req), data));
  }),
);
classRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { mes } = z.object({ mes: monthSchema.optional() }).parse(req.query);
    res.json(await classService.get(req.auth!.quadraId!, req.params.id, mes));
  }),
);
classRouter.post("/:id/encerrar", requirePermission("events.manage"), asyncHandler(async (req, res) => res.json(await classService.end(actorFrom(req), req.params.id))));
classRouter.post(
  "/:id/alunos",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({ customerId: z.string().uuid().optional(), customerName: z.string().trim().max(120).optional(), customerPhone: z.string().trim().max(30).optional(), plan: z.enum(["MENSAL", "PACOTE"]) })
      .parse(req.body);
    res.status(201).json(await classService.enroll(actorFrom(req), req.params.id, data));
  }),
);
classRouter.delete("/alunos/:enrollmentId", requirePermission("bookings.manage"), asyncHandler(async (req, res) => res.json(await classService.unenroll(actorFrom(req), req.params.enrollmentId))));
classRouter.post(
  "/alunos/:enrollmentId/receber",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z.object({ method: methodSchema, month: monthSchema.optional(), classes: z.coerce.number().int().min(1).max(100).optional() }).parse(req.body);
    res.status(201).json(await classService.receive(actorFrom(req), req.params.enrollmentId, data));
  }),
);
classRouter.put(
  "/aulas/:bookingId/presenca",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const { marks } = z.object({ marks: z.array(z.object({ enrollmentId: z.string().uuid(), present: z.boolean() })).max(200) }).parse(req.body);
    res.json(await classService.attendance(actorFrom(req), req.params.bookingId, marks));
  }),
);

// Tournaments ---------------------------------------------------------------
export const tournamentRouter = Router();
tournamentRouter.use(authMiddleware, staffMiddleware);

tournamentRouter.get("/", asyncHandler(async (req, res) => res.json(await tournamentService.list(req.auth!.quadraId!))));
tournamentRouter.post(
  "/",
  requirePermission("events.manage"),
  asyncHandler(async (req, res) => {
    const data = z
      .object({ name, sport: z.string().trim().max(40).nullable().optional(), format: z.enum(["MATA_MATA", "PONTOS_CORRIDOS"]), startDate: dateSchema, entryFee: money.nullable().optional() })
      .parse(req.body);
    res.status(201).json(await tournamentService.create(actorFrom(req), data));
  }),
);
tournamentRouter.get("/:id", asyncHandler(async (req, res) => res.json(await tournamentService.get(req.auth!.quadraId!, req.params.id))));
tournamentRouter.post(
  "/:id/times",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z.object({ name, contactName: z.string().trim().max(80).nullable().optional(), contactPhone: phone }).parse(req.body);
    res.status(201).json(await tournamentService.addTeam(actorFrom(req), req.params.id, data));
  }),
);
tournamentRouter.delete("/times/:teamId", requirePermission("bookings.manage"), asyncHandler(async (req, res) => res.json(await tournamentService.removeTeam(actorFrom(req), req.params.teamId))));
tournamentRouter.post(
  "/times/:teamId/inscricao",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const { method } = z.object({ method: methodSchema }).parse(req.body);
    res.status(201).json(await tournamentService.payFee(actorFrom(req), req.params.teamId, method));
  }),
);
tournamentRouter.post("/:id/iniciar", requirePermission("events.manage"), asyncHandler(async (req, res) => res.json(await tournamentService.start(actorFrom(req), req.params.id))));
tournamentRouter.post("/:id/encerrar", requirePermission("events.manage"), asyncHandler(async (req, res) => res.json(await tournamentService.finish(actorFrom(req), req.params.id))));
tournamentRouter.put(
  "/jogos/:matchId/placar",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const score = z.coerce.number().int().min(0).max(999).nullable();
    const data = z.object({ scoreA: score, scoreB: score }).parse(req.body);
    res.json(await tournamentService.setResult(actorFrom(req), req.params.matchId, data));
  }),
);
tournamentRouter.put(
  "/jogos/:matchId/agenda",
  requirePermission("bookings.manage"),
  asyncHandler(async (req, res) => {
    const data = z.object({ courtName: z.string().trim().max(60).nullable().optional(), scheduledAt: z.string().datetime({ offset: true }).nullable().optional() }).parse(req.body);
    res.json(await tournamentService.schedule(actorFrom(req), req.params.matchId, data));
  }),
);
