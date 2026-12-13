// App-Symbol, Startbilder (iOS) und Startfoto-JPEGs erzeugen – mit Edge ohne Fenster (playwright-core).
// Aufruf: node scripts/make-assets.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { SPLASH_SIZES } from './splash-sizes.mjs';

const ROOT = new URL('../', import.meta.url);
const pub = (p) => new URL('public/' + p, ROOT);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

// Symbol: warmer Verlauf, helle Schale mit Joghurt, Beeren und Haferflocken
export function iconSvg({ maskable = false } = {}) {
  const s = maskable ? 0.78 : 1; // maskierbar: Motiv in der sicheren Mitte
  const t = (1 - s) * 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#F59A68"/>
      <stop offset="0.55" stop-color="#E8603C"/>
      <stop offset="1" stop-color="#C8452B"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.28" cy="0.18" r="0.75">
      <stop offset="0" stop-color="#fff" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bowl" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFF9F2"/>
      <stop offset="1" stop-color="#F3E3D2"/>
    </linearGradient>
    <radialGradient id="berry" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#5D6699"/>
      <stop offset="1" stop-color="#262B52"/>
    </radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="160%">
      <feDropShadow dx="0" dy="22" stdDeviation="24" flood-color="#7A2410" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#glow)"/>
  <g transform="translate(${t} ${t - 52 * s}) scale(${s})">
    <g filter="url(#sh)">
      <!-- Joghurt-Haube -->
      <path d="M262 548 C 300 430, 420 398, 512 404 C 612 398, 726 432, 762 548 Z" fill="#FFFDF9"/>
      <!-- Haferflocken -->
      <ellipse cx="404" cy="470" rx="46" ry="26" transform="rotate(-18 404 470)" fill="#E9C38A"/>
      <ellipse cx="458" cy="440" rx="40" ry="23" transform="rotate(12 458 440)" fill="#DDAE6B"/>
      <ellipse cx="350" cy="512" rx="40" ry="22" transform="rotate(8 350 512)" fill="#E2B87C"/>
      <!-- Heidelbeeren -->
      <circle cx="578" cy="452" r="44" fill="url(#berry)"/>
      <circle cx="652" cy="498" r="40" fill="url(#berry)"/>
      <circle cx="560" cy="530" r="38" fill="url(#berry)"/>
      <circle cx="566" cy="438" r="9" fill="#fff" opacity="0.45"/>
      <circle cx="641" cy="485" r="8" fill="#fff" opacity="0.4"/>
      <!-- Schale -->
      <path d="M214 548 H810 C 810 700, 680 800, 512 800 C 344 800, 214 700, 214 548 Z" fill="url(#bowl)"/>
      <rect x="402" y="788" width="220" height="38" rx="19" fill="#F3E3D2"/>
      <rect x="196" y="526" width="632" height="44" rx="22" fill="#FFFFFF"/>
      <path d="M300 640 C 330 700, 390 742, 470 758" stroke="#E8603C" stroke-opacity="0.22" stroke-width="18" stroke-linecap="round" fill="none"/>
    </g>
  </g>
</svg>`;
}

function splashHtml(mode, w, h) {
  const bg = mode === 'dark' ? '#121110' : '#F6F2EC';
  const fg = mode === 'dark' ? '#F4EFE9' : '#1D1B19';
  const size = Math.round(Math.min(w, h) * 0.26);
  return `<!DOCTYPE html><html><head><style>
    html,body{margin:0;width:${w}px;height:${h}px;background:${bg};}
    .c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(size * 0.22)}px;transform:translateY(-4%)}
    .i{width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.225)}px;overflow:hidden;box-shadow:0 ${Math.round(size * 0.08)}px ${Math.round(size * 0.24)}px rgba(120,40,10,${mode === 'dark' ? 0.5 : 0.22})}
    .i svg{width:100%;height:100%;display:block}
    .t{font-family:Georgia,'Times New Roman',serif;font-weight:700;font-size:${Math.round(size * 0.27)}px;color:${fg};letter-spacing:.5px}
  </style></head><body><div class="c"><div class="i">${iconSvg()}</div><div class="t">Rezeptbuch</div></div></body></html>`;
}

async function main() {
  mkdirSync(pub('icons'), { recursive: true });
  mkdirSync(pub('splash'), { recursive: true });
  mkdirSync(pub('seed'), { recursive: true });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  try {
    // Symbole
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const shot = async (svg, size, file) => {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<html><body style="margin:0;background:#000">${svg.replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body></html>`);
      writeFileSync(pub(file), await page.screenshot({ type: 'png', omitBackground: false }));
      console.log('  ' + file);
    };
    writeFileSync(pub('icons/icon.svg'), iconSvg());
    await shot(iconSvg(), 180, 'icons/apple-touch-icon.png');
    await shot(iconSvg(), 192, 'icons/icon-192.png');
    await shot(iconSvg(), 512, 'icons/icon-512.png');
    await shot(iconSvg({ maskable: true }), 512, 'icons/maskable-512.png');
    await ctx.close();

    // Startbilder
    for (const s of SPLASH_SIZES) {
      for (const mode of ['light', 'dark']) {
        const c = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.r });
        const p = await c.newPage();
        await p.setContent(splashHtml(mode, s.w, s.h));
        const file = `splash/${mode}-${s.w * s.r}x${s.h * s.r}.png`;
        writeFileSync(pub(file), await p.screenshot({ type: 'png' }));
        await c.close();
      }
    }
    console.log(`  ${SPLASH_SIZES.length * 2} Startbilder`);

    // Startfoto: PNG aus Blender -> JPEG 1600 + Vorschau 640
    // Blender legt das Rohbild in public/seed/_render.png ab; es kommt nach .render/ (nicht in die App)
    mkdirSync(new URL('.render/', ROOT), { recursive: true });
    const render = new URL('.render/startfoto.png', ROOT);
    if (existsSync(pub('seed/_render.png'))) renameSync(pub('seed/_render.png'), render);
    if (existsSync(render)) {
      const c = await browser.newContext();
      const p = await c.newPage();
      const b64 = readFileSync(render).toString('base64');
      const out = await p.evaluate(async (data) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        const conv = (size, q) => {
          const cv = document.createElement('canvas');
          cv.width = cv.height = size;
          const ctx = cv.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
          return cv.toDataURL('image/jpeg', q).split(',')[1];
        };
        return { full: conv(1600, 0.86), thumb: conv(640, 0.82) };
      }, b64);
      writeFileSync(pub('seed/joghurt-hafer.jpg'), Buffer.from(out.full, 'base64'));
      writeFileSync(pub('seed/joghurt-hafer-thumb.jpg'), Buffer.from(out.thumb, 'base64'));
      console.log('  seed/joghurt-hafer.jpg + -thumb.jpg');
      await c.close();
    } else {
      console.log('  (kein Blender-Render gefunden, Startfoto übersprungen)');
    }
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('make-assets.mjs')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
