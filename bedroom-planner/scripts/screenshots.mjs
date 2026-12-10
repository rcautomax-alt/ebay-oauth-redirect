/**
 * Visual verification: launches the app in headless Chromium and saves
 * screenshots from multiple viewing angles to ./screenshots.
 * Requires Playwright (npm i -D playwright && npx playwright install chromium).
 * Usage: npm start  (in another terminal)  →  npm run screenshots
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // works with a local or global install
import fs from 'node:fs';

const url = process.env.URL || 'http://localhost:8080/';
const out = process.env.OUT || new URL('../screenshots/', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function shoot(page, name) {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('saved', name);
}

const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__planner?.analysis);
await shoot(page, '01-plan');

await page.click('[data-tab="space"]');
await shoot(page, '02-plan-space-tab');

await page.click('[data-view="orbit"]');
for (const v of ['southwest', 'northeast', 'overhead', 'fromEntry', 'fromWindow']) {
  await page.evaluate((v) => window.__planner.scene.setOrbitView(v), v);
  await shoot(page, `03-orbit-${v}`);
}
await page.selectOption('#wallMode', 'low');
await page.evaluate(() => window.__planner.scene.setOrbitView('southwest'));
await shoot(page, '04-orbit-lowwalls');
await page.selectOption('#wallMode', 'cutaway');

await page.click('[data-view="iso"]');
await shoot(page, '05-iso');

await page.click('[data-view="walk"]');
await page.evaluate(() => Object.assign(window.__planner.scene.walk, { x: 106, y: 200, yaw: 0.35, pitch: -0.12 }));
await shoot(page, '06-walk-from-entry');
await page.evaluate(() => Object.assign(window.__planner.scene.walk, { x: 100, y: 30, yaw: 2.6, pitch: -0.2 }));
await shoot(page, '07-walk-toward-desk');
await page.evaluate(() => Object.assign(window.__planner.scene.walk, { x: 40, y: 140, yaw: -1.2, pitch: -0.1 }));
await shoot(page, '08-walk-toward-tv');

// wait for optimizer
await page.click('[data-view="plan"]');
await page.click('[data-tab="layouts"]');
await page.waitForFunction(() => window.__planner.suggestions.length >= 3, null, { timeout: 60000 });
await shoot(page, '09-layouts');
const n = await page.evaluate(() => window.__planner.suggestions.length);
for (let i = 1; i < Math.min(n, 4); i++) {
  await page.click(`[data-action="applySuggestion"][data-idx="${i}"]`);
  await shoot(page, `10-suggestion-${i}`);
}

// phone
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
phone.on('pageerror', (e) => errors.push(String(e)));
await phone.goto(url);
await phone.waitForFunction(() => window.__planner?.analysis);
await shoot(phone, '11-iphone-plan');
await phone.click('[data-view="orbit"]');
await shoot(phone, '12-iphone-3d');

await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'No console errors.');
process.exit(errors.length ? 1 : 0);
