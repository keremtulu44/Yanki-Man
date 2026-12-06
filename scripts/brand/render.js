#!/usr/bin/env node
/**
 * Marka varlıklarını SVG'den PNG'ye derler.
 *
 * Gerekli (tek seferlik):
 *   npm i -D @resvg/resvg-js
 *
 * Kullanım:
 *   node scripts/brand/render.js
 *
 * Not: @resvg/resvg-js bir native eklenti; CI'da build için gerekmez
 * (PNG'ler repoda duruyor). Yalnızca simgeyi değiştirdiğinde çalıştır.
 */
const fs = require('fs');
const path = require('path');

let Resvg;
try {
  ({ Resvg } = require('@resvg/resvg-js'));
} catch {
  console.error(
    '! @resvg/resvg-js bulunamadı.\n  Kur: npm i -D @resvg/resvg-js\n  (PNG üretimi tek seferliktir; normal build için gerekmez.)'
  );
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..', '..');

const jobs = [
  { src: 'scripts/brand/icon.svg', out: 'assets/icon.png', size: 1024 },
  { src: 'scripts/brand/icon.svg', out: 'assets/favicon.png', size: 64 },
  { src: 'scripts/brand/adaptive-foreground.svg', out: 'assets/adaptive-icon.png', size: 1024 },
  { src: 'scripts/brand/adaptive-background.svg', out: 'assets/adaptive-background.png', size: 1024 },
  { src: 'scripts/brand/splash.svg', out: 'assets/splash.png', size: 1024 },
  { src: 'scripts/brand/notification.svg', out: 'assets/notification-icon.png', size: 96 },
];

for (const job of jobs) {
  const svg = fs.readFileSync(path.join(ROOT, job.src), 'utf8');
  const renderer = new Resvg(svg, {
    fitTo: { mode: 'width', value: job.size },
    background: 'rgba(0,0,0,0)',
  });
  const png = renderer.render().asPng();
  fs.writeFileSync(path.join(ROOT, job.out), png);
  console.log(`✓ ${job.out} — ${job.size}px, ${(png.length / 1024).toFixed(1)} KB`);
}

console.log('\nBitti. Yeni PNG\'leri commit etmeyi unutma.');
