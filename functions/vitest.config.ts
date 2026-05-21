import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@narrio/shared": fileURLToPath(new URL("../packages/shared/src/index.ts", import.meta.url)),
      "@narrio/relay/pipeline": fileURLToPath(new URL("../services/relay/src/pipeline/index.ts", import.meta.url))
    }
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    passWithNoTests: true
  }
});
