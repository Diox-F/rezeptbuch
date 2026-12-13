// Einstieg: Grundgerüst, Tabs, Design, Service Worker.
import './styles.css';
import { init, state, subscribe } from './lib/store.js';
import { icon } from './ui/icons.js';
import { $, haptic, toast, animate, EASE } from './ui/util.js';
import { mountList, scrollListTop } from './views/list.js';
import { initDetail, openDetail, closeDetail, isDetailOpen, currentDetailId, warmDetail } from './views/detail.js';
import { initEditor, openEditor } from './views/editor.js';
import { openCook } from './views/cook.js';
import { mountShopping } from './views/shopping.js';
import { mountSettings, onShowSettings } from './views/settings.js';

const TABS = [
  { id: 'recipes', label: 'Rezepte', icon: 'book' },
  { id: 'shopping', label: 'Einkaufsliste', icon: 'cart' },
  { id: 'settings', label: 'Einstellungen', icon: 'settings' },
];
let currentTab = 'recipes';

function shell() {
  document.getElementById('app').innerHTML = `
    <div class="stage">
      <main class="tabs">
        ${TABS.map((t) => `<section class="screen" id="screen-${t.id}" data-tab="${t.id}" ${t.id === currentTab ? '' : 'hidden'}></section>`).join('')}
      </main>
      <nav class="tabbar" role="tablist">
        ${TABS.map((t) => `<button type="button" role="tab" class="tab${t.id === currentTab ? ' on' : ''}" data-tab="${t.id}" aria-selected="${t.id === currentTab}">${icon(t.icon)}<span>${t.label}</span><i class="badge" hidden></i></button>`).join('')}
      </nav>
      <div class="layers"></div>
    </div>`;
}

export function showTab(id) {
  if (id === currentTab) return;
  const from = $(`#screen-${currentTab}`);
  const to = $(`#screen-${id}`);
  currentTab = id;
  for (const b of document.querySelectorAll('.tab')) {
    const on = b.dataset.tab === id;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
  }
  from.hidden = true;
  to.hidden = false;
  animate(to, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE.fade, fill: 'none' });
  if (id === 'settings') onShowSettings();
}

function wireTabs() {
  document.querySelector('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (!b) return;
    haptic();
    if (b.dataset.tab === currentTab) {
      // aktiver Tab: nach oben scrollen
      $(`#screen-${currentTab} .scroller`).scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    showTab(b.dataset.tab);
  });
}

/** Großer Titel -> kleine Leiste mit Milchglas beim Scrollen */
function wireLargeTitles() {
  for (const scr of document.querySelectorAll('.screen')) {
    const sc = scr.querySelector('.scroller');
    let on = false;
    sc.addEventListener(
      'scroll',
      () => {
        const s = sc.scrollTop > 38;
        if (s !== on) {
          on = s;
          scr.classList.toggle('scrolled', s);
        }
      },
      { passive: true },
    );
  }
}

function updateBadge() {
  const n = state.shopping.filter((x) => !x.checked).length;
  const b = document.querySelector('.tab[data-tab="shopping"] .badge');
  b.hidden = !n;
  b.textContent = n > 99 ? '99+' : String(n);
}

// ---------- Design ----------
const THEME_COLORS = { light: '#F6F2EC', dark: '#121110' };
function applyTheme() {
  const pref = state.settings.theme || 'system';
  try {
    localStorage.setItem('rb-theme', JSON.stringify(pref));
  } catch { /* egal */ }
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  // Statusleiste/Browserleiste passend färben
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.remove();
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = dark ? THEME_COLORS.dark : THEME_COLORS.light;
  document.head.appendChild(meta);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ---------- Hintergrund schrumpft beim Editor (wie iOS-Blätter) ----------
let stageAnim = null;
function stageIn(ms) {
  const st = document.querySelector('.stage');
  document.body.classList.add('sheet-open');
  stageAnim && stageAnim.cancel();
  stageAnim = animate(st, [{ transform: 'none', borderRadius: '0px' }, { transform: 'translateY(10px) scale(.93)', borderRadius: '14px' }], { duration: ms, easing: EASE.open, fill: 'forwards' });
}
function stageOut(ms) {
  const st = document.querySelector('.stage');
  const from = getComputedStyle(st).transform;
  stageAnim && stageAnim.cancel();
  stageAnim = animate(st, [{ transform: from, borderRadius: '14px' }, { transform: 'none', borderRadius: '0px' }], { duration: ms, easing: EASE.close, fill: 'none' });
  stageAnim.done.then(() => document.body.classList.remove('sheet-open'));
}

// ---------- Service Worker ----------
function registerSW() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      const offer = (w) => {
        toast('Neue Version verfügbar', {
          action: 'Aktualisieren',
          duration: 0,
          onAction: () => w.postMessage({ type: 'SKIP_WAITING' }),
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w &&
          w.addEventListener('statechange', () => {
            if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
          });
      });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {});
      });
    })
    .catch((e) => console.warn('Service Worker', e));
  // Nur bei einem Update neu laden, nicht beim allerersten Start (da übernimmt der Worker nur die Steuerung)
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });
}

// ---------- Start ----------
async function start() {
  shell();
  const layers = document.querySelector('.layers');
  const hooks = {
    open: (id, media) => openDetail(id, media),
    create: async () => {
      const saved = await openEditor(null);
      if (saved && saved.id) setTimeout(() => openDetail(saved.id, null), 60);
    },
    edit: (id) => openEditor(id),
  };
  initEditor({ backgroundIn: stageIn, backgroundOut: stageOut });
  initDetail({
    mount: (el) => layers.appendChild(el),
    edit: (id) => openEditor(id),
    cook: (r, f) => openCook(r, f),
    showTab: (id) => showTab(id),
    onOpenStart: () => document.body.classList.add('detail-open'),
    onCloseEnd: () => document.body.classList.remove('detail-open'),
  });
  try {
    await init();
  } catch (e) {
    console.error(e);
    document.getElementById('app').innerHTML = `<div class="fatal"><b>Speicher nicht verfügbar</b><span>Im privaten Modus von Safari kann das Rezeptbuch nichts speichern. Bitte im normalen Modus öffnen.</span></div>`;
    return;
  }
  applyTheme();
  mountList($('#screen-recipes'), hooks);
  mountShopping($('#screen-shopping'));
  mountSettings($('#screen-settings'));
  wireTabs();
  wireLargeTitles();
  updateBadge();
  subscribe((what) => {
    if (what === 'shopping' || what === 'all') updateBadge();
    if (what === 'settings') applyTheme();
  });
  document.documentElement.classList.add('ready');
  registerSW();
  // erstes Öffnen ohne Stocken: Detailseite kurz nach dem Start einmal verdeckt aufbauen
  setTimeout(() => state.recipes[0] && warmDetail(state.recipes[0].id), 700);
  // Für Tests und Fehlersuche
  window.__app = { state, showTab, openDetail, closeDetail, isDetailOpen, currentDetailId, scrollListTop, version: __APP_VERSION__ };
}

// iOS: Doppeltipp- und Pinch-Zoom sperren (zusätzlich zu touch-action im CSS)
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

start();
