import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setupEnv.ts"],
    // Every test file shares one real PostgreSQL database and truncates it,
    // so files must not run at the same time.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
