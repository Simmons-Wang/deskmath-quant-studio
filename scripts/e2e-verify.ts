import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type Page, type Route } from "playwright-core";
import { readBackup } from "../src/lib/backupFormat";
import type { AttemptRecord, OverviewStats, SessionRecord } from "../src/lib/math";

const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const LOCKED_PORT = 3098;
const LOCKED_URL = `http://127.0.0.1:${LOCKED_PORT}`;
const STANDALONE_DIR = path.join(process.cwd(), ".next", "standalone");
const SHOTS_DIR = path.join(process.cwd(), ".e2e-artifacts");
const IPHONE_CONTEXT = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/134.0.6998.33 Mobile/15E148 Safari/604.1",
};

function resolveChromeExecutable(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA
      ? path.join(
          process.env.LOCALAPPDATA,
          "Google",
          "Chrome",
          "Application",
          "chrome.exe",
        )
      : undefined,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fsSync.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    "No Chrome or Edge executable found. Set CHROME_PATH environment variable.",
  );
}

function evalDisplayEq(text: string): number {
  const clean = text
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .trim();
  const m = clean.match(/^(-?\d+)\s*([+\-*/])\s*(-?\d+)$/);
  if (!m) throw new Error(`Could not parse equation: "${text}"`);
  const a = Number(m[1]);
  const b = Number(m[3]);
  switch (m[2]) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return a / b;
    default:
      throw new Error(`Unknown operator: ${m[2]}`);
  }
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    dims.scrollWidth <= dims.clientWidth,
    `Horizontal overflow on ${label}: scrollWidth=${dims.scrollWidth} > clientWidth=${dims.clientWidth}`,
  );
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  assert.equal(res.status, 200, `GET ${url}`);
  return (await res.json()) as T;
}

async function waitForHealth(url: string, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Standalone server did not become healthy in time");
}

/** Starts the standalone server with an empty data folder. */
async function startServer(port: number, env: Record<string, string>) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "deskmath-e2e-"));
  const proc = spawn("node", [path.join(STANDALONE_DIR, "server.js")], {
    cwd: STANDALONE_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      STORAGE_BACKEND: "local",
      LOCAL_DATA_DIR: dataDir,
      ALLOW_LOCAL_AI_FALLBACK: "true",
      ...env,
    },
    stdio: "pipe",
  });
  const exited = once(proc, "exit");
  return {
    async stop() {
      proc.kill("SIGTERM");
      await exited;
      await fs.rm(dataDir, { recursive: true, force: true });
    },
  };
}

interface BrowserProblems {
  consoleErrors: string[];
  pageErrors: string[];
  server5xx: string[];
}

/** An instance with AUTH_REQUIRED=true shows only the sign-in screen and serves no data. */
async function verifyLockedInstance(browser: Browser, problems: BrowserProblems) {
  const server = await startServer(LOCKED_PORT, {
    AUTH_REQUIRED: "true",
    ALLOWED_EMAILS: "you@example.com",
    NEXT_PUBLIC_FIREBASE_API_KEY: "dummy-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "dummy.example.com",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dummy-project",
    NEXT_PUBLIC_FIREBASE_APP_ID: "dummy-app-id",
  });
  try {
    await waitForHealth(LOCKED_URL);
    const refused = await fetch(`${LOCKED_URL}/api/overview`);
    assert.equal(refused.status, 401);
    assert.deepEqual(Object.keys((await refused.json()) as object), ["error"]);

    // A desktop browser even for the narrow layout: on phones, Firebase contacts Google on load.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await ctx.newPage();
      page.on("console", (m) => {
        // The browser logs every refused API call, and refusing them is the point here.
        const isRefusedCall =
          m.location().url.startsWith(`${LOCKED_URL}/api/`) && /\b401\b/.test(m.text());
        if (m.type() === "error" && !isRefusedCall) {
          problems.consoleErrors.push(`[Locked] ${m.text()}`);
        }
      });
      page.on("pageerror", (e) => problems.pageErrors.push(`[Locked] ${e.message}`));
      page.on("response", (r) => {
        if (r.status() >= 500) problems.server5xx.push(`[Locked] ${r.status()} ${r.url()}`);
      });

      await page.goto(LOCKED_URL, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Sign in with Google" }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Start Drill" }).count(), 0);
      assert.equal(await page.locator("nav.app-nav, main").count(), 0);
      await assertNoHorizontalOverflow(page, "PC Sign-In");
      await page.setViewportSize({ width: 390, height: 844 });
      await assertNoHorizontalOverflow(page, "iPhone-width Sign-In");
      await page.screenshot({
        path: path.join(SHOTS_DIR, "iphone_10_sign_in.png"),
        fullPage: true,
      });
    } finally {
      await ctx.close();
    }
  } finally {
    await server.stop();
  }
}

async function main() {
  await fs.access(path.join(STANDALONE_DIR, "server.js"));

  // Copy public and .next/static into .next/standalone just like Dockerfile runner stage
  await fs.cp(
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), ".next", "standalone", "public"),
    { recursive: true },
  );
  await fs.cp(
    path.join(process.cwd(), ".next", "static"),
    path.join(process.cwd(), ".next", "standalone", ".next", "static"),
    { recursive: true },
  );

  await fs.mkdir(SHOTS_DIR, { recursive: true });
  const server = await startServer(PORT, { AUTH_REQUIRED: "false" });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const server5xx: string[] = [];

  try {
    await waitForHealth(BASE_URL);

    // Smoke-check operational endpoints
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    assert.equal(healthRes.status, 200);
    const authCfgRes = await fetch(`${BASE_URL}/api/auth/config`);
    assert.equal(authCfgRes.status, 200);

    const browser = await chromium.launch({
      executablePath: resolveChromeExecutable(),
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });

    try {
      // =====================================================================
      // 1. iPhone Chrome Viewport (390x844, isMobile: true, hasTouch: true)
      // =====================================================================
      console.log("==> Verifying iPhone Chrome viewport (390x844)...");
      const iphoneCtx = await browser.newContext(IPHONE_CONTEXT);
      const iphonePage = await iphoneCtx.newPage();
      iphonePage.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push(`[iPhone] ${m.text()}`);
      });
      iphonePage.on("pageerror", (e) =>
        pageErrors.push(`[iPhone] ${e.message}`),
      );
      iphonePage.on("response", (r) => {
        if (r.status() >= 500) server5xx.push(`[iPhone] ${r.status()} ${r.url()}`);
      });

      await iphonePage.goto(BASE_URL, { waitUntil: "networkidle" });
      await iphonePage
        .getByRole("heading", { name: "DeskMath Quant Studio" })
        .waitFor();
      await iphonePage.getByText("120s Timed").waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Train Setup");

      // Verify bottom fixed 5-column nav bar & aria-current="page"
      const iphoneNavPos = await iphonePage
        .locator("nav.app-nav")
        .evaluate((el) => getComputedStyle(el).position);
      assert.equal(iphoneNavPos, "fixed");
      assert.equal(
        await iphonePage.locator("nav.app-nav button").count(),
        5,
      );
      assert.equal(
        await iphonePage
          .locator('nav.app-nav button[aria-current="page"]')
          .innerText(),
        "Train",
      );
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_01_setup.png"),
        fullPage: true,
      });

      // Enable negative subtraction (inside Customize Drill disclosure) to verify iPhone ± sign button, then run drill
      await iphonePage.locator("summary", { hasText: "Customize Drill" }).tap();
      await iphonePage
        .getByLabel(/Allow negative subtraction results/i)
        .check();
      await iphonePage.getByRole("button", { name: "Start Drill" }).tap();
      await iphonePage.locator(".equation-display").waitFor();
      await iphonePage
        .getByRole("button", { name: "Toggle negative sign" })
        .waitFor();
      assert.equal(await iphonePage.locator(".pace-track").count(), 0);
      await assertNoHorizontalOverflow(iphonePage, "iPhone Active Drill");

      // Focus Mode on mobile hides bottom .app-nav & uses compact 1-line status bar
      assert.equal(
        await iphonePage
          .locator("nav.app-nav")
          .evaluate((el) => getComputedStyle(el).display),
        "none",
      );
      assert.equal(
        await iphonePage.locator(".drill-status-line").isVisible(),
        true,
      );
      assert.match(
        await iphonePage.locator(".drill-status-line").innerText(),
        /Left\s+\d+s/,
      );
      assert.equal(await iphonePage.locator(".hud-metric").count(), 0);

      // Touch Keypad is enabled by default -> must suppress system keyboard (inputMode="none", readOnly, blurred)
      await iphonePage.locator(".keypad-grid").waitFor();
      const keypadInputState = await iphonePage
        .locator("#drill-answer-input")
        .evaluate((el) => {
          const input = el as HTMLInputElement;
          return {
            inputMode: input.inputMode,
            readOnly: input.readOnly,
            isFocused: document.activeElement === input,
          };
        });
      assert.equal(keypadInputState.inputMode, "none");
      assert.equal(keypadInputState.readOnly, true);
      assert.equal(keypadInputState.isFocused, false);

      // Tap keypad digit '1' and backspace '⌫' without focusing #drill-answer-input
      const keypad = iphonePage.locator(".keypad-grid");
      await keypad.getByRole("button", { name: "1", exact: true }).tap();
      assert.equal(
        await iphonePage.locator("#drill-answer-input").inputValue(),
        "1",
      );
      assert.equal(
        await iphonePage.evaluate(
          () => document.activeElement?.id === "drill-answer-input",
        ),
        false,
      );
      await keypad.getByRole("button", { name: "⌫", exact: true }).tap();
      assert.equal(
        await iphonePage.locator("#drill-answer-input").inputValue(),
        "",
      );

      // Solve attempt #1 completely via Touch Keypad + Submit without focusing input
      const eq1Text = await iphonePage.locator(".equation-display").innerText();
      const ans1 = evalDisplayEq(eq1Text);
      for (const ch of String(ans1)) {
        await keypad.getByRole("button", { name: ch, exact: true }).tap();
      }
      await iphonePage.getByRole("button", { name: "Submit", exact: true }).tap();
      assert.equal(
        await iphonePage.evaluate(
          () => document.activeElement?.id === "drill-answer-input",
        ),
        false,
      );
      const tapeOpen = await iphonePage
        .locator("details.drill-tape-details")
        .evaluate((el) => (el as HTMLDetailsElement).open);
      assert.equal(tapeOpen, false);

      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_02_drill.png"),
        fullPage: false,
      });

      // Hide Touch Keypad -> verifies inputMode returns to numeric & solves 2 more attempts
      await iphonePage.getByRole("button", { name: "Hide Keypad" }).tap();
      assert.equal(
        await iphonePage
          .locator("#drill-answer-input")
          .evaluate((el) => (el as HTMLInputElement).inputMode),
        "numeric",
      );

      for (let i = 1; i < 3; i += 1) {
        const eqText = await iphonePage.locator(".equation-display").innerText();
        const ans = evalDisplayEq(eqText);
        const val = i === 2 ? ans + 100 : ans; // 3rd is intentional carry slip
        await iphonePage.locator("#drill-answer-input").fill(String(val));
        await iphonePage.locator("#drill-answer-input").press("Enter");
      }

      await iphonePage.getByRole("button", { name: /End Drill/i }).tap();
      await iphonePage
        .getByRole("heading", { name: "Session Debrief" })
        .waitFor();
      assert.equal(
        await iphonePage
          .locator("nav.app-nav")
          .evaluate((el) => getComputedStyle(el).position),
        "fixed",
      );
      await assertNoHorizontalOverflow(iphonePage, "iPhone Session Debrief");

      // Probability & EV smoke check on iPhone viewport (390x844)
      await iphonePage.getByRole("button", { name: "Back to Setup" }).tap();
      await iphonePage.getByRole("tab", { name: "Probability & EV" }).tap();
      await iphonePage
        .getByRole("button", { name: /Dice, Coins & At-Least-One/i })
        .tap();
      await iphonePage.getByRole("button", { name: "Start Drill" }).tap();
      await iphonePage.locator(".prob-prompt-card").waitFor();
      await iphonePage.getByRole("button", { name: "Touch Keypad" }).tap();
      await iphonePage.locator(".keypad-grid").waitFor();
      assert.equal(
        await iphonePage
          .locator(".keypad-grid")
          .getByRole("button", { name: "-", exact: true })
          .getAttribute("aria-disabled"),
        "true",
      );
      await iphonePage
        .locator(".keypad-grid")
        .getByRole("button", { name: "/", exact: true })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Prob & EV Live");
      await iphonePage.getByRole("button", { name: /Skip/i }).tap();
      await iphonePage.getByRole("button", { name: /End Drill/i }).tap();
      await iphonePage
        .getByRole("heading", { name: "Session Debrief" })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Prob & EV Debrief");

      // Navigate via bottom tab bar to Mistakes
      await iphonePage.locator("nav.app-nav").getByText("Mistakes").tap();
      await iphonePage
        .getByRole("heading", { name: "Mistake & Slow-Solve Review" })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Mistakes");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_03_mistakes.png"),
        fullPage: true,
      });

      // Navigate to Coach via bottom tab bar
      await iphonePage.locator("nav.app-nav").getByText("Coach").tap();
      await iphonePage
        .getByRole("heading", { name: "Quant Mental Math Coach" })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Coach");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_04_coach.png"),
        fullPage: true,
      });

      // Navigate to Games via bottom tab bar
      await iphonePage.locator("nav.app-nav").getByText("Games").tap();
      await iphonePage
        .getByRole("heading", { name: "Trading Games Suite" })
        .waitFor();
      assert.equal(
        await iphonePage.locator('main [role="tablist"] [role="tab"]').count(),
        4,
      );
      await assertNoHorizontalOverflow(iphonePage, "iPhone Games Hub");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_05_games_hub.png"),
        fullPage: true,
      });

      // ETF Arbitrage: start game -> verify mobile Focus Mode + live masked NAV + timing bar hidden by default -> Skip -> reveal -> Quit
      await iphonePage.getByRole("button", { name: /Start Game/i }).tap();
      await iphonePage.getByText("Hidden until submitted").waitFor({ timeout: 5_000 });
      assert.equal(await iphonePage.locator(".game-timer-row").count(), 0);
      assert.equal(
        await iphonePage
          .locator("nav.app-nav")
          .evaluate((el) => getComputedStyle(el).display),
        "none",
      );
      await assertNoHorizontalOverflow(iphonePage, "iPhone ETF Live");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_06_games_etf_live.png"),
        fullPage: true,
      });
      await iphonePage.getByRole("button", { name: /Skip/i }).tap();
      await iphonePage.getByRole("button", { name: /Next Round/i }).waitFor();
      assert.equal(
        await iphonePage.getByText("Hidden until submitted").count(),
        0,
      );
      await iphonePage.getByRole("button", { name: "Quit" }).tap();

      // Two-Way Market: switch tab, 3-round Cards Taking session + P&L validation
      await iphonePage.getByRole("tab", { name: "Two-Way Market" }).tap();
      await iphonePage
        .getByRole("heading", { name: "Two-Way Market" })
        .waitFor();
      await iphonePage.getByLabel("Custom").check();
      await iphonePage.getByLabel("Number of Rounds").fill("3");
      await iphonePage.getByRole("button", { name: /Start Game/i }).tap();
      await iphonePage.getByText("Round 1 of 3").waitFor();

      // Round 1: Buy -> verify deferred validation -> compute exact P&L -> submit
      await iphonePage.getByRole("button", { name: /Buy/i }).tap();
      const pnlInput = iphonePage.getByLabel(
        /What was your profit or loss this round/i,
      );
      await pnlInput.waitFor();
      assert.equal(
        await iphonePage.locator("main .field-error-msg").isVisible(),
        false,
      );
      await iphonePage.getByRole("button", { name: "Submit", exact: true }).tap();
      assert.equal(
        await iphonePage.locator("main .field-error-msg").isVisible(),
        true,
      );
      const fillText = await iphonePage
        .locator("strong", { hasText: /You bought/i })
        .locator("..")
        .innerText();
      const match = fillText.match(
        /at\s+(-?\d+(?:\.\d+)?)\.\s*Revealed true value:\s+(-?\d+(?:\.\d+)?)/i,
      );
      assert.ok(match, `Could not parse Market Taking fill summary: ${fillText}`);
      const exactPnl =
        Math.round((Number(match[2]) - Number(match[1])) * 100) / 100;
      await pnlInput.fill(String(exactPnl));
      await iphonePage.getByRole("button", { name: "Submit", exact: true }).tap();

      // Rounds 2 & 3: Skip
      await iphonePage.getByText("Round 2 of 3").waitFor({ timeout: 5_000 });
      await iphonePage.getByRole("button", { name: /Skip/i }).tap();
      await iphonePage.getByText("Round 3 of 3").waitFor({ timeout: 5_000 });
      await iphonePage.getByRole("button", { name: /Skip/i }).tap();
      await iphonePage
        .getByRole("heading", { name: /Market Taking — Complete/i })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Market Summary");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_07_games_market_summary.png"),
        fullPage: true,
      });

      // Poker Lab (iPhone 390x844): default Basics Lesson 1 (Blinds & bb) + Preflop Ranges 13x13 matrix
      await iphonePage.getByRole("tab", { name: "Poker Lab" }).tap();
      await iphonePage
        .getByRole("heading", { name: "Poker Lab" })
        .waitFor();
      await iphonePage.getByLabel("1. Blinds & bb").check();
      await iphonePage.getByRole("button", { name: /Start Lesson/i }).tap();
      await iphonePage.locator(".poker-lesson-card").waitFor();
      await iphonePage.getByText(/What does 3 bb mean/i).waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Poker Basics Lesson");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_08_games_poker_basics.png"),
        fullPage: true,
      });
      for (let qIdx = 1; qIdx <= 4; qIdx += 1) {
        await iphonePage.locator(".poker-choice-btn").first().tap();
        const nextName = qIdx < 4 ? "Next Question" : "Finish Lesson";
        await iphonePage.getByRole("button", { name: nextName }).tap();
      }
      await iphonePage
        .getByRole("heading", { name: /1\. Poker Basics \(Lessons\) — Complete/i })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Poker Basics Summary");
      await iphonePage.getByRole("button", { name: "Back to Setup" }).tap();

      await iphonePage.getByRole("button", { name: /Preflop Ranges/i }).tap();
      await iphonePage.getByLabel("Custom").check();
      await iphonePage.getByLabel("Number of Rounds").fill("3");
      await iphonePage.getByRole("button", { name: /Start Game/i }).tap();
      await iphonePage.getByText("Spot 1 of 3").waitFor();
      assert.equal(await iphonePage.locator(".game-timer-row").count(), 0);
      await assertNoHorizontalOverflow(iphonePage, "iPhone Poker Preflop Live");
      await iphonePage.getByRole("button", { name: /Fold/i }).first().tap();
      await iphonePage.locator(".poker-range-matrix").waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Poker Range Matrix");
      await iphonePage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_08b_games_poker_matrix.png"),
        fullPage: true,
      });
      await iphonePage.getByRole("button", { name: "Next Spot" }).tap();
      await iphonePage.getByText("Spot 2 of 3").waitFor();
      await iphonePage.getByRole("button", { name: /Fold/i }).first().tap();
      await iphonePage.getByRole("button", { name: "Next Spot" }).tap();
      await iphonePage.getByText("Spot 3 of 3").waitFor();
      await iphonePage.getByRole("button", { name: /Fold/i }).first().tap();
      await iphonePage.getByRole("button", { name: "Finish Session" }).tap();
      await iphonePage
        .getByRole("heading", { name: /Preflop Ranges — Complete/i })
        .waitFor();
      await assertNoHorizontalOverflow(iphonePage, "iPhone Poker Summary");

      await iphoneCtx.close();

      // =====================================================================
      // 2. PC Chrome Viewport (1280x800, hasTouch: false)
      // =====================================================================
      console.log("==> Verifying PC Chrome viewport (1280x800)...");
      const pcCtx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        hasTouch: false,
      });
      const pcPage = await pcCtx.newPage();
      pcPage.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push(`[PC] ${m.text()}`);
      });
      pcPage.on("pageerror", (e) => pageErrors.push(`[PC] ${e.message}`));
      pcPage.on("response", (r) => {
        if (r.status() >= 500) server5xx.push(`[PC] ${r.status()} ${r.url()}`);
      });

      await pcPage.goto(BASE_URL, { waitUntil: "networkidle" });
      await pcPage
        .getByRole("heading", { name: "DeskMath Quant Studio" })
        .waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Train Setup");

      // Verify sticky left rail on PC
      const pcNavPos = await pcPage
        .locator("nav.app-nav")
        .evaluate((el) => getComputedStyle(el).position);
      assert.equal(pcNavPos, "sticky");

      // Open CustomRangeModal (<dialog>), test :user-invalid timing + Esc dismissal
      await pcPage
        .getByRole("button", { name: /Customize Operand Ranges/i })
        .click();
      await pcPage
        .getByRole("heading", { name: "Customize Operand Ranges & Timer" })
        .waitFor();

      // Initially duration defaults to 120s and error message must be hidden before interaction
      assert.equal(await pcPage.locator("#rng-dur").inputValue(), "120");
      const durErrVisibleBefore = await pcPage
        .locator("#rng-dur-err")
        .isVisible();
      assert.equal(durErrVisibleBefore, false);

      // Enter out-of-range value "5" (< 15) and blur -> :user-invalid reveals error
      await pcPage.locator("#rng-dur").fill("5");
      await pcPage.locator("#add-min-a").focus();
      const durErrVisibleAfter = await pcPage
        .locator("#rng-dur-err")
        .isVisible();
      assert.equal(durErrVisibleAfter, true);
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_01_dialog_validation.png"),
      });

      // Fix value -> error clears immediately
      await pcPage.locator("#rng-dur").fill("120");
      assert.equal(await pcPage.locator("#rng-dur-err").isVisible(), false);

      // Dismiss dialog with Escape key
      await pcPage.keyboard.press("Escape");
      await pcPage.waitForFunction(() =>
        Array.from(document.querySelectorAll("dialog")).every(
          (d) => !d.open && d.getAnimations({ subtree: true }).length === 0,
        ),
      );

      // Open Settings dialog (4 tabs), toggle Dark Mode, verify tabs, and test backdrop light-dismiss
      await pcPage.getByRole("button", { name: "Settings" }).click();
      await pcPage
        .getByRole("heading", { name: "Settings" })
        .waitFor();
      await pcPage.getByLabel("Dark").check();
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_02_settings_dark.png"),
      });
      await pcPage.getByRole("tab", { name: "Voice" }).click();
      await pcPage.getByLabel(/Voice Speech Rate/i).waitFor();
      await pcPage.getByRole("tab", { name: "AI Coach" }).click();
      await pcPage.getByLabel("Active Coach Mode").waitFor();
      await pcPage.getByRole("tab", { name: "Data" }).click();
      const [download] = await Promise.all([
        pcPage.waitForEvent("download"),
        pcPage.getByText("Export JSON Backup").click(),
      ]);
      assert.equal(download.suggestedFilename(), "deskmath-export.json");
      const backup = JSON.parse(await fs.readFile(await download.path(), "utf8")) as {
        overview: OverviewStats;
        sessions: SessionRecord[];
        attempts: AttemptRecord[];
        spacedCards: unknown[];
        gameSessions: unknown[];
      };
      assert.ok(backup.sessions.length > 0);
      assert.equal(backup.sessions.length, backup.overview.totalSessions);
      assert.equal(
        backup.attempts.length,
        backup.sessions.reduce((sum, s) => sum + s.totalAttempts, 0),
      );
      assert.equal(backup.spacedCards.length, backup.overview.spacedTotalCount);
      assert.ok(backup.gameSessions.length > 0);
      await pcPage.getByRole("tab", { name: "General" }).click();

      // Click outside dialog rect (top-left corner x=10, y=10) to verify light-dismiss!
      await pcPage.mouse.click(10, 10);
      await pcPage.waitForFunction(() =>
        Array.from(document.querySelectorAll("dialog")).every(
          (d) => !d.open && d.getAnimations({ subtree: true }).length === 0,
        ),
      );
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_03_setup_dark.png"),
        fullPage: true,
      });

      // Open Targeted Skill Drills disclosure, test Targeted Drill selection, keystroke reject/auto-submit feedback, and Think/Type debrief
      await pcPage.locator("summary", { hasText: "Targeted Skill Drills" }).click();
      const sqCard = pcPage.getByRole("button", {
        name: /Squares & Difference of Squares/i,
      });
      await sqCard.click();
      assert.equal(await sqCard.getAttribute("aria-pressed"), "true");
      await pcPage
        .getByText(/Active Target: Squares & Difference of Squares/i)
        .waitFor();
      await pcPage.getByRole("button", { name: "Start Drill" }).click();
      await pcPage
        .getByText(/Target: Squares & Difference of Squares/i)
        .waitFor();

      await pcPage.locator("#drill-answer-input").focus();
      await pcPage.keyboard.press("a");
      await pcPage.locator(".key-hint-inline").waitFor();
      assert.equal(
        await pcPage.locator("#drill-answer-input").inputValue(),
        "",
      );

      const sqEq = await pcPage.locator(".equation-display").innerText();
      const sqAns = evalDisplayEq(sqEq);
      await pcPage.locator("#drill-answer-input").pressSequentially(String(sqAns));
      await pcPage.locator(".drill-tape-details").waitFor();
      await pcPage.getByRole("button", { name: /End Drill/i }).click();
      await pcPage
        .getByRole("heading", { name: "Session Debrief" })
        .waitFor();
      await pcPage.getByText("Think / Type Split").waitFor();
      await pcPage.getByRole("button", { name: "Back to Setup" }).click();

      // Test Setup Tabs (OT Exams, Quant Tracks, Spaced Review)
      const classicTab = pcPage.getByRole("tab", { name: /^Arithmetic$/i });
      await classicTab.focus();
      await pcPage.keyboard.press("ArrowRight");
      await pcPage.getByRole("button", { name: /Optiver 80-in-8 Mini/i }).click();
      await pcPage.getByRole("button", { name: "Start Drill" }).click();
      await pcPage.locator("progress.exam-progress").waitFor();
      assert.equal(await pcPage.locator(".mcq-btn").count(), 4);
      await assertNoHorizontalOverflow(pcPage, "PC OT Exam MCQ Live");
      await pcPage.keyboard.press("1");
      await pcPage.locator(".drill-tape-details").waitFor();
      await pcPage.getByRole("button", { name: /End Drill/i }).click();
      await pcPage.getByRole("heading", { name: "Session Debrief" }).waitFor();
      await pcPage.getByText("Net Score", { exact: true }).waitFor();
      await pcPage.locator("progress.benchmark-progress").waitFor();
      await pcPage.getByRole("button", { name: "Back to Setup" }).click();

      await pcPage.getByRole("tab", { name: /^Quant Tracks$/i }).click();
      await pcPage.getByRole("button", { name: /Options & Desk Quick Math/i }).waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Quant Interview Tracks");

      // Probability & EV tab: MCQ sprint + numeric fraction keypad verification
      await pcPage.getByRole("tab", { name: "Probability & EV" }).click();
      const probPanel = pcPage.getByRole("tabpanel", { name: "Probability & EV" });
      await probPanel
        .getByRole("button", { name: /Quick Prob & EV Sprint/i })
        .waitFor();
      await probPanel
        .getByRole("button", { name: /Prob & EV Interview Gauntlet/i })
        .waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Probability & EV Setup");

      await probPanel.locator("summary", { hasText: "Drill Options" }).click();
      await probPanel.getByLabel("4-Choice Trap MCQ").check();
      await probPanel
        .getByRole("button", { name: /Quick Prob & EV Sprint/i })
        .click();
      await pcPage.getByRole("button", { name: "Start Drill" }).click();
      await pcPage.locator(".prob-prompt-card").waitFor();
      assert.equal(await pcPage.locator(".mcq-btn").count(), 4);
      await assertNoHorizontalOverflow(pcPage, "PC Prob & EV MCQ Live");
      await pcPage.keyboard.press("1");
      await pcPage.locator(".drill-tape-details").waitFor();
      await pcPage.getByRole("button", { name: /End Drill/i }).click();
      await pcPage
        .getByRole("heading", { name: "Session Debrief" })
        .waitFor();
      await pcPage.getByRole("button", { name: "Back to Setup" }).click();

      await pcPage.getByRole("tab", { name: "Probability & EV" }).click();
      await probPanel.locator("summary", { hasText: "Drill Options" }).click();
      await probPanel.getByLabel("Type Fraction / Decimal").check();
      await probPanel
        .getByRole("button", { name: /Dice, Coins & At-Least-One/i })
        .click();
      await pcPage.getByRole("button", { name: "Start Drill" }).click();
      await pcPage.locator(".prob-prompt-card").waitFor();
      await pcPage.locator(".keypad-grid").waitFor();
      await pcPage
        .locator(".keypad-grid")
        .getByRole("button", { name: "/", exact: true })
        .waitFor();
      await pcPage
        .locator(".keypad-grid")
        .getByRole("button", { name: "%", exact: true })
        .waitFor();
      assert.equal(
        await pcPage
          .locator(".keypad-grid")
          .getByRole("button", { name: "-", exact: true })
          .getAttribute("aria-disabled"),
        "true",
      );
      await assertNoHorizontalOverflow(pcPage, "PC Prob & EV Numeric Live");
      await pcPage.getByRole("button", { name: /Skip/i }).click();
      await pcPage.getByRole("button", { name: /End Drill/i }).click();
      await pcPage
        .getByRole("heading", { name: "Session Debrief" })
        .waitFor();
      await pcPage.getByRole("button", { name: "Back to Setup" }).click();

      await pcPage.getByRole("tab", { name: /Spaced Review/i }).click();
      await pcPage.getByText("Due Now").waitFor();
      await pcPage.getByRole("tab", { name: /^Arithmetic$/i }).click();
      await pcPage.getByRole("button", { name: /Desk Pro/i }).click();

      // Test Voice: Audio + Keys mode + Peek
      await pcPage.getByLabel("Voice: Audio + Keys").check();
      await pcPage.getByRole("button", { name: "Start Drill" }).click();
      await pcPage.getByText(/Blind Audio Active/i).waitFor();
      await pcPage.getByRole("button", { name: /Peek/i }).click();
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_04_voice_drill.png"),
        fullPage: true,
      });
      await pcPage.getByRole("button", { name: /End Drill/i }).click();

      // Two-column PC Mistakes Workbench
      await pcPage.locator("nav.app-nav").getByText("Mistakes").click();
      await pcPage
        .getByRole("heading", { name: "Mistake & Slow-Solve Review" })
        .waitFor();
      await pcPage.getByRole("button", { name: "Speed", exact: true }).click();
      await assertNoHorizontalOverflow(pcPage, "PC Mistakes Workbench");
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_05_mistakes_workbench.png"),
        fullPage: true,
      });

      // Two-column PC Coach Workbench
      await pcPage.locator("nav.app-nav").getByText("Coach").click();
      await pcPage.locator("#coach-question-input").fill("How do I calculate 56*23 faster?");
      await pcPage.getByRole("button", { name: "Ask Suggestion" }).click();
      await pcPage.getByText(/Distributive Left-to-Right Split/i).waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Coach Workbench");
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_06_coach_workbench.png"),
        fullPage: true,
      });

      // PC Games Suite: keyboard tab nav, Market Making validation, 1-round Trading Game, Leave-game guard
      await pcPage.locator("nav.app-nav").getByText("Games").click();
      await pcPage
        .getByRole("heading", { name: "Trading Games Suite" })
        .waitFor();

      const etfTab = pcPage.getByRole("tab", { name: "ETF Arbitrage" });
      await etfTab.focus();
      await pcPage.keyboard.press("ArrowRight");
      const marketTabFocused = await pcPage.evaluate(
        () => document.activeElement?.textContent?.trim() === "Two-Way Market",
      );
      assert.equal(marketTabFocused, true);
      await pcPage.keyboard.press("Enter");
      await pcPage
        .getByRole("heading", { name: "Two-Way Market" })
        .waitFor();

      // Market Making validation check (bid >= ask stays on round 1 with error) + timing bar opt-in toggle check
      await pcPage.getByLabel("Market Making").check();
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      assert.equal(await pcPage.locator(".game-timer-row").count(), 0);
      await pcPage.getByLabel("Your Bid").fill("30");
      await pcPage.getByLabel("Your Ask").fill("20");
      await pcPage.getByRole("button", { name: "Submit Quote" }).click();
      await pcPage
        .getByText(/Error: ask must be numeric and greater than bid/i)
        .waitFor();
      await pcPage.getByText("Round 1 of").waitFor();
      await pcPage.getByRole("button", { name: "Quit" }).click();

      // Enable optional timing bar -> confirm it renders -> disable back to default
      await pcPage.getByLabel("Show timing bar", { exact: true }).check();
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      await pcPage.locator(".game-timer-row").waitFor();
      await pcPage.getByRole("button", { name: "Quit" }).click();
      await pcPage.getByLabel("Show timing bar", { exact: true }).uncheck();

      // Trading Game: 1-round Custom with 10s timer
      await pcPage.getByRole("tab", { name: "Trading Game" }).click();
      await pcPage
        .getByRole("heading", { name: "Trading Game", exact: true })
        .waitFor();
      await pcPage.getByLabel("Custom").check();
      await pcPage.getByLabel("Number of Rounds").fill("1");
      await pcPage.getByLabel("Time to Answer").fill("10");
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      await pcPage.getByText("Round 1 of 1").waitFor({ timeout: 5_000 });

      const startRoundBtn = pcPage.getByRole("button", { name: "Start Round" });
      await Promise.race([
        startRoundBtn.waitFor({ timeout: 2_000 }),
        pcPage
          .getByText(/is setting the market|Trading phase:/i)
          .waitFor({ timeout: 2_000 }),
      ]).catch(() => {});
      if (await startRoundBtn.isVisible().catch(() => false)) {
        await startRoundBtn.click();
      }

      await pcPage
        .getByRole("tabpanel")
        .getByText(/Trading phase: you can buy, sell, or skip/i)
        .waitFor({ timeout: 6_000 });
      await assertNoHorizontalOverflow(pcPage, "PC Trading Game Live");
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_08_games_trading_live.png"),
        fullPage: true,
      });

      await pcPage.getByRole("button", { name: /Skip/i }).click();
      await pcPage
        .getByRole("button", { name: "Continue" })
        .waitFor({ timeout: 12_000 });
      await pcPage.getByRole("button", { name: "Continue" }).click();
      await pcPage.getByText("Market Closed").waitFor({ timeout: 5_000 });
      await pcPage
        .getByRole("heading", { name: "Final Rankings" })
        .waitFor();
      await pcPage
        .getByRole("heading", { name: "Round-by-Round Breakdown" })
        .waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Trading Game Summary");
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_09_games_trading_summary.png"),
        fullPage: true,
      });

      // Poker Lab (PC 1280x800): Odds & EV Calc, Postflop Decisions, Live Table 1-hand run
      await pcPage.getByRole("tab", { name: "Poker Lab" }).click();
      await pcPage.getByRole("heading", { name: "Poker Lab" }).waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Poker Lab Setup");

      // Odds & EV Calc smoke check (+ mid-round Quick Glossary check)
      await pcPage.getByRole("button", { name: /Odds & EV Calc/i }).click();
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      await pcPage.getByText(/Spot 1 of/i).waitFor();
      await pcPage.locator("summary", { hasText: /Quick Glossary/i }).click();
      await pcPage.getByText(/Big Blind/i).first().waitFor();
      await pcPage.getByRole("button", { name: /^Call /i }).first().click();
      await pcPage.getByText(/Clean Outs/i).first().waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Poker Odds Reveal");
      await pcPage.getByRole("button", { name: "Quit" }).click();

      // Postflop Decisions smoke check
      await pcPage.getByRole("button", { name: /Postflop Decisions/i }).click();
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      await pcPage.getByText(/Spot 1 of/i).waitFor();
      await pcPage.locator(".poker-action-grid button").first().click();
      await pcPage.getByText(/Hero Equity/i).waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Poker Postflop Reveal");
      await pcPage.getByRole("button", { name: "Quit" }).click();

      // Live Table 1-hand smoke check (persists session)
      await pcPage.getByRole("button", { name: /Live Table/i }).click();
      await pcPage.getByLabel("Custom").check();
      await pcPage.getByLabel("Number of Hands").fill("1");
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      await pcPage.getByText("Hand 1 of 1").waitFor();
      for (let step = 0; step < 6; step += 1) {
        const finishBtn = pcPage.getByRole("button", { name: "Finish Session" });
        if (await finishBtn.isVisible().catch(() => false)) break;
        const foldBtn = pcPage.getByRole("button", { name: "Fold", exact: true });
        if (await foldBtn.isVisible().catch(() => false)) {
          await foldBtn.click();
          break;
        }
        const checkBtn = pcPage.getByRole("button", { name: "Check", exact: true });
        if (await checkBtn.isVisible().catch(() => false)) {
          await checkBtn.click();
        }
      }
      await pcPage.getByRole("button", { name: "Finish Session" }).waitFor({ timeout: 5_000 });
      await pcPage.waitForTimeout(450);
      await assertNoHorizontalOverflow(pcPage, "PC Poker Live Complete");
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_09b_games_poker_live.png"),
        fullPage: true,
      });
      await pcPage.getByRole("button", { name: "Finish Session" }).click();
      await pcPage
        .getByRole("heading", { name: /Live Table — Complete/i })
        .waitFor();
      await assertNoHorizontalOverflow(pcPage, "PC Poker Live Summary");

      // Start ETF Arbitrage and test Leave active game? NativeDialog guard when clicking Analytics
      await pcPage.getByRole("tab", { name: "ETF Arbitrage" }).click();
      await pcPage.getByRole("button", { name: /Start Game/i }).click();
      await pcPage.getByText(/Get ready|Hidden until submitted/).waitFor();
      await pcPage.locator("nav.app-nav").getByText("Analytics").click();
      await pcPage
        .getByRole("heading", { name: "Leave active game?" })
        .waitFor();
      const keepFocused = await pcPage.evaluate(
        () => document.activeElement?.textContent?.trim() === "Keep Playing",
      );
      assert.equal(keepFocused, true);
      await pcPage.getByRole("button", { name: "Keep Playing" }).click();
      await pcPage.waitForFunction(() =>
        Array.from(document.querySelectorAll("dialog")).every(
          (d) => !d.open && d.getAnimations({ subtree: true }).length === 0,
        ),
      );
      await pcPage.locator("nav.app-nav").getByText("Analytics").click();
      await pcPage
        .getByRole("heading", { name: "Leave active game?" })
        .waitFor();
      await pcPage.getByRole("button", { name: "Leave Game" }).click();
      await pcPage.waitForFunction(() =>
        Array.from(document.querySelectorAll("dialog")).every(
          (d) => !d.open && d.getAnimations({ subtree: true }).length === 0,
        ),
      );

      // PC Analytics Workbench (includes Trading Games Performance + persisted sessions)
      await pcPage
        .getByRole("heading", { name: "Speed & Accuracy by Operation" })
        .waitFor();
      await pcPage
        .getByRole("heading", { name: "Probability & EV Topic Breakdown" })
        .waitFor();
      await pcPage
        .getByRole("heading", { name: "Trading Games Performance" })
        .waitFor();
      await pcPage.getByText("Poker Lab").first().waitFor();
      await pcPage
        .getByText(/Recent Game Sessions \([3-9]\d*\)/)
        .waitFor({ timeout: 5_000 });
      await assertNoHorizontalOverflow(pcPage, "PC Analytics + Games");
      await pcPage.screenshot({
        path: path.join(SHOTS_DIR, "pc_10_analytics_games.png"),
        fullPage: true,
      });

      const gamesApiRes = await fetch(`${BASE_URL}/api/games/sessions`);
      assert.equal(gamesApiRes.status, 200);
      const gamesApiJson = (await gamesApiRes.json()) as {
        summary?: { totalSessions?: number; byGame?: { poker_ev?: { sessions?: number; unit?: string } } };
      };
      assert.ok(
        (gamesApiJson.summary?.totalSessions ?? 0) >= 3,
        `Expected at least 3 persisted game sessions, got ${gamesApiJson.summary?.totalSessions}`,
      );
      assert.ok(
        (gamesApiJson.summary?.byGame?.poker_ev?.sessions ?? 0) >= 2,
        `Expected at least 2 persisted poker_ev sessions, got ${gamesApiJson.summary?.byGame?.poker_ev?.sessions}`,
      );
      assert.equal(gamesApiJson.summary?.byGame?.poker_ev?.unit, "bb");

      await pcCtx.close();

      // =====================================================================
      // 3. Failed drill save (390x844): the server saves the drill but the reply is lost
      // =====================================================================
      console.log("==> Verifying Retry save after a lost response (390x844)...");
      const retryCtx = await browser.newContext(IPHONE_CONTEXT);
      const retryPage = await retryCtx.newPage();
      retryPage.on("console", (m) => {
        // The browser logs the requests we fail on purpose; any other error still counts.
        const failedOnPurpose = ["sessions", "data", "coach/ask"].map(
          (route) => `${BASE_URL}/api/${route}`,
        );
        if (m.type() === "error" && !failedOnPurpose.includes(m.location().url)) {
          consoleErrors.push(`[Retry] ${m.text()}`);
        }
      });
      retryPage.on("pageerror", (e) => pageErrors.push(`[Retry] ${e.message}`));
      retryPage.on("response", (r) => {
        if (r.status() >= 500 && r.url() !== `${BASE_URL}/api/data`) {
          server5xx.push(`[Retry] ${r.status()} ${r.url()}`);
        }
      });

      const listSessions = async () =>
        (
          await getJson<{ sessions: SessionRecord[] }>(
            `${BASE_URL}/api/sessions?limit=500`,
          )
        ).sessions;
      const knownIds = new Set((await listSessions()).map((s) => s.id));

      const savePosts: Array<string | null> = [];
      let lostSaveStatus = 0;
      let onSavePost = async (route: Route) => {
        const saved = await route.fetch();
        lostSaveStatus = saved.status();
        await route.abort("connectionreset");
      };
      await retryPage.route("**/api/sessions", (route) => {
        savePosts.push(route.request().postData());
        return onSavePost(route);
      });
      // Makes the next save wait until the returned function is called.
      const holdNextSave = (outcome: "continue" | "abort" = "continue") => {
        let release = () => {};
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        onSavePost = async (route) => {
          onSavePost = (next) => next.continue();
          await released;
          if (outcome === "abort") await route.abort("connectionreset");
          else await route.continue();
        };
        return release;
      };
      const overviewRefresh = () =>
        retryPage.waitForResponse(`${BASE_URL}/api/overview`);
      const skipThenEndDrill = async (skips: number, page = retryPage) => {
        await page.locator(".equation-display").waitFor();
        for (let i = 0; i < skips; i += 1) {
          await page.getByRole("button", { name: /Skip/i }).tap();
        }
        await page.getByRole("button", { name: /End Drill/i }).tap();
        await page.getByRole("heading", { name: "Session Debrief" }).waitFor();
      };

      await retryPage.goto(BASE_URL, { waitUntil: "networkidle" });
      await retryPage.getByRole("button", { name: "Start Drill" }).tap();
      await skipThenEndDrill(3);

      const saveBanner = retryPage.getByRole("alert").filter({ hasText: /not saved/i });
      const retryBtn = saveBanner.getByRole("button", { name: "Retry save" });
      await retryBtn.waitFor({ timeout: 5_000 });
      assert.equal(lostSaveStatus, 201);
      await assertNoHorizontalOverflow(retryPage, "iPhone Failed Save");
      await retryPage.screenshot({
        path: path.join(SHOTS_DIR, "iphone_09_failed_save.png"),
        fullPage: true,
      });

      const releaseRetry = holdNextSave();
      await retryBtn.tap();
      const savingBtn = saveBanner.getByRole("button", { name: "Saving…" });
      await savingBtn.waitFor({ timeout: 5_000 });
      assert.equal(await savingBtn.isDisabled(), true);
      await Promise.all([overviewRefresh(), releaseRetry()]);
      await saveBanner.waitFor({ state: "detached", timeout: 5_000 });
      await retryPage.getByText(/^Logged to /).waitFor();
      await assertNoHorizontalOverflow(retryPage, "iPhone Retried Save");

      assert.equal(savePosts.length, 2);
      assert.equal(savePosts[1], savePosts[0], "Retry must re-send the identical payload");
      const newSessions = (await listSessions()).filter((s) => !knownIds.has(s.id));
      assert.equal(newSessions.length, 1, "A retried save must store the drill once");
      assert.equal(newSessions[0].totalAttempts, 3);
      const retriedDetail = await getJson<{ attempts: AttemptRecord[] }>(
        `${BASE_URL}/api/sessions/${newSessions[0].id}`,
      );
      assert.equal(retriedDetail.attempts.length, 3);

      // A save that answers after the next drill has finished must not replace that drill's debrief
      await retryPage.getByRole("button", { name: "Run Again" }).tap();
      const releaseLateSave = holdNextSave();
      await skipThenEndDrill(2);
      await retryPage.getByRole("button", { name: "Run Again" }).tap();
      await Promise.all([overviewRefresh(), skipThenEndDrill(1)]);
      const oneIssue = retryPage.getByRole("heading", {
        name: "Mistakes & Slow Solves (1)",
      });
      await oneIssue.waitFor();
      await Promise.all([overviewRefresh(), releaseLateSave()]);
      assert.equal(
        await oneIssue.isVisible(),
        true,
        "A late save response must not replace the newer drill's debrief",
      );

      // A save that fails after the next drill is saved leaves that debrief alone, and can still be retried
      const countBeforeLateFailure = (await listSessions()).length;
      await retryPage.getByRole("button", { name: "Run Again" }).tap();
      const failLateSave = holdNextSave("abort");
      await skipThenEndDrill(2);
      await retryPage.getByRole("button", { name: "Run Again" }).tap();
      await Promise.all([overviewRefresh(), skipThenEndDrill(1)]);
      await oneIssue.waitFor();
      failLateSave();
      await saveBanner.getByText(/A finished drill was not saved/).waitFor();
      assert.equal(await saveBanner.count(), 1, "The newer drill is saved and must not say otherwise");
      await retryPage.getByText(/^Logged to /).waitFor();
      assert.equal(await oneIssue.isVisible(), true);
      await assertNoHorizontalOverflow(retryPage, "iPhone Late Failed Save");
      await Promise.all([overviewRefresh(), retryBtn.tap()]);
      await saveBanner.waitFor({ state: "detached", timeout: 5_000 });
      const afterLateRetry = await listSessions();
      assert.equal(afterLateRetry.length, countBeforeLateFailure + 2);
      assert.deepEqual(
        afterLateRetry.slice(0, 2).map((s) => s.totalAttempts).sort(),
        [1, 2],
        "Both drills are stored, each with its own answers",
      );

      // Attempts from an older drill must not appear in a newer debrief whose own save fails
      await retryPage.getByRole("button", { name: "Run Again" }).tap();
      const releaseOlderSave = holdNextSave();
      await skipThenEndDrill(3);
      await retryPage.getByRole("button", { name: "Run Again" }).tap();
      await retryPage.locator(".equation-display").waitFor();
      await Promise.all([overviewRefresh(), releaseOlderSave()]);
      onSavePost = async (route) => {
        onSavePost = (next) => next.continue();
        await route.abort("connectionreset");
      };
      await skipThenEndDrill(1);
      await retryBtn.waitFor();
      assert.equal(await oneIssue.isVisible(), true);
      await Promise.all([overviewRefresh(), retryBtn.tap()]);
      await saveBanner.waitFor({ state: "detached", timeout: 5_000 });

      // A reset that fails after Settings is closed still says so, and never claims success
      const sessionsBeforeReset = (await listSessions()).length;
      let failReset = () => {};
      const resetReleased = new Promise<void>((resolve) => {
        failReset = resolve;
      });
      let resetRequests = 0;
      await retryPage.route("**/api/data", async (route) => {
        resetRequests += 1;
        await resetReleased;
        await route.fulfill({ status: 500, json: { error: "Storage is unavailable." } });
      });
      await retryPage.getByRole("button", { name: "Settings" }).tap();
      await retryPage.getByRole("tab", { name: "Data" }).tap();
      await retryPage.getByRole("button", { name: "Reset Training History" }).tap();
      await retryPage.getByRole("button", { name: "Confirm Wipe All Data" }).tap();
      const wipingBtn = retryPage.getByRole("button", { name: "Wiping…" });
      await wipingBtn.waitFor();
      await wipingBtn.tap({ force: true });
      await retryPage.keyboard.press("Escape");
      await retryPage.waitForFunction(() => !document.querySelector("dialog[open]"));
      failReset();
      await retryPage
        .getByRole("alert")
        .getByText("Reset did not finish: Storage is unavailable.")
        .waitFor();
      assert.equal(resetRequests, 1, "A second tap must not send a second reset");
      assert.equal(await retryPage.getByText("Training data reset.").count(), 0);
      assert.equal((await listSessions()).length, sessionsBeforeReset);

      // A question the server refuses says why and stays in the box, so it can be shortened
      await retryPage.locator("nav.app-nav").getByText("Coach").tap();
      const questionBox = retryPage.locator("#coach-question-input");
      const longQuestion = "Why? ".repeat(1000).trim();
      await questionBox.fill(longQuestion);
      await questionBox.press("Enter");
      await retryPage
        .getByRole("alert")
        .getByText("question must be at most 4,000 characters long.")
        .waitFor();
      assert.equal(await questionBox.inputValue(), longQuestion);
      await assertNoHorizontalOverflow(retryPage, "iPhone refused coach question");

      await retryCtx.close();

      // =====================================================================
      // 4. Backup round trip (390x844): export, wipe, restore through Settings
      // =====================================================================
      console.log("==> Verifying restore from a backup (390x844)...");
      const restoreCtx = await browser.newContext(IPHONE_CONTEXT);
      const restorePage = await restoreCtx.newPage();
      restorePage.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push(`[Restore] ${m.text()}`);
      });
      restorePage.on("pageerror", (e) => pageErrors.push(`[Restore] ${e.message}`));
      restorePage.on("response", (r) => {
        if (r.status() >= 500) server5xx.push(`[Restore] ${r.status()} ${r.url()}`);
      });
      const exportText = async () => (await fetch(`${BASE_URL}/api/export`)).text();
      const listsIn = (json: string) => {
        const lists = readBackup(json).lists;
        lists.spacedCards.sort((a, b) => a.key.localeCompare(b.key));
        return lists;
      };
      const backupText = await exportText();
      const everything = listsIn(backupText);
      for (const [list, records] of Object.entries(everything)) {
        assert.ok(records.length > 0, `The E2E run should have stored some ${list}`);
      }
      const wiped = await fetch(`${BASE_URL}/api/data`, { method: "DELETE" });
      assert.equal(wiped.status, 200);

      const openDataTab = async () => {
        await restorePage.getByRole("button", { name: "Settings", exact: true }).tap();
        await restorePage.getByRole("tab", { name: "Data" }).tap();
      };
      const chooseBackup = (name: string, content: string) =>
        restorePage.locator('input[type="file"]').setInputFiles({
          name,
          mimeType: "application/json",
          buffer: Buffer.from(content),
        });
      await restorePage.goto(BASE_URL, { waitUntil: "networkidle" });
      await openDataTab();
      await chooseBackup("half.json", backupText.slice(0, -100));
      await restorePage.getByRole("alert").getByText(/Backup not opened: .*cut short/).waitFor();

      await chooseBackup("deskmath-export.json", backupText);
      const chosenBackup = restorePage.getByRole("group", { name: "Chosen backup" });
      await chosenBackup.getByText(`${everything.sessions.length} drills`).waitFor();
      assert.equal(await restorePage.getByText(/Backup not opened/).count(), 0);
      await assertNoHorizontalOverflow(restorePage, "iPhone Restore");
      await restorePage.screenshot({ path: path.join(SHOTS_DIR, "iphone_10_restore.png") });
      await chosenBackup.getByRole("button", { name: "Restore" }).tap();
      const total = Object.values(everything).reduce((sum, list) => sum + list.length, 0);
      await restorePage
        .getByRole("status")
        .getByText(`Backup restored: ${total.toLocaleString("en-US")} records added, 0 were already here.`)
        .waitFor();
      assert.equal(await restorePage.locator("dialog[open]").count(), 0);
      assert.deepEqual(listsIn(await exportText()), everything);

      // Restoring the same file again changes nothing
      await openDataTab();
      await chooseBackup("deskmath-export.json", backupText);
      await chosenBackup.getByRole("button", { name: "Restore" }).tap();
      await restorePage.getByRole("status").getByText(/: 0 records added/).waitFor();
      assert.deepEqual(listsIn(await exportText()), everything);
      await restoreCtx.close();

      // =====================================================================
      // 5. Only what changed is loaded again (390x844)
      // =====================================================================
      console.log("==> Verifying what is loaded again after a drill and a review (390x844)...");
      const reloadCtx = await browser.newContext(IPHONE_CONTEXT);
      const reloadPage = await reloadCtx.newPage();
      reloadPage.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push(`[Reload] ${m.text()}`);
      });
      reloadPage.on("pageerror", (e) => pageErrors.push(`[Reload] ${e.message}`));
      let loads: string[] = [];
      const sentTargets: number[] = [];
      reloadPage.on("request", (r) => {
        const { pathname } = new URL(r.url());
        if (r.method() === "GET" && pathname.startsWith("/api/")) loads.push(pathname);
        if (r.method() === "POST" && pathname === "/api/sessions") {
          sentTargets.push((r.postDataJSON() as { targetMs: number }).targetMs);
        }
      });

      await reloadPage.goto(BASE_URL, { waitUntil: "networkidle" });
      await reloadPage.getByRole("button", { name: /Zetamac 120s Sprint/ }).tap();
      await reloadPage.getByRole("button", { name: "Start Drill" }).tap();
      loads = [];
      const statsLoaded = reloadPage.waitForResponse(`${BASE_URL}/api/overview`);
      await skipThenEndDrill(2, reloadPage);
      await statsLoaded;
      await reloadPage.getByText(/^Logged to /).waitFor();
      assert.deepEqual(loads.sort(), ["/api/overview", "/api/sr-deck"]);

      const statsLoadedAgain = reloadPage.waitForResponse(`${BASE_URL}/api/overview`);
      await reloadPage.getByRole("button", { name: "Run Again" }).tap();
      await skipThenEndDrill(1, reloadPage);
      await statsLoadedAgain;
      assert.deepEqual(sentTargets, [2200, 2200], "Saving a drill must not change its pace target");

      // Reviewing a mistake changes the badge once, even after a double tap, and loads no history
      const badge = reloadPage.locator("nav.app-nav .nav-badge");
      const badgeShows = (count: number) => badge.getByText(String(count), { exact: true }).waitFor();
      // The reply to the last save may not be on screen yet, so wait for the server's count.
      const { unreviewedIssuesCount: unreviewed } = await getJson<OverviewStats>(
        `${BASE_URL}/api/overview`,
      );
      await badgeShows(unreviewed);
      await reloadPage.locator("nav.app-nav").getByText("Mistakes").tap();
      await reloadPage.getByRole("button", { name: "Mark Reviewed" }).waitFor();
      loads = [];
      const held: Array<() => Promise<void>> = [];
      await reloadPage.route("**/api/attempts/*", (route) => {
        held.push(() => route.continue());
      });
      await reloadPage.getByRole("button", { name: "Mark Reviewed" }).tap();
      await reloadPage.getByRole("button", { name: "Mark Reviewed" }).tap();
      assert.equal(held.length, 2);
      for (const release of held) {
        const answered = reloadPage.waitForResponse((r) => r.request().method() === "PATCH");
        await release();
        await answered;
      }
      await reloadPage.unroute("**/api/attempts/*");
      await badgeShows(unreviewed - 1);
      await reloadPage.locator("#mistake-note").fill("Round first");
      const noteSaved = reloadPage.waitForResponse((r) => r.request().method() === "PATCH");
      await reloadPage.locator("#mistake-note").press("Enter");
      await noteSaved;
      assert.equal(await badge.textContent(), String(unreviewed - 1), "It was reviewed already");
      assert.deepEqual(loads, []);
      await reloadPage.reload();
      await badgeShows(unreviewed - 1);
      await reloadCtx.close();

      // =====================================================================
      // 6. Private instance: a second server that requires sign-in
      // =====================================================================
      console.log("==> Verifying the sign-in screen of a locked instance...");
      await verifyLockedInstance(browser, { consoleErrors, pageErrors, server5xx });
    } finally {
      await browser.close();
    }

    assert.equal(
      consoleErrors.length,
      0,
      `Console errors: ${consoleErrors.join("; ")}`,
    );
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join("; ")}`);
    assert.equal(server5xx.length, 0, `Server 5xx: ${server5xx.join("; ")}`);

    console.log(
      "DUAL-VIEWPORT E2E PASSED (iPhone 390x844 + PC 1280x800): 0 horizontal overflow, 0 console/page/5xx errors!",
    );
  } finally {
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
