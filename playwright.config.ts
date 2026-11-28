import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (existsSync(".env")) process.loadEnvFile(".env");
const testUrl = new URL(
  process.env.FINANCE_TEST_DATABASE_URL || process.env.DATABASE_URL!,
);
if (!process.env.FINANCE_TEST_DATABASE_URL) testUrl.pathname = "/household_e2e";
process.env.FINANCE_TEST_DATABASE_URL = testUrl.toString();
process.env.DATABASE_URL = testUrl.toString();
process.env.FINANCE_E2E_BOOTSTRAP_TOKEN ||= randomBytes(32).toString("hex");
process.env.BOOTSTRAP_TOKEN = process.env.FINANCE_E2E_BOOTSTRAP_TOKEN;
process.env.FINANCE_E2E_BANK_KEY ||= randomBytes(32).toString("hex");
process.env.BANK_DATA_ENCRYPTION_KEY = process.env.FINANCE_E2E_BANK_KEY;
process.env.BETTER_AUTH_URL = "http://localhost:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL: "http://localhost:3100",
    actionTimeout: 15000,
    viewport: { width: 1440, height: 1050 },
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
      args: ["--no-sandbox"],
    },
  },
  webServer: {
    command:
      "npm run db:test:prepare && npm run build && npm run start -- --port 3100",
    url: "http://localhost:3100/api/health",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
