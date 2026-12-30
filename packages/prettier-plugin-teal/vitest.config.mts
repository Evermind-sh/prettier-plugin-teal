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
    // Allow for cold Lua startup and the large-file cases on slower machines.
    testTimeout: 30_000,
    reporters: ["default"],
  },
}));
