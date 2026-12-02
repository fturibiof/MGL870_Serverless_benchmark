import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Include test files from all packages
    include: ["packages/*/test/**/*.spec.ts"],
    // Use Node environment (no jsdom)
    environment: "node",
    // Reporter
    reporters: ["verbose"],
  },
});
