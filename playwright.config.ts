import { defineConfig } from "@playwright/test";

const port = 3100;
const url = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  globalSetup: "./tests/e2e/reset.ts",
  use: { baseURL: url, trace: "retain-on-failure", contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "laptop", use: { viewport: { width: 1366, height: 768 } } },
    { name: "phone", use: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "node scripts/start.mjs",
    url: `${url}/login`,
    // The test copy of the database, never the one used for local work.
    env: { UPLOADS_DIR: ".data/test-uploads", PORT: String(port), APP_URL: url, DATABASE_URL: "postgres://brandsway_app:local-only@127.0.0.1:54329/brandsway_test" },
  },
});
