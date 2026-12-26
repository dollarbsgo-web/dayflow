// Drives the built app the way a person does. Run `npm run build` first.
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const shots = new URL('./shots/', import.meta.url).pathname;
mkdirSync(shots, { recursive: true });
const server = await preview({ preview: { port: 4199 } }), URL0 = 'http://localhost:4199/';
const browser = await chromium.launch();
const errors = [];
let n = 0, failed = 0;
// Two people's worth of independent flows, each in its own browser session, at the same time.
async function session(run) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, reducedMotion: 'reduce' }), p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  await run(helpers(p), p, ctx);
}
const ok = (name, v) => { n++; if (!v) failed++; console.log(v ? '  ok ' : 'FAIL ', name); };
function helpers(p) {
p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const btn = (name, root = p) => root.getByRole('button', { name, exact: true }), sheet = () => p.getByRole('dialog').last();
const nav = (x) => p.locator('nav.tabs').getByRole('button', { name: x, exact: true }).click(), has = (t) => p.getByText(t, { exact: true }).first().waitFor({ timeout: 4000 }).then(() => true, () => false);
const gone = async () => { await p.waitForTimeout(350); return (await p.getByRole('dialog').count()) === 0; };
const step = async (name, f) => { try { await f(); } catch (e) { failed++; console.log('FAIL ', name, String(e).split('\n').slice(0, 4).join(' | ')); await p.screenshot({ path: shots + 'fail-' + name + '.png' }); while (await p.getByRole('dialog').count()) { await p.reload(); await p.waitForTimeout(500); } } };

return { btn, sheet, nav, has, gone, step };
}
await Promise.all([
session(async ({ btn, sheet, nav, has, gone, step }, p, ctx) => {
await p.goto(URL0);
await step('welcome', async () => { ok('opens on the dashboard with a skippable welcome', await has('Welcome to DAYFLOW')); await p.screenshot({ path: shots + 'welcome.png' }); await p.getByLabel('What should we call you? (optional)').fill('Vannesa'); await btn('Get started').click(); ok('welcome closes', await gone()); ok('name shown', await p.locator('.who b').innerText().then((x) => x.includes('Vannesa'))); });
await step('task', async () => {
  await btn('Create Your First Task').click(); await btn('Create task').click(); ok('empty title is refused', await has('Give the task a title'));
  await sheet().getByLabel('Title').fill('Design review'); await sheet().getByLabel('Start time').fill('23:00'); await sheet().getByLabel('End time').fill('22:00'); ok('bad times are refused', await has('The end must be after the start')); await sheet().getByLabel('End time').fill('23:30');
  await sheet().getByLabel('Add a subtask').fill('Collect notes'); await btn('Create task').dblclick(); await gone(); ok('double tap saves one task', (await p.getByText('Design review', { exact: true }).count()) >= 1 && (await p.locator('.home .row-card').count()) === 1);
  await p.getByRole('checkbox', { name: 'Complete: Design review' }).click(); await p.waitForTimeout(200); ok('completion moves the ring', await has('100%')); await btn('Undo').click(); await p.waitForTimeout(200); ok('undo reopens', await has('0%'));
  await p.locator('.home .row-card .row-main').click(); await sheet().getByRole('checkbox', { name: 'Collect notes' }).click(); ok('subtask percentage', await sheet().getByText('100% done').waitFor().then(() => 1)); await p.screenshot({ path: shots + 'task.png' });
  await btn('Edit', sheet()).click(); await p.waitForTimeout(150); await sheet().getByLabel('Title').fill('Half typed'); await p.keyboard.press('Escape'); ok('unsaved changes ask first', await has('Discard changes?')); await btn('Discard').click(); await p.waitForTimeout(300); ok('still on details', await sheet().getByRole('heading', { name: 'Design review' }).count());
  await p.goBack(); ok('phone back closes the sheet, not the app', (await gone()) && p.url().startsWith(URL0));
});
await step('draft', async () => { await p.locator('.capture-bar').click(); await sheet().getByLabel('Your thought').fill('Buy flowers'); await p.reload(); await p.locator('.capture-bar').click(); ok('draft survives a reload', (await sheet().getByLabel('Your thought').inputValue()) === 'Buy flowers'); await btn('Save', sheet()).click(); await gone(); ok('capture adds a task', await has('Buy flowers')); });
await step('repeat', async () => {
  await nav('Tasks'); await btn('New task').first().click(); await sheet().getByLabel('Title').fill('Stand-up'); await sheet().getByLabel('Repeat').selectOption('daily'); await btn('Create task').click(); await gone();
  await p.getByRole('checkbox', { name: 'Complete: Stand-up' }).click(); await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Upcoming/ }).click(); ok('tomorrow stays open', await p.locator('.row-card:has-text("Stand-up")').getByText('Tomorrow').count());
  await p.getByRole('button', { name: 'Edit: Stand-up' }).click(); ok('asks one or all', await has('The whole series')); await btn('Cancel').click(); await gone();
  await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^All/ }).click(); await p.getByRole('searchbox').fill('zzz'); ok('filter with no match', await has('No matching tasks')); await btn('Clear filters').first().click();
});
await step('event', async () => {
  await nav('Calendar'); await btn('Add').click(); await sheet().getByRole('button', { name: /^Event/ }).click(); await p.waitForTimeout(300); await sheet().getByLabel('Title').fill('Dinner'); await sheet().getByLabel('Start time').fill('22:45'); await sheet().getByLabel('End time').fill('23:45'); ok('overlap warning', await sheet().getByText(/Overlaps with Design review/).waitFor().then(() => 1)); await btn('Create event').click(); await gone(); ok('event listed on its day', await has('Dinner'));
  await btn('Week').click(); await p.waitForTimeout(200); ok('week shows it', await p.locator('.tg .blk', { hasText: 'Dinner' }).count()); await btn('Agenda').click(); ok('agenda shows it', await has('Dinner')); await btn('Month').click();
  const m = await p.locator('.cal-title strong').innerText(); await btn('Next').click(); ok('month moves', m !== (await p.locator('.cal-title strong').innerText())); await btn('Today').click();
});
await step('timer', async () => {
  await nav('Home'); await p.locator('.home .row-card .row-main', { hasText: 'Design review' }).click(); await btn('Start timer').click(); await gone(); ok('timer opens for the task', await has('Tracking')); await p.waitForTimeout(2100); await btn('Pause').click(); await has('Paused'); const a = await p.locator('.big-time').innerText(); await p.reload(); await p.locator('.big-time').waitFor(); ok('paused time survives a reload', a === (await p.locator('.big-time').innerText()) && a !== '00:00');
  await btn('Resume').click(); await nav('Home'); ok('live bar on other pages', await p.locator('.live').count()); await p.locator('.live button').first().click(); await btn('Stop and save').click(); ok('session saved', await p.locator('.panel li', { hasText: 'Design review' }).waitFor().then(() => 1));
  await btn('Add manually').click(); await sheet().getByLabel('Activity').fill('Reading'); await sheet().getByLabel('Start time').fill('10:00'); await sheet().getByLabel('End time').fill('09:00'); ok('manual entry checks times', await sheet().locator('.err').first().innerText().then((x) => x.includes('next day'))); await sheet().getByLabel('Date').fill('2026-01-05'); await sheet().getByLabel('End time').fill('11:30'); await btn('Save time').click(); ok('manual session saved', await gone());
});
await step('focus', async () => {
  await nav('Focus'); await btn('Start Focus').click(); await p.waitForTimeout(1200); ok('counts down', (await p.locator('.big-time').innerText()) < '25:00');
  await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('dayflow'); q.onsuccess = () => { const s = q.result.transaction('kv', 'readwrite').objectStore('kv'); s.get('focus').onsuccess = (e) => { const f = e.target.result; f.value.startedAt -= 26 * 60000; f.value.segments[0].s -= 26 * 60000; s.put(f).onsuccess = () => { q.result.close(); r(); }; }; }; }));
  await p.reload(); ok('finishes a session that ran out while closed', await has('Session complete')); await p.screenshot({ path: shots + 'focusdone.png' }); await btn('Not now').click(); await gone(); ok('focus total updated', await has('25m'));
});
await step('stats', async () => { await nav('Stats'); ok('task total is real', (await p.locator('.hero-num').innerText()) === '1'); await btn('Focus').first().click(); await p.waitForTimeout(200); ok('focus total is real', (await p.locator('.hero-num').innerText()) === '25m'); const d = p.waitForEvent('download'); await btn('Export report (PDF)').click(); const f = await (await d).path(); ok('PDF report', readFileSync(f).subarray(0, 5).toString() === '%PDF-'); writeFileSync(shots + 'report.pdf', readFileSync(f)); });
await step('timeline', async () => { await nav('Home'); await p.locator('.mods').getByRole('button', { name: 'Timeline' }).click(); ok('planned and actual together', (await p.locator('.tl .planned').count()) >= 2 && (await p.locator('.tl .actual').count()) >= 3); await p.screenshot({ path: shots + 'timeline.png', fullPage: true }); });
let file;
await step('settings', async () => {
  await p.goto(URL0 + '#preferences'); await p.locator('.settings').waitFor(); const d = p.waitForEvent('download'); await btn(/^Create Backup/).click(); file = shots + 'backup.json'; await (await d).saveAs(file); ok('backup has the records', JSON.parse(readFileSync(file)).data.tasks.length === 3);
  await btn('Dark').click(); await p.getByLabel('Language').selectOption('bn'); await p.waitForTimeout(200); await p.reload(); await p.locator('.settings').waitFor(); ok('theme and language persist', (await p.evaluate(() => document.documentElement.dataset.mode + document.documentElement.lang)) === 'darkbn'); await p.screenshot({ path: shots + 'settings-bn.png', fullPage: true }); await p.locator('select').first().selectOption('en');
  await btn('Reset Application').click(); ok('reset is locked until confirmed', await btn('Delete everything').isDisabled()); await p.getByLabel('Type RESET to confirm').fill('RESET'); await btn('Delete everything').click(); await p.waitForTimeout(400); await p.reload(); await p.waitForTimeout(500); if (await p.getByRole('dialog').count()) { await btn('Skip').click(); await gone(); } await nav('Tasks'); ok('reset empties everything', await has('Create Your First Task'));
  await p.goto(URL0 + '#preferences'); await p.locator('.settings').waitFor(); await p.getByTestId('restore').setInputFiles(file); await btn(/^Add \d+ records$/).click(); await gone(); await nav('Tasks'); await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^All/ }).click(); ok('restore brings tasks back', await has('Design review')); await p.goto(URL0 + '#preferences'); await p.locator('.settings').waitFor(); await p.getByTestId('restore').setInputFiles(file); ok('restoring twice adds nothing', await btn('Nothing new to add').isDisabled()); await btn('Close').click(); await gone();
  await p.getByTestId('restore').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); ok('a wrong file is refused', await has('This file is not a DAYFLOW backup'));
});
await step('offline', async () => { await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await ctx.setOffline(true); await p.goto(URL0 + '#home'); await p.reload(); ok('opens with no connection', await p.locator('.home').waitFor({ timeout: 5000 }).then(() => 1, () => 0)); await ctx.setOffline(false); });
}),
session(async ({ btn, sheet, nav, has, gone, step }, p) => {
await p.goto(URL0); await btn('Skip').click(); await gone();
await step('habit', async () => { await nav('Home'); await p.locator('.mods').getByRole('button', { name: 'Habits' }).click(); await p.locator('.ideas').getByRole('button', { name: 'Read Books' }).click(); await btn('Add Habit', sheet()).click(); await gone(); await btn('Complete: Read Books').click(); await p.waitForTimeout(200); ok('streak appears', await p.locator('.fire', { hasText: '1 day' }).count()); await btn('Undo: Read Books').click(); await p.waitForTimeout(200); ok('undo clears it', !(await p.locator('.fire').count())); await btn('Complete: Read Books').click(); await btn('Back').click(); ok('back returns home', await p.locator('.home').waitFor().then(() => 1)); });
await step('goal', async () => { await p.locator('.mods').getByRole('button', { name: 'Goals' }).click(); await btn('New goal').first().click(); await sheet().getByLabel('Title').fill('Read 10 books'); await btn('Create goal').click(); await gone(); await p.locator('.goal').click(); await sheet().getByLabel('Amount').fill('4'); await btn('Add progress').click(); await p.waitForTimeout(300); ok('goal progress', await sheet().locator('.ring', { hasText: '40%' }).count()); await p.screenshot({ path: shots + 'goal.png' }); await btn('Close').click(); await gone(); await btn('Back').click(); });
await step('note', async () => { await p.locator('.mods').getByRole('button', { name: 'Notes' }).click(); await btn('New note').first().click(); await sheet().getByLabel('Title').fill('Trip'); await sheet().locator('.rich').click(); await btn('Bold').click(); await p.keyboard.type('Pack bags'); await btn('Close').click(); await gone(); ok('note saved at once on close', await has('Pack bags')); await p.reload(); await p.locator('.note').click(); ok('formatting kept', /<(b|strong)>/.test(await sheet().locator('.rich').innerHTML())); await btn('Close').click(); await gone(); await btn('Back').click(); });
await step('reflect', async () => { await p.locator('.mods').getByRole('button', { name: 'Reflection' }).click(); await p.getByLabel('What went well today?').fill('Finished the app'); await btn('Back').click(); await p.locator('.mods').getByRole('button', { name: 'Reflection' }).click(); ok('reflection kept', (await p.getByLabel('What went well today?').inputValue()) === 'Finished the app'); await btn('Back').click(); });
await step('date', async () => { await p.locator('.mods').getByRole('button', { name: 'Countdowns' }).click(); await btn('Add a date').first().click(); await sheet().getByLabel('Title').fill('Exam day'); await sheet().getByLabel('Date', { exact: true }).fill('2030-01-01'); await btn('Save').click(); await gone(); ok('countdown shown', await p.locator('.count').first().innerText().then((x) => /day/.test(x))); await btn('Back').click(); });
await step('search', async () => { await p.locator('.mods').getByRole('button', { name: 'Search' }).click(); await p.getByRole('searchbox').fill('pack'); ok('finds note text', await p.locator('.daterow', { hasText: 'Trip' }).waitFor().then(() => 1)); await p.locator('.daterow').click(); ok('opens the right record', (await sheet().getByLabel('Title').inputValue()) === 'Trip'); await btn('Close').click(); await gone(); });

}),
]);
ok('no page errors', !errors.length); if (errors.length) console.log([...new Set(errors)].join('\n'));
console.log(`\n${n - failed}/${n} checks passed`);
await browser.close(); await server.close(); process.exit(failed ? 1 : 0);
