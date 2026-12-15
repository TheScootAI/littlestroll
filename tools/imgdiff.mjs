#!/usr/bin/env node
// Side-by-side (before | after) PNGs and mean absolute difference per view.
//   node tools/imgdiff.mjs <beforeDir> <afterDir> --out <dir>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const pos = []; let out;
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--out') out = process.argv[++i]; else pos.push(process.argv[i]);
}
if (pos.length !== 2 || !out) { console.error('usage: node tools/imgdiff.mjs <beforeDir> <afterDir> --out <dir>'); process.exit(2); }
const [A, B] = pos;
fs.mkdirSync(out, { recursive: true });
const names = fs.readdirSync(A).filter((f) => f.endsWith('.png') && fs.existsSync(path.join(B, f)));
const missing = fs.readdirSync(A).filter((f) => f.endsWith('.png') && !names.includes(f));
for (const m of missing) console.log(`skipped (not in ${B}): ${m}`);

const browser = await chromium.launch();
const page = await browser.newPage();
for (const f of names) {
  const a = 'data:image/png;base64,' + fs.readFileSync(path.join(A, f)).toString('base64');
  const b = 'data:image/png;base64,' + fs.readFileSync(path.join(B, f)).toString('base64');
  const r = await page.evaluate(async ([a, b]) => {
    const load = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = s; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const H = Math.max(ia.height, ib.height), gap = 8;
    const c = document.createElement('canvas');
    c.width = ia.width + ib.width + gap; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#f0f'; x.fillRect(0, 0, c.width, H);
    x.drawImage(ia, 0, 0); x.drawImage(ib, ia.width + gap, 0);
    let mad = null;
    if (ia.width === ib.width && ia.height === ib.height) {
      const px = (im) => { const t = document.createElement('canvas'); t.width = im.width; t.height = im.height; const q = t.getContext('2d'); q.drawImage(im, 0, 0); return q.getImageData(0, 0, im.width, im.height).data; };
      const da = px(ia), db = px(ib); let s = 0, n = 0;
      for (let i = 0; i < da.length; i += 4) for (let k = 0; k < 3; k++) { s += Math.abs(da[i + k] - db[i + k]); n++; }
      mad = s / n;
    }
    return { png: c.toDataURL('image/png'), mad };
  }, [a, b]);
  fs.writeFileSync(path.join(out, f), Buffer.from(r.png.split(',')[1], 'base64'));
  console.log(`${f.padEnd(28)} mean abs diff ${r.mad === null ? 'n/a (size differs)' : r.mad.toFixed(2) + ' / 255'}`);
}
await browser.close();
