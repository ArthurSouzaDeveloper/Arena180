import { Router } from "express";
import { z } from "zod";
import { customerService } from "../../application/services/customerService";
import { customerImportService, IMPORT_LIMIT } from "../../application/services/customerImportService";
import { actorFrom } from "../../application/services/auditService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, requirePermission, staffMiddleware } from "../middlewares/auth";

const router = Router();

router.use(authMiddleware);
router.use(staffMiddleware);
router.use(requirePermission("customers.manage"));

const listSchema = z.object({
  q: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

const customerSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome").max(120),
  phone: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email("E-mail inválido").max(160).nullable().optional().or(z.literal("")),
  notes: z.string().trim().max(1000).nullable().optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await customerService.list(req.auth!.quadraId!, listSchema.parse(req.query)));
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    res.status(201).json(await customerService.create(actorFrom(req), customerSchema.parse(req.body)));
  }),
);

router.post(
  "/importar",
  asyncHandler(async (req, res) => {
    const cell = z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v === null || v === undefined ? null : String(v).slice(0, 200)));
    const { rows, dryRun } = z
      .object({
        rows: z.array(z.object({ name: cell, phone: cell, email: cell })).max(IMPORT_LIMIT, `Importe até ${IMPORT_LIMIT} clientes por vez`),
        dryRun: z.boolean().default(true),
      })
      .parse(req.body);
    res.json(await customerImportService.run(actorFrom(req), rows, dryRun));
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await customerService.get(req.auth!.quadraId!, req.params.id));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await customerService.update(actorFrom(req), req.params.id, customerSchema.parse(req.body)));
  }),
);

router.get(
  "/:id/exportar",
  requirePermission("customers.privacy"),
  asyncHandler(async (req, res) => {
    const data = await customerService.exportData(actorFrom(req), req.params.id);
    res.setHeader("Content-Disposition", `attachment; filename="dados-cliente-${req.params.id.slice(0, 8)}.json"`);
    res.json(data);
  }),
);

router.post(
  "/:id/anonimizar",
  requirePermission("customers.privacy"),
  asyncHandler(async (req, res) => {
    await customerService.anonymize(actorFrom(req), req.params.id);
    res.status(204).send();
  }),
);

export default router;
