// The suite runs against a real PostgreSQL database, never the dev or
// production one: TEST_DATABASE_URL must point to a disposable database.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5433/arena_test?schema=public";

export function applyTestEnv() {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.JWT_SECRET = "test-secret";
  process.env.CORS_ORIGIN = "http://localhost:5173";
  process.env.LOG_LEVEL = "silent";
  process.env.PUBLIC_SIGNUP = "true";
  process.env.SAAS_MONTHLY_FEE = "149";
}
