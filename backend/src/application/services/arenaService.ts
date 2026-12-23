import { prisma } from "../../config/database";
import { AppError } from "../../domain/errors";
import { normalizePhone } from "../../domain/phone";
import { Actor, auditService } from "./auditService";

const SETTINGS_SELECT = {
  id: true,
  name: true,
  slug: true,
  contactPhone: true,
  noShowDepositAfter: true,
  noShowDepositPercent: true,
} as const;

export const arenaService = {
  get(quadraId: string) {
    return prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: SETTINGS_SELECT });
  },

  async update(
    actor: Actor,
    input: { name?: string; contactPhone?: string | null; noShowDepositAfter?: number | null; noShowDepositPercent?: number },
  ) {
    let contactPhone: string | null | undefined = undefined;
    if (input.contactPhone !== undefined) {
      contactPhone = input.contactPhone ? normalizePhone(input.contactPhone) : null;
      if (contactPhone && contactPhone.length < 10) throw new AppError("Telefone inválido. Use DDD + número.");
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.quadra.update({
        where: { id: actor.quadraId },
        data: {
          name: input.name?.trim() || undefined,
          contactPhone,
          noShowDepositAfter: input.noShowDepositAfter,
          noShowDepositPercent: input.noShowDepositPercent,
        },
        select: SETTINGS_SELECT,
      });
      await auditService.record(actor, { action: "arena.update", entity: "arena", entityId: actor.quadraId, summary: "Alterou as configurações da arena" }, tx);
      return updated;
    });
  },
};
