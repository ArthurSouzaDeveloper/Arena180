import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";

export interface Actor {
  quadraId: string;
  userId?: string;
  userName?: string;
}

type Client = Prisma.TransactionClient | typeof prisma;

export const auditService = {
  /** Records who did what. Pass the transaction client to keep it atomic with the change. */
  async record(
    actor: Actor,
    event: { action: string; entity: string; entityId?: string; summary: string },
    client: Client = prisma,
  ) {
    await client.auditEvent.create({
      data: {
        quadraId: actor.quadraId,
        userId: actor.userId,
        userName: actor.userName,
        action: event.action,
        entity: event.entity,
        entityId: event.entityId,
        summary: event.summary.slice(0, 500),
      },
    });
  },

  list(quadraId: string, limit = 50) {
    return prisma.auditEvent.findMany({
      where: { quadraId },
      orderBy: { createdAt: "desc" },
      take: Math.min(limit, 200),
    });
  },
};

export function actorFrom(req: { auth?: { quadraId: string | null; userId: string; userName?: string } }): Actor {
  return { quadraId: req.auth!.quadraId!, userId: req.auth!.userId, userName: req.auth!.userName };
}
