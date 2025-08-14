import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  test: {
    setupFiles: ["dotenv/config", "./test/setup.ts"],
    testTimeout: 60_000 * 2,
    fileParallelism: false,
  },
  plugins: [tsconfigPaths()],
});
