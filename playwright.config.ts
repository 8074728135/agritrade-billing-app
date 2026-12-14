import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:3000",
    channel: "chrome",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run start -- -p 3000",
    url: "http://127.0.0.1:3000/api/health",
    reuseExistingServer: true,
    timeout: 60000,
  },
  projects: [
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
    {
      name: "mobile-360",
      use: {
        ...devices["Pixel 5"],
        channel: "chrome",
        viewport: { width: 360, height: 800 },
      },
    },
  ],
});
