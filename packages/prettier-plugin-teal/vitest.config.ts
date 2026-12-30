import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["spec/**/*.test.ts"],
    // Every case spawns a Lua process; a cold machine can take a few seconds for the first.
    testTimeout: 30_000,
  },
});
