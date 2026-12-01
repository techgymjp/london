// Renders the procedural BGM (src/music.js) to audio/bgm-*.mp3 using headless Chromium + ffmpeg.
// usage: node tools/render-music.mjs
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import os from 'os';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
await new Promise(r => srv.listen(0, r));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${srv.address().port}/tools/preview.html?none`).catch(() => { });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bgm-'));
const names = await page.evaluate(async () => { const m = await import('/src/music.js'); return Object.keys(m.RENDERERS); });
for (const k of names) {
  const b64 = await page.evaluate(async (k) => {
    const m = await import('/src/music.js'); const b = await m.RENDERERS[k]();
    const ch = [b.getChannelData(0), b.getChannelData(1)], n = b.length, sr = b.sampleRate;
    const buf = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) buf.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); buf.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 2, true); buf.setUint32(24, sr, true); buf.setUint32(28, sr * 4, true); buf.setUint16(32, 4, true); buf.setUint16(34, 16, true); w(36, 'data'); buf.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) buf.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, ch[c][i])) * 32767, true);
    const u = new Uint8Array(buf.buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  }, k);
  const wav = path.join(tmp, k + '.wav'); fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
  const out = path.join(root, 'audio', `bgm-${k}.mp3`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '112k', out]);
  console.log(k, fs.statSync(out).size, 'bytes');
}
await browser.close(); srv.close();
