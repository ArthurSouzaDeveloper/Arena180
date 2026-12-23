import { PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { Actor, auditService } from "./auditService";
import { openSessionId } from "./cashService";

type Tx = Prisma.TransactionClient;

const money = (v: Prisma.Decimal | number | null | undefined) => Math.round(Number(v ?? 0) * 100) / 100;
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const TAB_INCLUDE = {
  items: { orderBy: { createdAt: "asc" } },
  payments: { orderBy: { paidAt: "asc" } },
} satisfies Prisma.TabInclude;

type TabWithRelations = Prisma.TabGetPayload<{ include: typeof TAB_INCLUDE }>;

function withTotals(tab: TabWithRelations) {
  const total = money(tab.items.filter((i) => !i.canceledAt).reduce((s, i) => s + Number(i.unitPrice) * i.quantity, 0));
  const paid = money(tab.payments.filter((p) => !p.voidedAt).reduce((s, p) => s + Number(p.amount), 0));
  return { ...tab, total, paid, remaining: money(total - paid) };
}

async function findOpen(tx: Tx | typeof prisma, quadraId: string, id: string) {
  const tab = await tx.tab.findFirst({ where: { id, quadraId } });
  if (!tab) throw new NotFoundError("Comanda não encontrada");
  if (tab.status !== "ABERTA") throw new AppError("Essa comanda já foi fechada");
  return tab;
}

/** Takes units out of stock, refusing to go below zero when stock is tracked. */
async function takeFromStock(tx: Tx, productId: string, quantity: number, actor: Actor, tabItemId: string) {
  const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
  if (product.stockQty === null) return;
  const updated = await tx.product.updateMany({ where: { id: productId, stockQty: { gte: quantity } }, data: { stockQty: { decrement: quantity } } });
  if (updated.count === 0) {
    throw new ConflictError(`Só tem ${product.stockQty} de ${product.name} no estoque`);
  }
  await tx.stockMovement.create({
    data: { quadraId: actor.quadraId, productId, type: "VENDA", quantity: -quantity, tabItemId, userName: actor.userName },
  });
}

async function returnToStock(tx: Tx, item: { id: string; productId: string | null; quantity: number }, actor: Actor) {
  if (!item.productId) return;
  const product = await tx.product.findUnique({ where: { id: item.productId } });
  if (!product || product.stockQty === null) return;
  await tx.product.update({ where: { id: item.productId }, data: { stockQty: { increment: item.quantity } } });
  await tx.stockMovement.create({
    data: { quadraId: actor.quadraId, productId: item.productId, type: "ESTORNO_VENDA", quantity: item.quantity, tabItemId: item.id, userName: actor.userName },
  });
}

export const tabService = {
  async list(quadraId: string, status: "ABERTA" | "FECHADA" = "ABERTA") {
    const tabs = await prisma.tab.findMany({
      where: { quadraId, status },
      include: TAB_INCLUDE,
      orderBy: status === "ABERTA" ? { createdAt: "asc" } : { closedAt: "desc" },
      take: status === "ABERTA" ? 200 : 50,
    });
    return tabs.map(withTotals);
  },

  async get(quadraId: string, id: string) {
    const tab = await prisma.tab.findFirst({ where: { id, quadraId }, include: TAB_INCLUDE });
    if (!tab) throw new NotFoundError("Comanda não encontrada");
    return withTotals(tab);
  },

  async open(actor: Actor, input: { label: string; customerId?: string; bookingId?: string }) {
    if (input.customerId) {
      const c = await prisma.customer.findFirst({ where: { id: input.customerId, quadraId: actor.quadraId } });
      if (!c) throw new NotFoundError("Cliente não encontrado");
    }
    if (input.bookingId) {
      const b = await prisma.booking.findFirst({ where: { id: input.bookingId, court: { quadraId: actor.quadraId } } });
      if (!b) throw new NotFoundError("Reserva não encontrada");
    }
    const tab = await prisma.tab.create({
      data: { quadraId: actor.quadraId, label: input.label.trim(), customerId: input.customerId, bookingId: input.bookingId, openedBy: actor.userName },
      include: TAB_INCLUDE,
    });
    return withTotals(tab);
  },

  async addItem(actor: Actor, tabId: string, input: { productId?: string; name?: string; unitPrice?: number; quantity: number }) {
    await prisma.$transaction(
      async (tx) => {
        await findOpen(tx, actor.quadraId, tabId);
        let name = input.name?.trim() ?? "";
        let unitPrice = input.unitPrice ?? 0;
        if (input.productId) {
          const product = await tx.product.findFirst({ where: { id: input.productId, quadraId: actor.quadraId, active: true } });
          if (!product) throw new NotFoundError("Produto não encontrado");
          name = product.name;
          unitPrice = Number(product.price);
        } else if (!name || unitPrice <= 0) {
          throw new AppError("Informe o produto, ou o nome e o preço do item avulso");
        }
        const item = await tx.tabItem.create({
          data: { tabId, productId: input.productId, name, unitPrice, quantity: input.quantity, addedBy: actor.userName },
        });
        if (input.productId) await takeFromStock(tx, input.productId, input.quantity, actor, item.id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return this.get(actor.quadraId, tabId);
  },

  async cancelItem(actor: Actor, tabId: string, itemId: string) {
    await prisma.$transaction(async (tx) => {
      const tab = await findOpen(tx, actor.quadraId, tabId);
      const item = await tx.tabItem.findFirst({ where: { id: itemId, tabId } });
      if (!item || item.canceledAt) throw new NotFoundError("Item não encontrado");
      await tx.tabItem.update({ where: { id: itemId }, data: { canceledAt: new Date(), canceledBy: actor.userName } });
      await returnToStock(tx, item, actor);
      await auditService.record(
        actor,
        { action: "tab.item_cancel", entity: "tab", entityId: tabId, summary: `Tirou ${item.quantity}x ${item.name} da comanda ${tab.number} (${tab.label})` },
        tx,
      );
    });
    return this.get(actor.quadraId, tabId);
  },

  async pay(actor: Actor, tabId: string, input: { amount: number; method: PaymentMethod }) {
    await prisma.$transaction(
      async (tx) => {
        await findOpen(tx, actor.quadraId, tabId);
        const tab = withTotals(await tx.tab.findUniqueOrThrow({ where: { id: tabId }, include: TAB_INCLUDE }));
        if (tab.remaining <= 0) throw new ConflictError("Essa comanda já está paga");
        if (input.amount > tab.remaining + 0.001) throw new ConflictError(`O valor é maior do que falta pagar (${fmtMoney(tab.remaining)})`);
        await tx.payment.create({
          data: {
            quadraId: actor.quadraId,
            tabId,
            amount: input.amount,
            method: input.method,
            cashSessionId: await openSessionId(tx, actor.quadraId),
            receivedById: actor.userId,
            receivedBy: actor.userName,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return this.get(actor.quadraId, tabId);
  },

  async close(actor: Actor, tabId: string) {
    const tab = await this.get(actor.quadraId, tabId);
    if (tab.status !== "ABERTA") throw new AppError("Essa comanda já foi fechada");
    if (tab.total <= 0) throw new AppError("A comanda está vazia. Cancele em vez de fechar.");
    if (tab.remaining > 0) throw new ConflictError(`Ainda falta receber ${fmtMoney(tab.remaining)}`);
    await prisma.tab.update({ where: { id: tabId }, data: { status: "FECHADA", closedAt: new Date(), closedBy: actor.userName } });
    await auditService.record(actor, { action: "tab.close", entity: "tab", entityId: tabId, summary: `Fechou a comanda ${tab.number} (${tab.label}) de ${fmtMoney(tab.total)}` });
    return this.get(actor.quadraId, tabId);
  },

  async cancel(actor: Actor, tabId: string) {
    await prisma.$transaction(async (tx) => {
      const tab = await findOpen(tx, actor.quadraId, tabId);
      const paid = await tx.payment.count({ where: { tabId, voidedAt: null } });
      if (paid > 0) throw new ConflictError("Essa comanda tem pagamento. Estorne o pagamento antes de cancelar.");
      const items = await tx.tabItem.findMany({ where: { tabId, canceledAt: null } });
      for (const item of items) {
        await tx.tabItem.update({ where: { id: item.id }, data: { canceledAt: new Date(), canceledBy: actor.userName } });
        await returnToStock(tx, item, actor);
      }
      await tx.tab.update({ where: { id: tabId }, data: { status: "CANCELADA", closedAt: new Date(), closedBy: actor.userName } });
      await auditService.record(actor, { action: "tab.cancel", entity: "tab", entityId: tabId, summary: `Cancelou a comanda ${tab.number} (${tab.label})` }, tx);
    });
  },
};
