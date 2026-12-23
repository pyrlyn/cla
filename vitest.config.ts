import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { VITEST: "true" },
    coverage: { provider: "v8", include: ["src/**/*.ts"], reporter: ["text", "lcov"] },
  },
});
