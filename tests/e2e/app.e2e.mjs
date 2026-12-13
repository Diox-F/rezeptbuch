// Klicktest im iPhone-Format (390×844, Touch) mit Edge ohne Fenster.
// Prüft die gebaute App (dist/): Startrezept, Detail auf/zu, Gesten, Portionen, Einkaufsliste,
// Editor mit Foto, Favorit, Suche, Backup hin und zurück, Offline-Neustart, Hell/Dunkel, Bildrate.
// Aufruf: npm run build && node tests/e2e/app.e2e.mjs     Fotos: test-out/
// Live prüfen: RB_URL=https://diox-f.github.io/rezeptbuch/ node tests/e2e/app.e2e.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'test-out');
mkdirSync(OUT, { recursive: true });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

let fails = 0;
const results = [];
const check = (ok, msg, extra) => {
  const line = (ok ? 'ok   ' : 'FEHL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : '');
  console.log(line);
  results.push(line);
  if (!ok) fails++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- kleiner Server für dist/ ---
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(DIST, p);
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) {
    res.writeHead(404);
    return res.end('nicht da');
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
// RB_URL=https://diox-f.github.io/rezeptbuch/ prüft die veröffentlichte App statt dist/
const URL_ = process.env.RB_URL || `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--hide-scrollbars'] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: IPHONE_UA,
  colorScheme: 'light',
  acceptDownloads: true,
  locale: 'de-DE',
});
// Teilen-Menü gibt es ohne Fenster nicht: Text-Teilen landet dann in der Zwischenablage, Backup als Download
await context.addInitScript(() => {
  delete Navigator.prototype.share;
  delete Navigator.prototype.canShare;
});
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(URL_).origin });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const cdp = await context.newCDPSession(page);
const shot = (name) => page.screenshot({ path: join(OUT, name) });
const js = (fn, arg) => page.evaluate(fn, arg);
const settle = () => js(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
async function touch(type, x, y) {
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
}
async function swipe(x0, y0, x1, y1, steps = 14, dt = 16) {
  await touch('touchStart', x0, y0);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await sleep(dt);
  }
  await touch('touchEnd');
}
const toCenter = (sel) => js((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel).then(() => sleep(120));
async function tapEl(sel) {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error('nicht sichtbar: ' + sel);
  await page.touchscreen.tap(Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2));
}
const center = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};

// Bildrate während einer Animation messen: Zeitabstände zwischen Bildern und ob sich das Ziel bewegt
async function startFrameProbe(sel) {
  await js((s) => {
    window.__probe = { t: [], v: [], on: true };
    const step = (ts) => {
      const p = window.__probe;
      if (!p.on) return;
      const el = document.querySelector(s);
      p.t.push(ts);
      p.v.push(el ? getComputedStyle(el).transform : 'x');
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, sel);
}
async function stopFrameProbe() {
  return js(() => {
    const p = window.__probe;
    p.on = false;
    const gaps = p.t.slice(1).map((t, i) => t - p.t[i]);
    let moved = 0;
    let lastChange = 0;
    let firstChange = 0;
    for (let i = 1; i < p.v.length; i++) if (p.v[i] !== p.v[i - 1]) { moved++; lastChange = i; if (!firstChange) firstChange = i; }
    // Stillstand und Lücken erst ab dem ersten bewegten Bild zählen (vorher baut die App die Seite auf)
    let still = 0;
    for (let i = firstChange + 1; i <= lastChange; i++) if (p.v[i] === p.v[i - 1]) still++;
    const g = gaps.slice(Math.max(0, firstChange - 1), lastChange);
    return {
      frames: lastChange,
      dauerMs: Math.round(p.t[lastChange] - p.t[firstChange - 1 >= 0 ? firstChange - 1 : 0]),
      maxGapMs: Math.round(Math.max(0, ...g) * 10) / 10,
      mittelMs: g.length ? Math.round((g.reduce((a, b) => a + b, 0) / g.length) * 10) / 10 : 0,
      stillstand: still,
      bewegt: moved,
      luecken: g.map((x, i) => [i, Math.round(x)]).filter((x) => x[1] > 25),
      grosseLuecken: g.filter((x) => x > 40).length,
    };
  });
}

// Filmstreifen: Animationen anhalten und zu festen Zeitpunkten fotografieren
async function filmstrip(prefix, times) {
  await js(() => document.getAnimations().forEach((a) => a.pause()));
  for (const t of times) {
    await js((t) => document.getAnimations().forEach((a) => (a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime))), t);
    await shot(`${prefix}-${String(t).padStart(4, '0')}ms.png`);
  }
  await js(() => document.getAnimations().forEach((a) => a.play()));
  await settle();
}

try {
  // ===== 1) Erster Start =====
  await page.goto(URL_);
  await page.waitForFunction(() => window.__app && window.__app.state.ready, null, { timeout: 15000 });
  await page.waitForFunction(() => { const i = document.querySelector('.rcard-img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
  let z = await js(() => ({
    n: window.__app.state.recipes.length,
    title: document.querySelector('.rcard h3')?.textContent,
    featured: !!document.querySelector('.rcard.featured'),
    img: document.querySelector('.rcard-img')?.naturalWidth,
    count: document.querySelector('#screen-recipes .count')?.textContent,
    hint: !document.querySelector('.install-hint').hidden,
    font: getComputedStyle(document.querySelector('.search input')).fontSize,
  }));
  check(z.n === 1 && z.title === 'Joghurt mit Haferflocken & Beeren', 'erster Start legt das Startrezept an', z);
  check(z.featured && z.img >= 600, 'Startrezept groß oben mit Foto (Vorschaubild 640 px)', z.img);
  check(z.hint, 'Hinweis „Als App installieren“ erscheint im Browser');
  check(parseFloat(z.font) >= 16, 'Eingabefelder mind. 16 px (kein Zoom auf iOS)', z.font);
  const ing0 = await js(() => window.__app.state.recipes[0].ingredients.map((i) => [i.amount, i.unit, i.name]));
  check(JSON.stringify(ing0[0]) === JSON.stringify([150, 'g', 'Naturjoghurt (3,5 % Fett)']) && ing0[5][1] === 'Prise', 'Zutaten des Startrezepts richtig erkannt', ing0);
  await shot('01-liste-hell.png');

  // Service Worker aktiv?
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => {});
  if (!(await js(() => !!navigator.serviceWorker.controller))) {
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.state.ready);
  }
  check(await js(() => !!navigator.serviceWorker.controller), 'Service Worker steuert die Seite');

  // Speicher bleibt nach Neuladen
  await page.reload();
  await page.waitForFunction(() => window.__app && window.__app.state.ready);
  check((await js(() => window.__app.state.recipes.length)) === 1, 'nach Neuladen kein doppeltes Startrezept');

  // ===== 2) Detail öffnen (Zoom aus der Karte) =====
  // wie ein Mensch: nicht in der ersten Sekunde nach dem Start tippen (die App wärmt die Detailseite vor)
  await sleep(1200);
  const cardBox = await page.locator('.rcard-media').first().boundingBox();
  await startFrameProbe('.detail-page');
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await sleep(40);
  await settle();
  const openProbe = await stopFrameProbe();
  check(await js(() => window.__app.isDetailOpen()), 'Tippen auf die Karte öffnet das Rezept');
  check(openProbe.frames >= 30 && openProbe.stillstand <= 2 && openProbe.grosseLuecken === 0 && openProbe.luecken.length <= 2, 'Öffnen: Seite bewegt sich in jedem Bild', openProbe);
  z = await js(() => {
    const h = document.querySelector('.hero').getBoundingClientRect();
    const media = document.querySelector('.rcard-media');
    return { hero: [Math.round(h.left), Math.round(h.top), Math.round(h.width)], kartenBildVersteckt: getComputedStyle(media).visibility === 'hidden', transform: getComputedStyle(document.querySelector('.detail-page')).transform };
  });
  check(z.hero[0] === 0 && z.hero[1] === 0 && z.hero[2] === 390 && z.transform === 'none', 'nach dem Öffnen: Bild füllt die Breite, keine Rest-Verschiebung', z);
  check(z.kartenBildVersteckt, 'Karte bleibt leer, solange das Rezept offen ist');
  await page.waitForFunction(() => { const i = document.querySelector('.hero-img'); return i && i.naturalWidth >= 1200; }, null, { timeout: 8000 }).catch(() => {});
  check((await js(() => document.querySelector('.hero-img')?.naturalWidth)) >= 1200, 'Detail lädt das große Foto nach', await js(() => document.querySelector('.hero-img')?.naturalWidth));
  await shot('02-detail-oben.png');

  // Filmstreifen Öffnen (neu öffnen, damit es von vorn läuft)
  await tapEl('.back-btn');
  await settle();
  await page.waitForSelector('.detail', { state: 'detached' });
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await filmstrip('03-oeffnen', [0, 60, 150, 300, 450, 760]);

  // ===== 3) Portionen, Abhaken, Einkaufsliste, Timer =====
  const qty = () => js(() => [...document.querySelectorAll('.ing-qty')].map((q) => q.textContent));
  let q = await qty();
  check(q[0] === '150 g' && q[3] === '1 TL' && q[5] === '1 Prise', 'Mengen für 1 Portion', q);
  await tapEl('.stepper .step-btn[data-d="1"]');
  q = await qty();
  check(q[0] === '300 g' && q[1] === '60 g' && q[3] === '2 TL' && q[5] === '2 Prisen', 'Plus: Mengen rechnen live auf 2 Portionen um', q);
  check((await js(() => document.querySelector('.serv-label').textContent)) === '2 Portionen', 'Portionen-Anzeige „2 Portionen“');
  await tapEl('.stepper .step-btn[data-d="-1"]');
  await tapEl('.stepper .step-btn[data-d="-1"]');
  q = await qty();
  check(q[0] === '75 g' && q[1] === '15 g' && q[3] === '½ TL', 'Minus: halbe Portion', q);
  await tapEl('.stepper .step-btn[data-d="1"]');
  await toCenter('.ing:nth-child(6)');
  await tapEl('.ing:nth-child(6)');
  check((await js(() => document.querySelectorAll('.ing')[5].getAttribute('aria-checked'))) === 'true', 'Zutat abhaken (Zimt)');
  await toCenter('.add-shop');
  await tapEl('.add-shop');
  await sleep(300);
  z = await js(() => ({ n: window.__app.state.shopping.length, badge: document.querySelector('.tab[data-tab="shopping"] .badge').textContent, toast: document.querySelector('.toast-text')?.textContent }));
  check(z.n === 5 && z.badge === '5', 'Auf die Einkaufsliste: 5 Zutaten (Zimt abgehakt)', z);
  await toCenter('.chip-timer');
  await tapEl('.chip-timer');
  await sleep(1300);
  z = await js(() => ({ bar: document.querySelector('.timerbar')?.classList.contains('show'), zeit: document.querySelector('.timer-time')?.textContent, chip: document.querySelector('.chip-timer').classList.contains('running') }));
  check(z.bar && /^2:5\d$/.test(z.zeit) && z.chip, 'Timer „3 Minuten“ startet und läuft', z);
  await tapEl('.timer-btn[data-act="stop"]');
  check(!(await js(() => document.querySelector('.timerbar').classList.contains('show'))), 'Timer lässt sich beenden');
  // Kopfleiste wird beim Scrollen fest
  await js(() => (document.querySelector('.detail-scroll').scrollTop = 600));
  await sleep(450);
  check(await js(() => document.querySelector('.detail').classList.contains('solid')), 'Kopfleiste mit Titel erscheint beim Scrollen');
  await shot('04-detail-zutaten.png');
  await js(() => (document.querySelector('.detail-scroll').scrollTop = 99999));
  await sleep(300);
  await shot('05-detail-unten.png');

  // ===== 4) Schließen per Knopf (gescrollt) – schrumpft in die Karte =====
  await startFrameProbe('.detail-page');
  await tapEl('.back-btn');
  await page.waitForSelector('.detail', { state: 'detached', timeout: 4000 });
  const closeProbe = await stopFrameProbe();
  check(closeProbe.frames >= 20 && closeProbe.stillstand <= 2, 'Schließen: Seite bewegt sich in jedem Bild', closeProbe);
  check(!(await js(() => getComputedStyle(document.querySelector('.rcard-media')).visibility === 'hidden')), 'Karte ist nach dem Schließen wieder sichtbar');

  // Filmstreifen Schließen (aus gescrollter Lage)
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await js(() => (document.querySelector('.detail-scroll').scrollTop = 300));
  await sleep(200);
  await tapEl('.back-btn');
  await sleep(16);
  await filmstrip('06-schliessen', [0, 80, 200, 350, 500, 620]);
  await page.waitForSelector('.detail', { state: 'detached' });
  // Endlage der Seite = Karte?
  // (wird im Filmstreifen geprüft; hier nur, dass alles aufgeräumt ist)
  check((await js(() => document.querySelectorAll('.detail').length)) === 0, 'Detail-Ebene nach dem Schließen entfernt');

  // ===== 5) Gesten =====
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  // kleiner Zug nach unten: federt zurück
  await swipe(200, 300, 200, 340, 6);
  await settle();
  await sleep(150);
  check(await js(() => window.__app.isDetailOpen() && getComputedStyle(document.querySelector('.detail-page')).transform === 'none'), 'kurzes Herunterziehen federt zurück');
  // Herunterziehen ganz oben schließt
  await touch('touchStart', 200, 260);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', 200, 260 + i * 22);
    await sleep(16);
  }
  const mid = await js(() => ({ t: getComputedStyle(document.querySelector('.detail-page')).transform, op: getComputedStyle(document.querySelector('.detail-backdrop')).opacity }));
  await shot('07-ziehen.png');
  await touch('touchEnd');
  check(mid.t.startsWith('matrix(0.') && Number(mid.op) < 1, 'beim Herunterziehen folgt die Seite dem Finger und wird kleiner', mid);
  await page.waitForSelector('.detail', { state: 'detached', timeout: 4000 }).catch(() => {});
  check(!(await js(() => window.__app.isDetailOpen())), 'Herunterziehen ganz oben schließt das Rezept');
  // Wischen vom linken Rand
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await js(() => (document.querySelector('.detail-scroll').scrollTop = 500));
  await swipe(6, 500, 240, 520, 12);
  await page.waitForSelector('.detail', { state: 'detached', timeout: 4000 }).catch(() => {});
  check(!(await js(() => window.__app.isDetailOpen())), 'Wischen vom linken Rand schließt das Rezept (auch gescrollt)');
  // Wischen in der Mitte nach rechts schließt nicht
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await swipe(200, 500, 380, 505, 10);
  await settle();
  check(await js(() => window.__app.isDetailOpen()), 'Wischen in der Mitte schließt nicht');
  await tapEl('.back-btn');
  await page.waitForSelector('.detail', { state: 'detached' });

  // ===== 6) Kochmodus =====
  await tapEl('.rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await tapEl('.cook-btn');
  await page.waitForSelector('.cook');
  await settle();
  z = await js(() => ({ pages: document.querySelectorAll('.cook-page').length, count: document.querySelector('.cook-count').textContent, ings: document.querySelectorAll('.cook-ings li').length }));
  check(z.pages === 6 && z.count === 'Zutaten' && z.ings === 6, 'Kochmodus: Zutaten + 4 Schritte + Ende', z);
  await shot('08-kochmodus-zutaten.png');
  await swipe(330, 400, 40, 400, 8, 12);
  await sleep(900);
  check((await js(() => document.querySelector('.cook-count').textContent)) === '1 / 4', 'Wischen blättert zu Schritt 1', await js(() => document.querySelector('.cook-count').textContent));
  await tapEl('.cook-nav.next');
  await sleep(900);
  await shot('09-kochmodus-schritt.png');
  await tapEl('.cook-close');
  await page.waitForSelector('.cook', { state: 'detached' });
  await tapEl('.back-btn');
  await page.waitForSelector('.detail', { state: 'detached' });

  // ===== 7) Einkaufsliste =====
  await tapEl('.tab[data-tab="shopping"]');
  await sleep(300);
  let names = await js(() => [...document.querySelectorAll('.srow-name')].map((n) => n.textContent.trim()));
  check(names.length === 5 && names[0] === '150 g Naturjoghurt (3,5 % Fett)', 'Einkaufsliste zeigt die Zutaten mit Menge', names);
  await tapEl('.srow:first-child .srow-main');
  await sleep(900);
  z = await js(() => [...document.querySelectorAll('.srow')].map((r) => [r.querySelector('.srow-name').textContent.trim(), r.classList.contains('on')]));
  check(z[z.length - 1][0].includes('Naturjoghurt') && z[z.length - 1][1], 'abgehakter Eintrag wandert nach unten', z.map((x) => x[0]));
  await page.locator('.s-add input').fill('500 g Mehl');
  await page.locator('.s-add input').press('Enter');
  await sleep(300);
  await page.locator('.s-add input').fill('200 g Joghurt');
  await page.locator('.s-add input').press('Enter');
  await sleep(300);
  names = await js(() => [...document.querySelectorAll('.srow-name')].map((n) => n.textContent.trim()));
  check(names.includes('500 g Mehl') && names.includes('200 g Joghurt'), 'eigene Einträge per Freitext', names);
  // nach links wischen löscht
  const rowsBefore = names.length;
  const mehl = await page.locator('.srow', { hasText: 'Mehl' }).boundingBox();
  await swipe(mehl.x + 340, mehl.y + mehl.height / 2, mehl.x + 20, mehl.y + mehl.height / 2, 12, 12);
  await sleep(700);
  names = await js(() => [...document.querySelectorAll('.srow-name')].map((n) => n.textContent.trim()));
  check(names.length === rowsBefore - 1 && !names.includes('500 g Mehl'), 'weites Wischen nach links löscht den Eintrag', names);
  const hb = await page.locator('.srow', { hasText: 'Heidelbeeren' }).boundingBox();
  await swipe(hb.x + 300, hb.y + hb.height / 2, hb.x + 220, hb.y + hb.height / 2, 6, 14);
  await sleep(500);
  check(await js(() => [...document.querySelectorAll('.srow')].some((r) => r.classList.contains('swiped'))), 'kurzes Wischen zeigt den Löschen-Knopf');
  await shot('10-einkaufsliste-wischen.png');
  await tapEl('.srow.swiped .srow-del');
  await sleep(600);
  names = await js(() => [...document.querySelectorAll('.srow-name')].map((n) => n.textContent.trim()));
  check(!names.some((n) => n.includes('Heidelbeeren')), 'Löschen-Knopf entfernt den Eintrag', names);
  await tapEl('.share-btn');
  await sleep(300);
  const listTxt = (await js(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  check(listTxt.startsWith('Einkaufsliste\n• ') && listTxt.includes('• 200 g Joghurt') && !listTxt.includes('Naturjoghurt'), 'Einkaufsliste teilen: nur offene Einträge als Text', listTxt);
  await tapEl('.clear-done');
  await page.waitForSelector('.asheet');
  await settle();
  await settle();
  await tapEl('.asheet-btn.destructive');
  await sleep(600);
  check((await js(() => window.__app.state.shopping.filter((x) => x.checked).length)) === 0, '„Erledigte löschen“ entfernt abgehakte');
  await shot('11-einkaufsliste.png');
  await tapEl('.tab[data-tab="recipes"]');
  await sleep(300);

  // ===== 8) Neues Rezept mit Foto =====
  await tapEl('.add-btn');
  await page.waitForSelector('.sheet');
  await settle();
  check(await js(() => getComputedStyle(document.querySelector('.stage')).transform !== 'none'), 'Hintergrund schrumpft beim Editor');
  await page.locator('.ed-title').fill('Rührei mit Schnittlauch');
  await page.locator('.ed-desc').fill('Cremig und in 10 Minuten fertig.');
  await tapEl('.ed-cats .chip[data-cat="Frühstück"]');
  await page.locator('[name="minutes"]').fill('10');
  await page.locator('.ing-input').first().fill('3 Eier');
  await page.locator('.ing-input').first().press('Enter');
  await page.keyboard.type('1 EL Butter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('½ Bund Schnittlauch, fein geschnitten');
  check((await page.locator('.ing-row').count()) === 3, 'Enter legt eine neue Zutatenzeile an');
  z = await js(() => document.querySelectorAll('.ing-parsed')[2].textContent);
  check(z.includes('½ Bund') && z.includes('Schnittlauch'), 'Zutat wird beim Tippen erkannt (Vorschau)', z);
  await page.locator('.step-input').first().fill('Eier verquirlen und salzen.');
  await page.locator('.step-input').first().press('Enter');
  await page.keyboard.type('Butter schmelzen, Eier bei kleiner Hitze 3–4 Minuten stocken lassen.');
  const photoPath = join(ROOT, 'public', 'seed', 'joghurt-hafer.jpg');
  await page.locator('.ed-file').setInputFiles(photoPath);
  await page.waitForSelector('.ed-photo.has', { timeout: 8000 });
  await shot('12-editor.png');
  await tapEl('.sheet-head .save');
  await page.waitForSelector('.sheet-layer', { state: 'detached', timeout: 5000 });
  await page.waitForSelector('.detail', { timeout: 5000 });
  await settle();
  z = await js(() => {
    const r = window.__app.state.recipes.find((x) => x.title === 'Rührei mit Schnittlauch');
    return r && { n: window.__app.state.recipes.length, img: !!r.imageId, ings: r.ingredients.map((i) => [i.amount, i.unit, i.name, i.note]), steps: r.steps.length, cat: r.category, min: r.minutes };
  });
  check(z && z.n === 2 && z.img && z.steps === 2 && z.cat === 'Frühstück' && z.min === 10, 'neues Rezept mit Foto gespeichert', z);
  check(z && JSON.stringify(z.ings[0]) === JSON.stringify([3, '', 'Eier', '']) && z.ings[2][1] === 'Bund' && z.ings[2][3] === 'fein geschnitten', 'Zutaten des neuen Rezepts erkannt', z && z.ings);
  const imgInfo = await js(async () => {
    const r = window.__app.state.recipes.find((x) => x.title === 'Rührei mit Schnittlauch');
    const db = await new Promise((res) => { const q = indexedDB.open('rezeptbuch'); q.onsuccess = () => res(q.result); });
    const im = await new Promise((res) => { const t = db.transaction('images').objectStore('images').get(r.imageId); t.onsuccess = () => res(t.result); });
    return { full: im.full instanceof ArrayBuffer, fullType: im.fullType, w: im.width, h: im.height, thumbKB: Math.round(im.thumb.byteLength / 1024) };
  });
  check(imgInfo.full && imgInfo.fullType === 'image/jpeg' && imgInfo.w === 1600 && imgInfo.h === 1600, 'Foto als ArrayBuffer + MIME-Typ gespeichert, max. 1600 px', imgInfo);
  await shot('13-neues-rezept-detail.png');
  // Timer in „3–4 Minuten“ erkannt
  check((await js(() => document.querySelector('.chip-timer')?.dataset.sec)) === '240', 'Timer aus „3–4 Minuten“ = 4:00');
  await tapEl('.back-btn');
  await page.waitForSelector('.detail', { state: 'detached' });
  check((await js(() => document.querySelector('.rcard.featured h3').textContent)) === 'Rührei mit Schnittlauch', 'neuestes Rezept steht groß oben');

  // Bearbeiten: Titel ändern
  await tapEl('.rcard.featured .rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await tapEl('.more-btn');
  await page.waitForSelector('.asheet');
  await settle();
  await tapEl('.asheet-btn >> text=Bearbeiten');
  await page.waitForSelector('.sheet');
  await settle();
  check((await page.locator('.ing-input').first().inputValue()) === '3 Eier', 'Editor zeigt die Zutaten als Text');
  await page.locator('.ed-title').fill('Rührei mit Schnittlauch & Butter');
  await tapEl('.sheet-head .save');
  await page.waitForSelector('.sheet-layer', { state: 'detached' });
  await sleep(300);
  check((await js(() => document.querySelector('.d-title').textContent)) === 'Rührei mit Schnittlauch & Butter', 'Bearbeiten ändert den Titel im offenen Rezept');
  // Abbrechen mit Änderungen fragt nach
  await toCenter('.edit-btn');
  await tapEl('.edit-btn');
  await page.waitForSelector('.sheet');
  await settle();
  await page.locator('.ed-desc').fill('geändert');
  await tapEl('.sheet-head .cancel');
  await page.waitForSelector('.asheet');
  await settle();
  check(await js(() => document.querySelector('.asheet-head')?.textContent.includes('verwerfen')), 'Abbrechen mit Änderungen fragt nach');
  await tapEl('.asheet-btn.destructive');
  await page.waitForSelector('.sheet-layer', { state: 'detached' });
  check((await js(() => document.querySelector('.d-desc').textContent)) === 'Cremig und in 10 Minuten fertig.', 'verworfene Änderung bleibt ungespeichert');
  // Editor per Herunterziehen schließen (ohne Änderungen)
  await toCenter('.edit-btn');
  await tapEl('.edit-btn');
  await page.waitForSelector('.sheet');
  await settle();
  const head = await center('.sheet-title');
  await swipe(head[0], head[1], head[0], head[1] + 420, 12, 16);
  await page.waitForSelector('.sheet-layer', { state: 'detached', timeout: 3000 }).catch(() => {});
  check((await page.locator('.sheet-layer').count()) === 0, 'Editor schließt per Herunterziehen');
  await tapEl('.back-btn');
  await page.waitForSelector('.detail', { state: 'detached' });

  // ===== 9) Favorit, Suche =====
  await toCenter('.rcard:not(.featured)');
  await tapEl('.rcard:not(.featured) .rcard-fav');
  await sleep(200);
  await tapEl('.chip[data-chip="Favoriten"]');
  await sleep(200);
  z = await js(() => [...document.querySelectorAll('.rcard h3')].map((h) => h.textContent));
  check(z.length === 1 && z[0].startsWith('Joghurt'), 'Herz macht Favorit, Filter „Favoriten“ zeigt es', z);
  await tapEl('.chip[data-chip="Alle"]');
  await page.locator('.search input').fill('schnitt');
  await sleep(150);
  z = await js(() => [...document.querySelectorAll('.rcard h3')].map((h) => h.textContent));
  check(z.length === 1 && z[0].startsWith('Rührei'), 'Suche findet über Zutaten', z);
  await page.locator('.search input').fill('xyz');
  await sleep(150);
  check(await js(() => !!document.querySelector('.grid .empty')), 'Suche ohne Treffer zeigt Hinweis');
  await page.locator('.search input').fill('');
  await sleep(150);
  await shot('14-liste-zwei-rezepte.png');

  // ===== 10) Lange drücken: Kontextmenü =====
  await toCenter('.rcard:not(.featured)');
  const c2 = await center('.rcard:not(.featured) .rcard-media');
  await touch('touchStart', c2[0], c2[1]);
  await sleep(650);
  await touch('touchEnd');
  await page.waitForSelector('.ctx', { timeout: 2000 }).catch(() => {});
  await settle();
  check((await page.locator('.ctx .ctx-item').count()) === 5, 'Lange drücken öffnet das Kontextmenü');
  check(!(await js(() => window.__app.isDetailOpen())), 'nach langem Drücken öffnet sich nicht das Rezept');
  await shot('15-kontextmenue.png');
  await tapEl('.ctx-item[data-act="share"]');
  await page.waitForSelector('.ctx', { state: 'detached' });
  await sleep(400);
  const shared = (await js(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  check(shared.startsWith('Joghurt mit Haferflocken & Beeren') && shared.includes('• 150 g Naturjoghurt (3,5 % Fett), oder Skyr für mehr Eiweiß') && shared.includes('4. Heidelbeeren'), 'Teilen gibt das Rezept als Text aus', shared.slice(0, 120));

  // ===== 11) Backup hin und zurück =====
  await tapEl('.tab[data-tab="settings"]');
  await sleep(400);
  const dl = page.waitForEvent('download', { timeout: 8000 });
  await tapEl('.export-btn');
  const download = await dl;
  const backupPath = join(OUT, 'backup.json');
  await download.saveAs(backupPath);
  const backup = JSON.parse(readFileSync(backupPath, 'utf8'));
  check(backup.app === 'rezeptbuch' && backup.recipes.length === 2 && backup.images.length === 2 && backup.images[0].full.length > 10000, 'Backup-Datei mit 2 Rezepten und 2 Fotos', { rezepte: backup.recipes.length, fotos: backup.images.length, kb: Math.round(statSync(backupPath).size / 1024) });
  // Rezept löschen, dann Backup einlesen
  await tapEl('.tab[data-tab="recipes"]');
  await sleep(300);
  await tapEl('.rcard.featured .rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await tapEl('.more-btn');
  await page.waitForSelector('.asheet');
  await settle();
  await tapEl('.asheet-btn.destructive');
  await page.waitForSelector('.asheet-head');
  await sleep(500);
  await tapEl('.asheet-btn.destructive');
  await page.waitForSelector('.detail', { state: 'detached', timeout: 4000 });
  await sleep(300);
  check((await js(() => window.__app.state.recipes.length)) === 1, 'Rezept löschen (mit Rückfrage)');
  check((await js(async () => {
    const db = await new Promise((res) => { const q = indexedDB.open('rezeptbuch'); q.onsuccess = () => res(q.result); });
    return new Promise((res) => { const t = db.transaction('images').objectStore('images').count(); t.onsuccess = () => res(t.result); });
  })) === 1, 'Foto des gelöschten Rezepts ist auch weg');
  await tapEl('.tab[data-tab="settings"]');
  await sleep(300);
  await page.locator('.import-btn input').setInputFiles(backupPath);
  await page.waitForFunction(() => window.__app.state.recipes.length === 2, null, { timeout: 5000 }).catch(() => {});
  check((await js(() => window.__app.state.recipes.length)) === 2, 'Backup einlesen holt das Rezept zurück');
  await tapEl('.tab[data-tab="recipes"]');
  await sleep(300);
  await page.waitForFunction(() => [...document.querySelectorAll('.rcard-img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 5000 }).catch(() => {});
  check(await js(() => [...document.querySelectorAll('.rcard-img')].length === 2 && [...document.querySelectorAll('.rcard-img')].every((i) => i.naturalWidth > 0)), 'eingelesenes Rezept hat sein Foto wieder');

  // ===== 12) Offline-Neustart =====
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.__app && window.__app.state.ready, null, { timeout: 10000 }).catch(() => {});
  z = await js(() => ({ ready: !!(window.__app && window.__app.state.ready), n: window.__app ? window.__app.state.recipes.length : 0 }));
  check(z.ready && z.n === 2, 'App startet offline mit allen Rezepten', z);
  await context.setOffline(false);

  // ===== 13) Dunkel =====
  await tapEl('.tab[data-tab="settings"]');
  await sleep(300);
  await shot('16-einstellungen-hell.png');
  await tapEl('.seg button[data-theme="dark"]');
  await sleep(400);
  z = await js(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor, meta: document.querySelector('meta[name="theme-color"]').content }));
  check(z.theme === 'dark' && z.bg === 'rgb(18, 17, 16)' && z.meta === '#121110', 'Dunkel-Modus schaltet um (auch Statusleisten-Farbe)', z);
  await shot('17-einstellungen-dunkel.png');
  await tapEl('.tab[data-tab="recipes"]');
  await sleep(300);
  await shot('18-liste-dunkel.png');
  await toCenter('.rcard:not(.featured)');
  await tapEl('.rcard:not(.featured) .rcard-media');
  await page.waitForSelector('.detail');
  await settle();
  await js(() => (document.querySelector('.detail-scroll').scrollTop = 420));
  await sleep(400);
  await shot('19-detail-dunkel.png');
  await tapEl('.back-btn');
  await page.waitForSelector('.detail', { state: 'detached' });
  await page.reload();
  await page.waitForFunction(() => window.__app && window.__app.state.ready);
  check((await js(() => document.documentElement.dataset.theme)) === 'dark', 'Dunkel bleibt nach Neustart');
  await tapEl('.tab[data-tab="settings"]');
  await tapEl('.seg button[data-theme="system"]');
  await tapEl('.tab[data-tab="recipes"]');

  // ===== 14) Tab-Leiste: aktiver Tab scrollt nach oben =====
  await js(() => (document.querySelector('#screen-recipes .scroller').scrollTop = 300));
  await sleep(300);
  check(await js(() => document.querySelector('#screen-recipes').classList.contains('scrolled')), 'großer Titel wird beim Scrollen zur kleinen Leiste');
  await tapEl('.tab[data-tab="recipes"]');
  await sleep(900);
  check((await js(() => document.querySelector('#screen-recipes .scroller').scrollTop)) < 5, 'Tipp auf aktiven Tab scrollt nach oben');

  check(errors.length === 0, 'keine Fehler in der Konsole', errors.slice(0, 5));
} catch (e) {
  check(false, 'Test abgebrochen: ' + (e && e.message ? e.message.split('\n')[0] : e));
  await shot('zz-abbruch.png').catch(() => {});
  console.log(errors.slice(0, 5));
} finally {
  await browser.close();
  server.close();
  writeFileSync(join(OUT, 'ergebnis.txt'), results.join('\n'));
  console.log(`\n${fails ? fails + ' FEHLER' : 'alles grün'} (${results.length} Prüfungen)`);
  process.exit(fails ? 1 : 0);
}
