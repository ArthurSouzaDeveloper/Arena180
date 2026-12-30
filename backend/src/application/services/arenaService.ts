import { prisma } from "../../config/database";
import { AppError } from "../../domain/errors";
import { normalizePhone, isValidPhone, PHONE_ERROR } from "../../domain/phone";
import { Actor, auditService } from "./auditService";

const SETTINGS_SELECT = {
  id: true,
  name: true,
  slug: true,
  contactPhone: true,
  noShowDepositAfter: true,
  noShowDepositPercent: true,
  logoUrl: true,
  coverUrl: true,
  brandColor: true,
  about: true,
  address: true,
  instagram: true,
  privacyEmail: true,
  amenities: true,
  showEventsPublicly: true,
} as const;

export type ArenaUpdate = {
  name?: string;
  contactPhone?: string | null;
  noShowDepositAfter?: number | null;
  noShowDepositPercent?: number;
  brandColor?: string | null;
  about?: string | null;
  address?: string | null;
  instagram?: string | null;
  privacyEmail?: string | null;
  amenities?: string[];
  showEventsPublicly?: boolean;
};

/** Keeps only the handle: "@arena", "arena" and instagram.com/arena all become "arena". */
function instagramHandle(raw: string) {
  const v = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
  if (!/^[A-Za-z0-9._]{1,30}$/.test(v)) throw new AppError("Instagram inválido. Use só o nome do perfil, como @suaarena.");
  return v;
}

const blankToNull = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() ? v.trim() : null);

export const arenaService = {
  get(quadraId: string) {
    return prisma.quadra.findUniqueOrThrow({ where: { id: quadraId }, select: SETTINGS_SELECT });
  },

  async update(actor: Actor, input: ArenaUpdate) {
    let contactPhone: string | null | undefined = undefined;
    if (input.contactPhone !== undefined) {
      contactPhone = input.contactPhone ? normalizePhone(input.contactPhone) : null;
      if (contactPhone && !isValidPhone(contactPhone)) throw new AppError(PHONE_ERROR);
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.quadra.update({
        where: { id: actor.quadraId },
        data: {
          name: input.name?.trim() || undefined,
          contactPhone,
          noShowDepositAfter: input.noShowDepositAfter,
          noShowDepositPercent: input.noShowDepositPercent,
          brandColor: input.brandColor === undefined ? undefined : input.brandColor ? input.brandColor.toUpperCase() : null,
          about: blankToNull(input.about),
          address: blankToNull(input.address),
          instagram: input.instagram === undefined ? undefined : input.instagram?.trim() ? instagramHandle(input.instagram) : null,
          privacyEmail: blankToNull(input.privacyEmail),
          amenities: input.amenities ? [...new Set(input.amenities)] : undefined,
          showEventsPublicly: input.showEventsPublicly,
        },
        select: SETTINGS_SELECT,
      });
      await auditService.record(actor, { action: "arena.update", entity: "arena", entityId: actor.quadraId, summary: "Alterou as configurações da arena" }, tx);
      return updated;
    });
  },

  /** Saves a new logo or cover photo; the old file stays on disk until a cleanup job exists. */
  async setImage(actor: Actor, kind: "logo" | "cover", url: string | null) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.quadra.update({
        where: { id: actor.quadraId },
        data: kind === "logo" ? { logoUrl: url } : { coverUrl: url },
        select: SETTINGS_SELECT,
      });
      const what = kind === "logo" ? "o logo" : "a foto de capa";
      await auditService.record(actor, { action: `arena.${kind}`, entity: "arena", entityId: actor.quadraId, summary: url ? `Trocou ${what} da página pública` : `Tirou ${what} da página pública` }, tx);
      return updated;
    });
  },
};
