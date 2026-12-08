import { defineConfig, devices } from "@playwright/test";

/**
 * Testes ponta a ponta contra o BUILD DE PRODUÇÃO (next build + next start),
 * usando o Supabase local. Um teste por vez: eles mexem em configuração global.
 */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", ...devices["Pixel 7"], trace: "off" },
  webServer: {
    command: "npx next build && npx next start -p 3100",
    url: "http://localhost:3100/api/saude",
    timeout: 300_000,
    reuseExistingServer: true,
    env: { SITE_URL: "http://localhost:3100" },
  },
});
