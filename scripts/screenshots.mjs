/*
 * Generate README screenshots with headless Chromium (Playwright).
 *
 * Drives the running preview server: for each scenario it picks a truck, a
 * load and an engine, runs the genetic algorithm until it auto-stops (or a
 * time cap), then captures either the whole UI or just the truck canvas.
 *
 * Usage:  node scripts/screenshots.mjs [baseURL]
 */
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] || "http://localhost:5173/";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "docs");
mkdirSync(OUT, { recursive: true });

const scenarios = [
  { name: "overview", truck: "trailer", load: "pallets", engine: "genetic", full: true },
  { name: "mixed", truck: "trailer", load: "mixed", engine: "genetic", full: false },
  { name: "large", truck: "trailer", load: "large", engine: "genetic", full: false },
  { name: "solo", truck: "solo", load: "pallets", engine: "genetic", full: false },
];

const CAP_MS = 25000;

const statusText = (page) =>
  page.evaluate(() => document.getElementById("status")?.textContent || "");

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 760 },
  deviceScaleFactor: 2,
});

for (const s of scenarios) {
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(
    () => /Připraveno/.test(document.getElementById("status")?.textContent || ""),
  );

  // truck + engine first, then load (selecting a scenario resets the bed)
  await page.selectOption("#truck-select", s.truck);
  await page.selectOption("#engine-select", s.engine);
  await page.selectOption("#scenario-select", s.load);

  await page.click("#start");
  await page
    .waitForFunction(
      () => /Hotovo/.test(document.getElementById("status")?.textContent || ""),
      { timeout: CAP_MS },
    )
    .catch(() => {});
  await page.waitForTimeout(400); // let the final frame paint

  const file = join(OUT, `${s.name}.png`);
  if (s.full) {
    await page.screenshot({ path: file });
  } else {
    await page.locator("#truck").screenshot({ path: file });
  }
  console.log(`${s.name.padEnd(10)} ${s.truck.padEnd(10)} ${s.load.padEnd(8)} ${await statusText(page)}`);
}

await browser.close();
console.log(`\nScreenshots written to ${OUT}`);
