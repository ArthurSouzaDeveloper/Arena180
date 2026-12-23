import { Prisma, StockMovementType } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, NotFoundError } from "../../domain/errors";
import { Actor, auditService } from "./auditService";

interface ProductFields {
  name?: string;
  price?: number;
  photoUrl?: string;
  category?: string | null;
  minStock?: number | null;
  cost?: number | null;
}

async function assertOwnership(id: string, quadraId: string) {
  const product = await prisma.product.findFirst({ where: { id, quadraId, active: true } });
  if (!product) {
    throw new NotFoundError("Produto não encontrado");
  }
  return product;
}

export const productService = {
  list(quadraId: string) {
    return prisma.product.findMany({
      where: { quadraId, active: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });
  },

  /**
   * `initialStock` turns on stock control for the product; leaving it out
   * keeps the product untracked (sold without counting units).
   */
  async create(actor: Actor, data: ProductFields & { name: string; price: number; initialStock?: number }) {
    const { initialStock, ...fields } = data;
    return prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: { ...fields, quadraId: actor.quadraId, stockQty: initialStock ?? null },
      });
      if (initialStock !== undefined && initialStock > 0) {
        await tx.stockMovement.create({
          data: { quadraId: actor.quadraId, productId: product.id, type: "AJUSTE", quantity: initialStock, reason: "Estoque inicial", userName: actor.userName },
        });
      }
      return product;
    });
  },

  async update(id: string, quadraId: string, data: ProductFields) {
    await assertOwnership(id, quadraId);
    return prisma.product.update({ where: { id }, data });
  },

  /** Products already sold are archived, so old tabs and rachas keep their names. */
  async remove(id: string, quadraId: string) {
    const product = await assertOwnership(id, quadraId);
    const [tabItems, rachaItems, movements] = await Promise.all([
      prisma.tabItem.count({ where: { productId: id } }),
      prisma.rachaItem.count({ where: { productId: id } }),
      prisma.stockMovement.count({ where: { productId: id } }),
    ]);
    if (tabItems + rachaItems + movements > 0) {
      await prisma.product.update({ where: { id }, data: { active: false } });
    } else {
      await prisma.product.delete({ where: { id } });
    }
    return product;
  },

  /**
   * Stock entry (purchase), loss, or a count correction. ENTRADA and PERDA take
   * a quantity; AJUSTE takes the real count and records the difference.
   */
  async moveStock(actor: Actor, id: string, input: { type: "ENTRADA" | "PERDA" | "AJUSTE"; quantity: number; unitCost?: number; reason?: string }) {
    return prisma.$transaction(
      async (tx) => {
        const product = await tx.product.findFirst({ where: { id, quadraId: actor.quadraId, active: true } });
        if (!product) throw new NotFoundError("Produto não encontrado");
        const current = product.stockQty ?? 0;
        let delta: number;
        if (input.type === "ENTRADA") delta = input.quantity;
        else if (input.type === "PERDA") {
          if (input.quantity > current) throw new AppError(`Só tem ${current} no estoque`);
          delta = -input.quantity;
        } else delta = input.quantity - current;
        if (input.type === "AJUSTE" && delta === 0 && product.stockQty !== null) throw new AppError("O estoque já está com essa quantidade");

        const updated = await tx.product.update({
          where: { id },
          data: { stockQty: current + delta, ...(input.type === "ENTRADA" && input.unitCost ? { cost: input.unitCost } : {}) },
        });
        await tx.stockMovement.create({
          data: {
            quadraId: actor.quadraId,
            productId: id,
            type: input.type as StockMovementType,
            quantity: delta,
            unitCost: input.unitCost,
            reason: input.reason || null,
            userName: actor.userName,
          },
        });
        const label = input.type === "ENTRADA" ? `Entrada de ${input.quantity}` : input.type === "PERDA" ? `Perda de ${input.quantity}` : `Ajuste para ${input.quantity}`;
        await auditService.record(actor, { action: "stock.move", entity: "product", entityId: id, summary: `${label} em ${product.name}${input.reason ? ` (${input.reason})` : ""}` }, tx);
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  async movements(quadraId: string, id: string) {
    await assertOwnership(id, quadraId);
    return prisma.stockMovement.findMany({ where: { productId: id }, orderBy: { createdAt: "desc" }, take: 100 });
  },
};
