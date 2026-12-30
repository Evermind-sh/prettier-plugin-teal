import { defineConfig } from "vitest/config";

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: "../../node_modules/.vite/packages/prettier-plugin-teal",
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    name: "prettier-plugin-teal",
    watch: false,
    environment: "node",
    include: ["spec/**/*.test.ts"],
    // Every case spawns a Lua process; a cold machine can take a few seconds for the first.
    testTimeout: 30_000,
    reporters: ["default"],
  },
}));
