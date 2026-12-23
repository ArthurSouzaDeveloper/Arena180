import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../domain/errors";
import { StaffRole } from "../../domain/permissions";
import { Actor, auditService } from "./auditService";

export const ROLE_LABELS: Record<StaffRole, string> = {
  OWNER: "Dono",
  MANAGER: "Gerente",
  RECEPTION: "Recepção",
};

const USER_SELECT = { id: true, name: true, email: true, role: true, active: true, createdAt: true } as const;

async function findOwned(quadraId: string, id: string) {
  const user = await prisma.user.findFirst({ where: { id, quadraId }, select: USER_SELECT });
  if (!user) throw new NotFoundError("Usuário não encontrado");
  return user;
}

/** An arena must always keep one active owner, or nobody could manage its team. */
async function assertKeepsAnOwner(quadraId: string, userId: string) {
  const otherOwners = await prisma.user.count({
    where: { quadraId, role: "OWNER", active: true, id: { not: userId } },
  });
  if (otherOwners === 0) {
    throw new AppError("A arena precisa ter pelo menos um dono ativo.");
  }
}

export const userService = {
  list(quadraId: string) {
    return prisma.user.findMany({ where: { quadraId }, select: USER_SELECT, orderBy: [{ active: "desc" }, { name: "asc" }] });
  },

  async create(actor: Actor, input: { name: string; email: string; role: StaffRole; password: string }) {
    const email = input.email.trim().toLowerCase();
    try {
      const user = await prisma.user.create({
        data: {
          quadraId: actor.quadraId,
          name: input.name.trim(),
          email,
          role: input.role,
          password: await bcrypt.hash(input.password, 10),
        },
        select: USER_SELECT,
      });
      await auditService.record(actor, {
        action: "user.create",
        entity: "user",
        entityId: user.id,
        summary: `Deu acesso a ${user.name} como ${ROLE_LABELS[input.role]}`,
      });
      return user;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new ConflictError("Já existe um usuário com esse e-mail");
      }
      throw err;
    }
  },

  async update(actor: Actor, id: string, input: { name?: string; role?: StaffRole; active?: boolean }) {
    const current = await findOwned(actor.quadraId, id);
    if (current.role === "SUPERADMIN") throw new NotFoundError("Usuário não encontrado");

    const demotesOwner = current.role === "OWNER" && input.role !== undefined && input.role !== "OWNER";
    const deactivates = current.active && input.active === false;
    if (id === actor.userId && (demotesOwner || deactivates)) {
      throw new AppError("Você não pode remover o seu próprio acesso de dono.");
    }
    if (current.role === "OWNER" && (demotesOwner || deactivates)) {
      await assertKeepsAnOwner(actor.quadraId, id);
    }

    const user = await prisma.user.update({
      where: { id },
      data: { name: input.name?.trim(), role: input.role, active: input.active },
      select: USER_SELECT,
    });

    const changes: string[] = [];
    if (input.role && input.role !== current.role) changes.push(`perfil para ${ROLE_LABELS[input.role]}`);
    if (input.active !== undefined && input.active !== current.active) changes.push(input.active ? "reativou o acesso" : "desativou o acesso");
    if (input.name && input.name.trim() !== current.name) changes.push("nome");
    if (changes.length) {
      await auditService.record(actor, {
        action: "user.update",
        entity: "user",
        entityId: id,
        summary: `Alterou ${user.name}: ${changes.join(", ")}`,
      });
    }
    return user;
  },

  async resetPassword(actor: Actor, id: string, password: string) {
    const user = await findOwned(actor.quadraId, id);
    await prisma.user.update({ where: { id }, data: { password: await bcrypt.hash(password, 10) } });
    await auditService.record(actor, { action: "user.password", entity: "user", entityId: id, summary: `Definiu uma nova senha para ${user.name}` });
  },
};
