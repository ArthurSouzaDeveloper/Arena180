import cors from "cors";
import express from "express";
import helmet from "helmet";
import path from "path";
import { env } from "./config/env";
import { prisma } from "./config/database";
import { errorHandler } from "./presentation/middlewares/errorHandler";
import { apiRateLimit, loginRateLimit } from "./presentation/middlewares/rateLimit";
import { requestLogger } from "./presentation/middlewares/requestLogger";
import authRoutes from "./presentation/routes/authRoutes";
import productRoutes from "./presentation/routes/productRoutes";
import rachaRoutes from "./presentation/routes/rachaRoutes";
import dashboardRoutes from "./presentation/routes/dashboardRoutes";
import courtRoutes from "./presentation/routes/courtRoutes";
import bookingRoutes from "./presentation/routes/bookingRoutes";
import superadminRoutes from "./presentation/routes/superadminRoutes";
import bookingsAdminRoutes from "./presentation/routes/bookingsAdminRoutes";
import customerRoutes from "./presentation/routes/customerRoutes";
import financeRoutes from "./presentation/routes/financeRoutes";
import { cashRouter, tabRouter } from "./presentation/routes/barRoutes";
import { auditRouter, userRouter } from "./presentation/routes/userRoutes";
import mensalistaRoutes from "./presentation/routes/mensalistaRoutes";
import arenaRoutes from "./presentation/routes/arenaRoutes";
import signupRoutes from "./presentation/routes/signupRoutes";
import { communicationRouter, reportRouter } from "./presentation/routes/reportRoutes";
import { classRouter, tournamentRouter } from "./presentation/routes/eventRoutes";

export function createApp() {
  const app = express();

  // Required so express-rate-limit and audit logs see the real client IP
  // (X-Forwarded-For) instead of the nginx reverse-proxy's own address.
  app.set("trust proxy", 1);

  app.use(requestLogger);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: env.corsOrigin }));
  app.use(express.json({ limit: "1mb" }));
  app.use("/uploads", express.static(path.resolve(process.cwd(), env.uploadsDir)));

  // Used by the container healthcheck and the external uptime monitor: it
  // also checks the database, so "ok" means the API can really serve requests.
  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.use(apiRateLimit);
  app.use("/api/auth/login", loginRateLimit);

  app.use("/api/auth", authRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/rachas", rachaRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/courts", courtRoutes);
  app.use("/api/booking", bookingRoutes);
  app.use("/api/superadmin", superadminRoutes);
  app.use("/api/cadastro", signupRoutes);
  app.use("/api/reservas", bookingsAdminRoutes);
  app.use("/api/clientes", customerRoutes);
  app.use("/api/financeiro", financeRoutes);
  app.use("/api/comandas", tabRouter);
  app.use("/api/caixa", cashRouter);
  app.use("/api/usuarios", userRouter);
  app.use("/api/mensalistas", mensalistaRoutes);
  app.use("/api/arena", arenaRoutes);
  app.use("/api/relatorios", reportRouter);
  app.use("/api/comunicacao", communicationRouter);
  app.use("/api/turmas", classRouter);
  app.use("/api/torneios", tournamentRouter);
  app.use("/api/auditoria", auditRouter);

  app.use(errorHandler);

  return app;
}
