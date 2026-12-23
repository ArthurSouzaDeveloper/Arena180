import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { UnauthorizedError } from "../../domain/errors";
import { permissionsFor } from "../../domain/permissions";

interface LoginInput {
  email: string;
  password: string;
}

export const authService = {
  async login({ email, password }: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { email },
      include: { quadra: true },
    });

    if (!user) {
      throw new UnauthorizedError("E-mail ou senha inválidos");
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedError("E-mail ou senha inválidos");
    }

    if (!user.active) {
      throw new UnauthorizedError("Seu acesso foi desativado. Fale com o responsável pela arena.");
    }

    if (user.role !== "SUPERADMIN" && (!user.quadra || !user.quadra.active)) {
      throw new UnauthorizedError("Esta arena está desativada. Fale com o suporte.");
    }

    const token = jwt.sign(
      { userId: user.id, quadraId: user.quadraId, role: user.role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn } as jwt.SignOptions,
    );

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: permissionsFor(user.role),
      },
      quadra: user.quadra
        ? {
            id: user.quadra.id,
            name: user.quadra.name,
            slug: user.quadra.slug,
          }
        : null,
    };
  },

  async me(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { quadra: true },
    });
    if (!user || !user.active) {
      throw new UnauthorizedError("Sessão encerrada");
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: permissionsFor(user.role),
      quadra: user.quadra
        ? {
            id: user.quadra.id,
            name: user.quadra.name,
            slug: user.quadra.slug,
          }
        : null,
    };
  },
};
