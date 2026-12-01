// node tools/play.mjs <stageIndex> <outPrefix> [script JSON]
// script: [["key","ArrowUp",ms] | ["wait",ms] | ["shot",name] | ["eval","js"]]
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
await new Promise(r => srv.listen(0, r));
const [stage = '0', out = '/tmp/play', scriptJ = '[]', query = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) console.log('[console]', m.type(), m.text()); });
page.on('pageerror', e => console.log('[pageerror]', e.message, e.stack));
await page.goto(`http://localhost:${srv.address().port}/index.html?${query}`);
await page.waitForTimeout(800);
const t0 = Date.now();
await page.evaluate((i) => window.__startStage(+i), stage);
await page.waitForFunction(() => document.getElementById('brief-screen') && !document.getElementById('brief-screen').classList.contains('hidden'), null, { timeout: 120000 });
console.log('loaded in', Date.now() - t0, 'ms');
await page.evaluate(() => window.__begin());
for (const step of JSON.parse(scriptJ)) {
  if (step[0] === 'key') { await page.keyboard.down(step[1]); await page.waitForTimeout(step[2]); await page.keyboard.up(step[1]); }
  else if (step[0] === 'down') await page.keyboard.down(step[1]);
  else if (step[0] === 'up') await page.keyboard.up(step[1]);
  else if (step[0] === 'press') await page.keyboard.press(step[1]);
  else if (step[0] === 'wait') await page.waitForTimeout(step[1]);
  else if (step[0] === 'shot') await page.screenshot({ path: `${out}-${step[1]}.png` });
  else if (step[0] === 'eval') console.log('eval:', JSON.stringify(await page.evaluate(step[1])));
}
await browser.close(); srv.close();
