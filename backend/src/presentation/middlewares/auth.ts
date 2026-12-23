import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { ForbiddenError, UnauthorizedError } from "../../domain/errors";
import { can, Permission, STAFF_ROLES } from "../../domain/permissions";
import { prisma } from "../../config/database";
import { AppError } from "../../domain/errors";
import { billingState } from "../../domain/billing";
import { brazilTodayIso } from "../../domain/time";

export interface AuthPayload {
  userId: string;
  quadraId: string | null;
  role: "OWNER" | "MANAGER" | "RECEPTION" | "SUPERADMIN";
  /** Filled by staffMiddleware from the database, never trusted from the token. */
  userName?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

export function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    throw new UnauthorizedError("Token não informado");
  }

  const token = header.replace("Bearer ", "");

  try {
    const payload = jwt.verify(token, env.jwtSecret) as AuthPayload;
    req.auth = payload;
    next();
  } catch {
    throw new UnauthorizedError("Token inválido ou expirado");
  }
}

/**
 * Any member of an arena's staff. Role, account status and arena status are
 * re-read from the database on every request, so deactivating a user, changing
 * their profile or deactivating the arena takes effect immediately instead of
 * when the 7-day token expires. Express 4 doesn't await middleware, so
 * rejections are forwarded to next() explicitly.
 */
export function staffMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth?.userId) {
    next(new UnauthorizedError());
    return;
  }
  prisma.user
    .findUnique({
      where: { id: req.auth.userId },
      select: { name: true, role: true, active: true, quadraId: true, quadra: { select: { active: true, monthlyFee: true, trialEndsAt: true, paidUntil: true } } },
    })
    .then((user) => {
      if (!user || !user.active || !user.quadraId || !STAFF_ROLES.includes(user.role as never)) {
        next(new UnauthorizedError("Acesso não autorizado"));
        return;
      }
      if (!user.quadra?.active) {
        next(new UnauthorizedError("Esta arena está desativada. Fale com o suporte."));
        return;
      }
      // Blocked for non-payment: reading and exporting still work, changes don't.
      if (req.method !== "GET" && billingState(user.quadra, brazilTodayIso()).status === "BLOQUEADA") {
        next(new AppError("A mensalidade do Arena180 está vencida. Regularize em Configurações > Assinatura para voltar a fazer alterações.", 402));
        return;
      }
      req.auth = { userId: req.auth!.userId, quadraId: user.quadraId, role: user.role as AuthPayload["role"], userName: user.name };
      next();
    })
    .catch(next);
}

/** Kept for existing routes: every staff profile passes, permissions are checked per route. */
export const ownerMiddleware = staffMiddleware;

/** Route guard for one permission of the arena profile matrix (domain/permissions.ts). */
export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!can(req.auth?.role, permission)) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}

/** Permission required only for writes; any staff member may read. */
export function requirePermissionForWrites(permission: Permission) {
  const guard = requirePermission(permission);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "GET" || req.method === "HEAD") {
      next();
      return;
    }
    guard(req, res, next);
  };
}

export function superadminMiddleware(req: Request, _res: Response, next: NextFunction) {
  if (req.auth?.role !== "SUPERADMIN") {
    throw new UnauthorizedError("Acesso restrito ao superadmin");
  }
  next();
}
