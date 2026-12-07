/**
 * Smoke test alur utama.
 * ======================
 * Menjalankan pemeriksaan cepat setelah refactor: token CSS bersih, lalu alur
 * jelajah, detail, insight, tentang, filter, pencarian, dan panel bawah di
 * Chrome headless (desktop 1440×900 dan seluler 390×844).
 *
 *   npm run smoke
 *
 * Server dev dinyalakan otomatis bila belum berjalan, dan dimatikan lagi setelah
 * selesai. Variabel lingkungan: APP_URL, CHROME_PATH.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_URL = (process.env.APP_URL || "http://127.0.0.1:5173/").replace(/\/?$/, "/");
const CHROME_PATH =
  process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const checks = [];
const problems = [];
let server = null;
let browser = null;

const check = (name, ok, detail = "") => checks.push({ name, ok: Boolean(ok), detail });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ping(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await ping(APP_URL)) return null;

  const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
  if (!existsSync(viteBin)) throw new Error("Vite belum terpasang. Jalankan npm install.");

  const port = new URL(APP_URL).port || "5173";
  const child = spawn(
    process.execPath,
    [viteBin, "--host", "127.0.0.1", "--port", port, "--strictPort"],
    { cwd: root, stdio: "ignore" }
  );

  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (await ping(APP_URL)) return child;
    await wait(400);
  }

  child.kill();
  throw new Error(`Server dev tidak siap di ${APP_URL}`);
}

async function runTokenLint() {
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, "tools", "check-tokens.mjs")], {
      cwd: root,
      stdio: "inherit",
    });
    child.on("exit", (value) => resolve(value ?? 1));
  });
  check("token CSS bersih", code === 0);
}

async function watch(page) {
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
}

async function desktop() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "id-ID",
  });
  const page = await context.newPage();
  await watch(page);

  await page.goto(APP_URL, { waitUntil: "networkidle" });
  await page.waitForSelector("#homePills .home__pill", { timeout: 15000 });
  await page.waitForTimeout(800);

  check("view awal home", (await page.evaluate(() => document.body.dataset.view)) === "home");
  check("kanvas 3D home tampil", (await page.locator("#homeCanvas").count()) === 1);
  check("6 chip kategori home", (await page.locator("#homePills .home__pill").count()) === 6);

  await page.click('#homePills .home__pill[data-cat="kuliner"]');
  await page.waitForTimeout(300);
  check(
    "tautan jelajah bawa kategori",
    (await page.getAttribute("#homeExploreBtn", "href")) === "?view=explore&kat=kuliner"
  );

  await page.click("#homeReliefBtn");
  await page.waitForTimeout(200);
  check("tombol ratakan berubah", (await page.textContent("#homeReliefBtn")).trim() === "Timbulkan");

  check("kontrol zoom home tampil", (await page.locator("#homeZoomIn, #homeZoomOut").count()) === 2);
  await page.click("#homePanBtn");
  await page.waitForTimeout(150);
  check(
    "mode geser aktif",
    (await page.getAttribute("#homePanBtn", "aria-pressed")) === "true"
  );
  await page.click("#homePanBtn");
  await page.click("#homeVfxBtn");
  await page.waitForTimeout(150);
  check(
    "tombol jeda VFX bekerja",
    (await page.getAttribute("#homeVfxBtn", "aria-label")) === "Aktifkan efek visual"
  );
  await page.click("#homeVfxBtn");

  await page.click("#homeExploreBtn");
  await page.waitForSelector("#resultList .card", { timeout: 15000 });
  await page.waitForTimeout(700);

  check("pindah ke explore bawa kuliner", (await page.locator("#resultList .card").count()) === 14);
  check("view explore aktif", (await page.evaluate(() => document.body.dataset.view)) === "explore");

  await page.click('[data-kategori="semua"]');
  await page.waitForTimeout(500);
  check("30 kartu tampil", (await page.locator("#resultList .card").count()) === 30);

  await page.click("#resultList .card");
  await page.waitForSelector("#detail.is-open", { timeout: 5000 });
  check("detail terbuka", await page.locator("#detail.is-open").isVisible());
  check("url memuat usaha", (await page.evaluate(() => location.search)).includes("usaha="));

  await page.click("#detail [data-close]");
  await page.waitForTimeout(500);
  check(
    "detail tertutup",
    await page.evaluate(() => !document.querySelector("#detail").classList.contains("is-open"))
  );

  await page.click('[data-nav="insight"]');
  await page.waitForSelector("#insight .choropleth__area", { timeout: 8000 });
  await page.waitForTimeout(500);
  check("view insight", (await page.evaluate(() => document.body.dataset.view)) === "insight");
  check("judul insight", (await page.title()).startsWith("Insight"));
  check("choropleth tergambar", (await page.locator("#insight .choropleth__area").count()) > 0);

  await page.click('[data-nav="tentang"]');
  await page.waitForSelector("#tentang .about-hero", { timeout: 8000 });
  check("view tentang", (await page.evaluate(() => document.body.dataset.view)) === "tentang");

  await page.click('[data-nav="explore"]');
  await page.waitForTimeout(700);
  await page.click('[data-kategori="kuliner"]');
  await page.waitForTimeout(500);
  check("filter kuliner 14 usaha", (await page.locator("#resultList .card").count()) === 14);
  check("peta terpasang", (await page.locator("#map .ol-viewport").count()) === 1);

  await page.fill("#searchInput", "burger");
  await page.waitForTimeout(500);
  check("pencarian menyaring", (await page.locator("#resultList .card").count()) >= 1);

  await page.click('[data-nav="home"]');
  await page.waitForTimeout(600);
  check("kembali ke home", (await page.evaluate(() => document.body.dataset.view)) === "home");

  await context.close();
}

async function mobile() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "id-ID",
  });
  const page = await context.newPage();
  await watch(page);

  await page.goto(APP_URL, { waitUntil: "networkidle" });
  await page.waitForSelector("#homePills .home__pill", { timeout: 15000 });
  await page.waitForTimeout(500);
  check(
    "home mobile stack aktif",
    await page.evaluate(() => document.querySelector("#home").classList.contains("is-stack"))
  );

  await page.click('[data-nav="explore"]');
  await page.waitForSelector("#resultList .card", { timeout: 15000 });
  await page.waitForTimeout(700);

  const before = await page.evaluate(() => document.querySelector("#panel").className);
  await page.click("#sheetHandle");
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => document.querySelector("#panel").className);
  check("panel bawah berpindah", before !== after, `${before} → ${after}`);
  check(
    "offset peta terpasang",
    (
      await page.evaluate(() =>
        document.querySelector("#mapShell").style.getPropertyValue("--sheet-offset")
      )
    ).includes("px")
  );

  await page.click("#resultList .card");
  await page.waitForSelector("#detail.is-open", { timeout: 5000 });
  check("detail mobile terbuka", await page.locator("#detail.is-open").isVisible());

  await context.close();
}

async function main() {
  await runTokenLint();

  server = await ensureServer();

  const launchOptions = { headless: true };
  if (existsSync(CHROME_PATH)) launchOptions.executablePath = CHROME_PATH;
  browser = await chromium.launch(launchOptions);

  await desktop();
  await mobile();
}

try {
  await main();
} catch (error) {
  problems.push(`fatal: ${error.message}`);
} finally {
  await browser?.close().catch(() => {});
  server?.kill();
}

const failed = checks.filter((item) => !item.ok);
for (const item of checks) {
  console.log(`${item.ok ? "✓" : "✗"} ${item.name}${item.detail ? `  (${item.detail})` : ""}`);
}

if (problems.length) {
  console.log("\nMasalah:");
  for (const problem of [...new Set(problems)]) console.log(`  - ${problem}`);
}

console.log(
  `\n${checks.length - failed.length}/${checks.length} pemeriksaan lolos` +
    (failed.length ? `, ${failed.length} gagal` : "") +
    (problems.length ? `, ${new Set(problems).size} masalah konsol` : "")
);

process.exitCode = failed.length || problems.length ? 1 : 0;
