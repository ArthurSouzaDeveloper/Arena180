import { Router } from "express";
import { z } from "zod";
import { productService } from "../../application/services/productService";
import { asyncHandler } from "../middlewares/errorHandler";
import { authMiddleware, ownerMiddleware, requirePermissionForWrites } from "../middlewares/auth";
import { actorFrom, auditService } from "../../application/services/auditService";
import { upload, saveValidatedImage } from "../../config/upload";

const router = Router();

router.use(authMiddleware);
router.use(ownerMiddleware);
router.use(requirePermissionForWrites("products.manage"));

// Multipart forms send everything as text: "" means "not informed".
const optionalNumber = z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : v), z.coerce.number().min(0).max(100000).optional());
const nullableNumber = z.preprocess((v) => (v === "" || v === "null" ? null : v), z.coerce.number().min(0).max(100000).nullable().optional());

const createSchema = z.object({
  name: z.string().trim().min(1),
  price: z.coerce.number().positive().max(100000),
  category: z.string().trim().max(40).optional(),
  minStock: optionalNumber,
  cost: optionalNumber,
  initialStock: optionalNumber,
});

const updateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  price: z.coerce.number().positive().max(100000).optional(),
  category: z.string().trim().max(40).nullable().optional(),
  minStock: nullableNumber,
  cost: nullableNumber,
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const products = await productService.list(req.auth!.quadraId!);
    res.json(products);
  }),
);

router.post(
  "/",
  upload.single("photo"),
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    const photoUrl = req.file ? saveValidatedImage(req.file) : undefined;
    const product = await productService.create(actorFrom(req), {
      ...data,
      photoUrl,
      minStock: data.minStock !== undefined ? Math.round(data.minStock) : undefined,
      initialStock: data.initialStock !== undefined ? Math.round(data.initialStock) : undefined,
    });
    res.status(201).json(product);
  }),
);

router.put(
  "/:id",
  upload.single("photo"),
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const photoUrl = req.file ? saveValidatedImage(req.file) : undefined;
    const product = await productService.update(req.params.id, req.auth!.quadraId!, {
      ...data,
      ...(photoUrl ? { photoUrl } : {}),
    });
    res.json(product);
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const product = await productService.remove(req.params.id, req.auth!.quadraId!);
    await auditService.record(actorFrom(req), { action: "product.delete", entity: "product", entityId: req.params.id, summary: `Excluiu o produto ${product.name}` });
    res.status(204).send();
  }),
);

router.post(
  "/:id/estoque",
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        type: z.enum(["ENTRADA", "PERDA", "AJUSTE"]),
        quantity: z.coerce.number().int().min(0).max(100000),
        unitCost: z.coerce.number().min(0).max(100000).optional(),
        reason: z.string().trim().max(200).optional(),
      })
      .parse(req.body);
    if (data.type !== "AJUSTE" && data.quantity === 0) {
      res.status(400).json({ message: "Informe a quantidade" });
      return;
    }
    res.json(await productService.moveStock(actorFrom(req), req.params.id, data));
  }),
);

router.get(
  "/:id/movimentos",
  asyncHandler(async (req, res) => {
    res.json(await productService.movements(req.auth!.quadraId!, req.params.id));
  }),
);

export default router;
