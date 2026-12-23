import { prisma } from "../../config/database";
import { Prisma } from "@prisma/client";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { Actor, auditService } from "./auditService";

interface RachaItemInput {
  productId?: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

interface CreateRachaInput {
  courtValue: number;
  playersCount: number;
  playedAt?: string;
  items: RachaItemInput[];
}

function calculateTotals(courtValue: number, items: RachaItemInput[], playersCount: number) {
  const itemsTotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const totalValue = courtValue + itemsTotal;
  const valuePerHead = playersCount > 0 ? totalValue / playersCount : 0;
  return { totalValue, valuePerHead };
}

export const rachaService = {
  list(quadraId: string) {
    return prisma.racha.findMany({
      where: { quadraId },
      include: { items: true },
      orderBy: { playedAt: "desc" },
    });
  },

  async getById(id: string, quadraId: string) {
    const racha = await prisma.racha.findFirst({
      where: { id, quadraId },
      include: { items: true },
    });
    if (!racha) {
      throw new NotFoundError("Racha não encontrada");
    }
    return racha;
  },

  calculate(courtValue: number, playersCount: number, items: RachaItemInput[]) {
    return calculateTotals(courtValue, items, playersCount);
  },

  async create(actor: Actor, { courtValue, playersCount, playedAt, items }: CreateRachaInput) {
    const quadraId = actor.quadraId;
    const productIds = items.map((item) => item.productId).filter((id): id is string => Boolean(id));
    if (productIds.length > 0) {
      const owned = await prisma.product.count({
        where: { id: { in: productIds }, quadraId },
      });
      if (owned !== new Set(productIds).size) {
        throw new AppError("Um ou mais produtos informados não pertencem a esta arena");
      }
    }

    const { totalValue, valuePerHead } = calculateTotals(courtValue, items, playersCount);

    // Products sold in the racha leave the stock, like a tab sale.
    return prisma.$transaction(
      async (tx) => {
        const racha = await tx.racha.create({
          data: {
            quadraId,
            courtValue,
            playersCount,
            totalValue,
            valuePerHead,
            playedAt: playedAt ? new Date(playedAt) : new Date(),
            status: "FECHADA",
            items: {
              create: items.map((item) => ({
                productId: item.productId,
                name: item.name,
                unitPrice: item.unitPrice,
                quantity: item.quantity,
              })),
            },
          },
          include: { items: true },
        });
        for (const item of racha.items) {
          if (!item.productId) continue;
          const product = await tx.product.findUniqueOrThrow({
            where: { id: item.productId },
          });
          if (product.stockQty === null) continue;
          const updated = await tx.product.updateMany({
            where: { id: product.id, stockQty: { gte: item.quantity } },
            data: { stockQty: { decrement: item.quantity } },
          });
          if (updated.count === 0) throw new ConflictError(`Só tem ${product.stockQty} de ${product.name} no estoque`);
          await tx.stockMovement.create({
            data: {
              quadraId,
              productId: product.id,
              type: "VENDA",
              quantity: -item.quantity,
              reason: "Racha",
              userName: actor.userName,
            },
          });
        }
        return racha;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  async remove(actor: Actor, id: string) {
    const racha = await prisma.racha.findFirst({
      where: { id, quadraId: actor.quadraId },
      include: { items: true },
    });
    if (!racha) {
      throw new NotFoundError("Racha não encontrada");
    }
    await prisma.$transaction(async (tx) => {
      for (const item of racha.items) {
        if (!item.productId) continue;
        const product = await tx.product.findUnique({
          where: { id: item.productId },
        });
        if (!product || product.stockQty === null) continue;
        await tx.product.update({
          where: { id: product.id },
          data: { stockQty: { increment: item.quantity } },
        });
        await tx.stockMovement.create({
          data: {
            quadraId: actor.quadraId,
            productId: product.id,
            type: "ESTORNO_VENDA",
            quantity: item.quantity,
            reason: "Racha excluída",
            userName: actor.userName,
          },
        });
      }
      await tx.racha.delete({ where: { id } });
      await auditService.record(
        actor,
        {
          action: "racha.delete",
          entity: "racha",
          entityId: id,
          summary: `Excluiu uma racha de ${Number(racha.totalValue).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
        },
        tx,
      );
    });
  },
};

export type { RachaItemInput };
