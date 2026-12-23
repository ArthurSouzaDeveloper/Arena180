import { classService } from "../../application/services/classService";
import { prisma } from "../../config/database";
import { subscriptionService } from "../../application/services/subscriptionService";
import { logger } from "../logging/logger";

const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const log = logger.child({ component: "subscriptionScheduler" });

export async function runSubscriptionSweep() {
  await subscriptionService.expireStaleHolds();
  // Online bookings waiting for a deposit that wasn't paid in time free their slot.
  await prisma.booking.updateMany({
    where: { status: "PENDENTE_PAGAMENTO", holdExpiresAt: { lt: new Date() } },
    data: { status: "CANCELADA" },
  });
  await subscriptionService.extendOccurrences();
  await classService.extendOccurrences();
}

export function startSubscriptionScheduler() {
  setInterval(() => {
    runSubscriptionSweep().catch((err) => log.error({ err }, "Falha na rotina de mensalista"));
  }, SWEEP_INTERVAL_MS);
}
