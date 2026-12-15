#!/usr/bin/env node
// Repeatable stills of the game from fixed camera views, for before/after graphics comparisons.
//   node tools/shotset.mjs --out <dir> [--views tools/views.json] [--base http://localhost:5173/] [--only a,b] [--query look=0]
// --query is added to every view's address (e.g. look=0 for the old look, to compare against the default).
// Needs the dev server running (npm run dev). View fields: name, x, z (walker), yaw, pitch (camera
// look direction, radians; yaw 0 looks toward -z, positive turns left), standin [x,z] (optional),
// cam {pos:[x,y,z], look:[x,y,z], fov} (free camera instead of the walker's orbit), size [w,h], dpr, query (extra query string), settle (ms).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) args[a.slice(2)] = process.argv[++i];
}
if (!args.out) { console.error('usage: node tools/shotset.mjs --out <dir> [--views file.json] [--base url] [--only a,b]'); process.exit(2); }
const base = (args.base || 'http://localhost:5173/').replace(/\/?$/, '/');
const viewsFile = args.views || path.join(here, 'views.json');
let views = JSON.parse(fs.readFileSync(viewsFile, 'utf8'));
if (args.only) { const keep = new Set(args.only.split(',')); views = views.filter((v) => keep.has(v.name)); }
fs.mkdirSync(args.out, { recursive: true });

try { await fetch(base); } catch {
  console.error(`Cannot reach ${base}. Start the dev server first: npm run dev -- --port 5173 --strictPort`);
  process.exit(1);
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const log = [];
let failed = 0;
for (const v of views) {
  const [w, h] = v.size || [1280, 720];
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: v.dpr || 1 });
  const page = await ctx.newPage();
  log.push(`== ${v.name}`);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => log.push(`[pageerror] ${e.message}`));
  try {
    const query = [v.query, args.query].filter(Boolean).map((q) => q.replace(/^[&?]/, '')).join('&');
    await page.goto(`${base}?debug${query ? '&' + query : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__lr?.game?.lastFrame, null, { timeout: 60000 });
    await page.evaluate((v) => {
      const lr = window.__lr, g = lr.game;
      if (v.standin) { lr.teleport(v.standin[0], v.standin[1]); lr.standin.key('KeyT'); }
      lr.teleport(v.x, v.z);
      g.input.state.camYaw = v.yaw || 0;
      g.input.state.camPitch = v.pitch ?? -0.15;
      g.player.yaw = v.faceYaw ?? (v.yaw || 0);
    }, v);
    await page.waitForTimeout(v.settle ?? 1500);
    const url = await page.evaluate((cam) => {
      const g = window.__lr.game;
      if (cam) {   // free camera: stop the loop so the rig cannot move it back, then place it
        cancelAnimationFrame(g.raf);
        const c = g.cam.camera;
        c.position.set(...cam.pos); c.lookAt(...cam.look);
        if (cam.fov) { c.fov = cam.fov; c.updateProjectionMatrix(); }
      }
      g.render(); return document.getElementById('view').toDataURL('image/png');
    }, v.cam || null);
    fs.writeFileSync(path.join(args.out, `${v.name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`ok  ${v.name} (${w}x${h} @${v.dpr || 1})`);
  } catch (e) {
    failed++; log.push(`[tool] ${e.message}`);
    console.error(`FAIL ${v.name}: ${e.message}`);
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(args.out, 'console.txt'), log.join('\n') + '\n');
console.log(`console log: ${path.join(args.out, 'console.txt')}`);
process.exit(failed ? 1 : 0);
