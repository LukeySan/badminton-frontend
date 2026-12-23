import { defineConfig, devices, type Project } from '@playwright/test';
import 'dotenv/config'

// End-to-end tests run against their own API and app, so your dev servers (API on
// 8000, app on 5173) aren't touched and can't be mistaken for them:
// - the API on 8001: the backend in production mode with several uvicorn workers
//   (scripts/e2e-api.sh), so a request that renders an MP4 or streams a video
//   doesn't hold up the others;
// - the app on 5175, talking to that API (its CORS origin).
// CI and the WebKit Docker run start both themselves (PLAYWRIGHT_BASE_URL set).
const apiURL = process.env.E2E_API_URL ?? 'http://localhost:8001'
// The tests' helpers read VITE_API_URL (the .env one is the dev API's)
process.env.VITE_API_URL = apiURL
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5175'

// Tests that render MP4s (the export fixtures run ffmpeg inside the request) are
// tagged @render and run in their own projects, one at a time, after the rest: the
// package scripts and CI run the two groups one after the other.
const RENDER = /@render/
/** WebKit: twice the default waits (10 s for an expect, 60 s for a test). */
const SLOW_BROWSER: Pick<Project, 'timeout' | 'expect'> = {
  timeout: 60_000,
  expect: { timeout: 10_000 },
}

/** A browser's project, and its project for the @render tests. */
function withRender(project: Project): Project[] {
  return [
    { ...project, grepInvert: RENDER },
    {
      ...project,
      name: `${project.name}-render`,
      grep: RENDER,
      fullyParallel: false,
      workers: 1,
    },
  ]
}

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* The tests make their own users and videos, so they can run in parallel on CI too */
  workers: process.env.CI ? 2 : undefined,
  /* CI: failures as annotations on the PR, plus an HTML report kept as an artifact */
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },

    ...withRender({
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    }),

    // {
    //   name: 'firefox',
    //   use: {
    //     ...devices['Desktop Firefox'],
    //     storageState: 'playwright/.auth/user.json',
    //   },
    //   dependencies: ['setup'],
    // },

    // Safari's engine: iPhones (and the Capacitor iOS app) run WebKit. On in CI.
    // Linux WebKit draws and decodes video in software (several cores per browser),
    // so pages and videos load a few times slower than in Chromium: its projects wait
    // longer (SLOW_BROWSER) instead of failing on a busy machine.
    // Locally only with PW_WEBKIT=1: Playwright's WebKit hangs opening a page on
    // macOS 26.0 (Nov 2026), so on a Mac use `bun run test:webkit` (Linux WebKit
    // in Docker, like CI).
    ...(process.env.CI || process.env.PW_WEBKIT
      ? [
          ...withRender({
            name: 'webkit',
            use: {
              ...devices['Desktop Safari'],
              storageState: 'playwright/.auth/user.json',
            },
            dependencies: ['setup'],
            ...SLOW_BROWSER,
          }),
          // iPhone: WebKit, touch, phone screen. Only the video screen specs: the rest of
          // the suite drives the desktop layout. These specs remove the element
          // Fullscreen API here, like iPhone Safari, so the fallback is what's tested.
          ...withRender({
            name: 'iphone',
            use: {
              ...devices['iPhone 15'],
              storageState: 'playwright/.auth/user.json',
            },
            testMatch: /video-screen.*\.spec\.ts/,
            dependencies: ['setup'],
            ...SLOW_BROWSER,
          }),
        ]
      : []),

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* The e2e API and app (the dev server, pointed at that API) */
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : [
        {
          command: 'bash scripts/e2e-api.sh',
          url: `${apiURL}/api/v1/utils/health-check/`,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
        {
          command: `bunx vite --port ${new URL(baseURL).port} --strictPort`,
          env: { VITE_API_URL: apiURL },
          url: baseURL,
          reuseExistingServer: !process.env.CI,
        },
      ],
});
