// Every page, at four widths, in both themes and languages, filled with data. Run `npm run build` first.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';
import { seed } from './seed.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const shots = new URL('./shots/', import.meta.url).pathname;
mkdirSync(shots, { recursive: true });
const PAGES = ['home', 'calendar', 'tasks', 'focus', 'stats', 'tracker', 'habits', 'goals', 'notes', 'timeline', 'reflection', 'dates', 'preferences', 'search', 'inbox'];
const server = await preview({ preview: { port: 4198 } }), url = 'http://localhost:4198/', browser = await chromium.launch(), bad = [];
await Promise.all([[320, 'light', 'bn'], [390, 'light', 'en'], [390, 'dark', 'bn'], [768, 'light', 'en'], [1280, 'dark', 'en'], [1280, 'light', 'en']].map(async ([w, theme, language]) => {
  const name = `${w}-${theme}-${language}`, ctx = await browser.newContext({ viewport: { width: w, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await ctx.newPage();
  p.on('pageerror', (e) => bad.push(`${name}: ${e}`)); p.on('console', (m) => m.type() === 'error' && bad.push(`${name}: ${m.text()}`));
  await p.goto(url + '#preferences'); await p.getByRole('button', { name: 'Skip' }).click(); await p.waitForTimeout(400);
  await p.getByTestId('restore').setInputFiles({ name: 'seed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(seed({ theme, language }))) });
  await p.getByRole('radio', { name: /Replace everything/ }).click(); await p.locator('.sheet-foot button').click(); await p.locator('.ask .btn.danger').click(); await p.waitForFunction((l) => document.documentElement.lang === l, language); await p.waitForTimeout(400); await p.reload(); await p.locator('main').waitFor();
  for (const x of PAGES) {
    await p.evaluate((h) => { location.hash = h; }, x); await p.waitForTimeout(120); await p.evaluate(() => scrollTo(0, 0));
    const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('main button, nav.tabs button')].filter((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && (q.height < 26 || q.width < 24); }).length, blank: !document.querySelector('main')?.innerText.trim() }));
    if (r.over > 0) bad.push(`${name} ${x}: ${r.over}px too wide`); if (r.small) bad.push(`${name} ${x}: ${r.small} tiny buttons`); if (r.blank) bad.push(`${name} ${x}: blank`);
    await p.screenshot({ path: `${shots}${name}-${x}.png`, fullPage: true });
  }
}));
console.log(bad.length ? [...new Set(bad)].join('\n') : 'All pages fit in every size, theme and language');
await browser.close(); await server.close(); process.exit(bad.length ? 1 : 0);
