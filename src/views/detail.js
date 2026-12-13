// Rezept-Detail: wächst aus der Karte (Zoom), schrumpft beim Zurück wieder hinein.
// Zurück per Wischen vom linken Rand oder Herunterziehen ganz oben: Seite folgt dem Finger.
// Animiert werden nur transform und opacity.
import { recipeById, toggleFavorite, addIngredientsToShopping, deleteRecipe, subscribe } from '../lib/store.js';
import { imageUrl, cachedUrl, preload } from '../lib/images.js';
import { formatIngredient, findDuration, formatMinutes, formatDecimal, formatClock } from '../lib/quantity.js';
import { icon } from '../ui/icons.js';
import { esc, h, haptic, toast, animate, EASE, actionSheet, confirmDestructive, nextFrame } from '../ui/util.js';
import { startTimer, findTimer, remaining, onTimersChange } from '../ui/timers.js';
import { cardMedia, ensureCardVisible, placeholderArt, setHiddenCard, shareRecipe } from './list.js';

export const OPEN_MS = 760;
export const CLOSE_MS = 620;
const CARD_RADIUS = 18;

let layer = null; // { el, page, scroll, id, ... }
let hooks = {};
let busy = false;
const checkedByRecipe = new Map();
const servingsByRecipe = new Map();

export function initDetail(h_) {
  hooks = h_;
  subscribe((what) => {
    if (!layer || busy) return;
    if (what === 'recipes' || what === 'all') {
      const r = recipeById(layer.id);
      if (!r) closeDetail({ removed: true });
      else refreshContent();
    } else if (what === 'favorite') {
      updateFav();
    }
  });
  onTimersChange(() => layer && updateTimerChips());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && layer && !busy && !document.querySelector('.sheet-layer, .asheet, .cook')) closeDetail();
  });
}

export const isDetailOpen = () => !!layer;
export const currentDetailId = () => (layer ? layer.id : null);

function factorFor(r) {
  const base = r.servings || 1;
  return (servingsByRecipe.get(r.id) || base) / base;
}

export function currentFactor() {
  const r = layer && recipeById(layer.id);
  return r ? factorFor(r) : 1;
}

function servingsText(n) {
  return `${formatDecimal(n, 1)} ${n === 1 ? 'Portion' : 'Portionen'}`;
}

function ingredientRows(r) {
  const f = factorFor(r);
  const checked = checkedByRecipe.get(r.id) || new Set();
  return (r.ingredients || [])
    .map((ing, i) => {
      const x = formatIngredient(ing, f);
      const on = checked.has(ing.id || i);
      return `<li class="ing${on ? ' on' : ''}" data-k="${esc(ing.id || i)}" role="checkbox" aria-checked="${on}" tabindex="0">
        <span class="ing-check">${icon('check')}</span>
        <span class="ing-qty">${esc(x.qty)}</span>
        <span class="ing-name">${esc(x.name)}${x.note ? ` <small>${esc(x.note)}</small>` : ''}</span>
      </li>`;
    })
    .join('');
}

function stepsHtml(r) {
  return (r.steps || [])
    .map((s, i) => {
      const d = findDuration(s.text);
      const key = `${r.id}:${s.id || i}`;
      return `<li class="step">
        <span class="step-n">${i + 1}</span>
        <div class="step-body"><p>${esc(s.text)}</p>
          ${d ? `<button type="button" class="chip-timer" data-key="${esc(key)}" data-sec="${d.seconds}" data-label="${esc(d.label)}">${icon('timer')}<span>${formatClock(d.seconds)}</span><small>Timer</small></button>` : ''}
        </div>
      </li>`;
    })
    .join('');
}

function nutritionHtml(r) {
  const n = r.nutrition;
  if (!n || !Object.keys(n).some((k) => k !== 'note' && n[k] != null && n[k] !== '')) return '';
  const cells = [
    ['kcal', 'Kalorien', 'kcal'],
    ['protein', 'Eiweiß', 'g'],
    ['carbs', 'Kohlenhydrate', 'g'],
    ['sugar', 'davon Zucker', 'g'],
    ['fat', 'Fett', 'g'],
    ['fiber', 'Ballaststoffe', 'g'],
  ].filter(([k]) => n[k] != null && n[k] !== '');
  return `<section class="d-sec nutri">
    <div class="sec-head"><h2>Nährwerte</h2><span class="sec-sub">pro Portion</span></div>
    <div class="nutri-grid">${cells
      .map(([k, label, unit]) => `<div class="nutri${k === 'kcal' ? ' main' : ''}"><b>${esc(formatDecimal(Number(n[k]), 1))}<small>${unit === 'kcal' ? ' kcal' : ' g'}</small></b><span>${label}</span></div>`)
      .join('')}</div>
    ${n.note ? `<p class="fine">${esc(n.note)}</p>` : ''}
  </section>`;
}

function contentHtml(r) {
  const base = r.servings || 1;
  const cur = servingsByRecipe.get(r.id) || base;
  const kcal = r.nutrition && r.nutrition.kcal;
  const tips = (r.notes || '').split('\n').map((t) => t.trim()).filter(Boolean);
  return `
    <div class="d-head">
      ${r.category ? `<div class="d-eyebrow">${esc(r.category)}</div>` : ''}
      <h1 class="d-title">${esc(r.title)}</h1>
      ${r.description ? `<p class="d-desc">${esc(r.description)}</p>` : ''}
      ${(r.tags || []).length ? `<div class="d-tags">${r.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
    </div>
    <div class="d-stats">
      ${r.minutes ? `<div class="stat">${icon('clock')}<b>${esc(formatMinutes(r.minutes))}</b><span>Zeit</span></div>` : ''}
      <div class="stat">${icon('users')}<b class="stat-serv">${esc(formatDecimal(cur, 1))}</b><span class="stat-serv-l">${cur === 1 ? 'Portion' : 'Portionen'}</span></div>
      ${kcal ? `<div class="stat">${icon('flame')}<b>${esc(formatDecimal(Number(kcal), 0))}</b><span>kcal / Portion</span></div>` : ''}
    </div>
    <section class="d-sec">
      <div class="sec-head"><h2>Zutaten</h2>
        <div class="stepper" role="group" aria-label="Portionen">
          <button type="button" class="step-btn" data-d="-1" aria-label="Weniger Portionen">${icon('minus')}</button>
          <span class="serv-label" aria-live="polite">${esc(servingsText(cur))}</span>
          <button type="button" class="step-btn" data-d="1" aria-label="Mehr Portionen">${icon('plus')}</button>
        </div>
      </div>
      ${(r.ingredients || []).length ? `<ul class="ing-list">${ingredientRows(r)}</ul>
      <button type="button" class="btn-tonal add-shop">${icon('cart')}<span>Auf die Einkaufsliste</span></button>` : '<p class="muted">Noch keine Zutaten eingetragen.</p>'}
    </section>
    ${(r.steps || []).length ? `<section class="d-sec"><h2>Zubereitung</h2><ol class="steps">${stepsHtml(r)}</ol></section>` : ''}
    ${tips.length ? `<section class="d-sec tips"><h2>Tipps</h2><ul>${tips.map((t) => `<li>${icon('sparkles')}<span>${esc(t)}</span></li>`).join('')}</ul></section>` : ''}
    ${nutritionHtml(r)}
    <div class="d-foot"><button type="button" class="btn-plain edit-btn">${icon('pencil')}<span>Rezept bearbeiten</span></button></div>`;
}

function heroHtml(r) {
  if (!r.imageId) return placeholderArt(r.id, 'hero-ph');
  const url = cachedUrl(r.imageId, 'full') || cachedUrl(r.imageId, 'thumb');
  return `<img class="hero-img" alt="${esc(r.title)}" draggable="false" ${url ? `src="${url}"` : ''}>`;
}

function buildLayer(r) {
  const el = h(`<div class="detail" data-id="${esc(r.id)}" role="dialog" aria-modal="true" aria-label="${esc(r.title)}">
    <div class="detail-backdrop"></div>
    <div class="detail-page">
      <div class="detail-scroll">
        <div class="detail-content">
          <div class="hero">${heroHtml(r)}</div>
          <div class="dsheet">${contentHtml(r)}</div>
        </div>
      </div>
      <div class="dnav">
        <div class="dnav-bg"></div>
        <button type="button" class="round-btn back-btn" aria-label="Zurück">${icon('chevronLeft')}</button>
        <div class="dnav-title">${esc(r.title)}</div>
        <button type="button" class="round-btn fav-btn${r.favorite ? ' on' : ''}" aria-label="Favorit" aria-pressed="${r.favorite ? 'true' : 'false'}">${icon('heart')}</button>
        <button type="button" class="round-btn more-btn" aria-label="Mehr">${icon('ellipsis')}</button>
      </div>
      <div class="cook-wrap"><button type="button" class="cook-btn">${icon('chef')}<span>Jetzt kochen</span></button></div>
    </div>
  </div>`);
  return el;
}

function wire(L) {
  const { el, scroll } = L;
  el.querySelector('.back-btn').addEventListener('click', () => closeDetail());
  el.querySelector('.fav-btn').addEventListener('click', async (e) => {
    haptic();
    await toggleFavorite(L.id);
    const b = e.currentTarget;
    animate(b.querySelector('svg'), [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 420, easing: EASE.spring, fill: 'none' });
  });
  el.querySelector('.more-btn').addEventListener('click', () => moreMenu());
  el.querySelector('.cook-btn').addEventListener('click', () => {
    const r = recipeById(L.id);
    if (r) hooks.cook(r, factorFor(r));
  });
  // Inhalt: ein Klick-Listener für alles
  el.querySelector('.dsheet').addEventListener('click', (e) => {
    const r = recipeById(L.id);
    if (!r) return;
    const stepBtn = e.target.closest('.step-btn');
    if (stepBtn) return changeServings(r, Number(stepBtn.dataset.d));
    const ing = e.target.closest('.ing');
    if (ing) return toggleIngredient(r, ing);
    if (e.target.closest('.add-shop')) return addToShopping(r);
    const tb = e.target.closest('.chip-timer');
    if (tb) {
      startTimer({ key: tb.dataset.key, label: `${tb.dataset.label} · ${r.title}`, seconds: Number(tb.dataset.sec), recipe: r.id });
      updateTimerChips();
      return;
    }
    if (e.target.closest('.edit-btn')) return hooks.edit(L.id);
  });
  el.querySelector('.dsheet').addEventListener('keydown', (e) => {
    const ing = e.target.closest('.ing');
    if (ing && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      toggleIngredient(recipeById(L.id), ing);
    }
  });
  // Kopfleiste wird beim Scrollen fest (Milchglas + Titel)
  let solid = false;
  scroll.addEventListener(
    'scroll',
    () => {
      const s = scroll.scrollTop > L.heroH - 100;
      if (s !== solid) {
        solid = s;
        L.el.classList.toggle('solid', s);
      }
    },
    { passive: true },
  );
  setupGestures(L);
}

function changeServings(r, d) {
  const base = r.servings || 1;
  const cur = servingsByRecipe.get(r.id) || base;
  let next = cur + d;
  if (cur < 1 && d > 0) next = 1;
  if (next < 1) next = cur > 0.5 ? 0.5 : cur; // eine halbe Portion als kleinste Menge
  next = Math.min(99, next);
  if (next === cur) return;
  haptic();
  servingsByRecipe.set(r.id, next);
  const root = layer.el;
  root.querySelector('.serv-label').textContent = servingsText(next);
  root.querySelector('.stat-serv').textContent = formatDecimal(next, 1);
  root.querySelector('.stat-serv-l').textContent = next === 1 ? 'Portion' : 'Portionen';
  // Mengen live umrechnen (nur die Texte tauschen, kurz aufblenden)
  const f = next / base;
  const rows = root.querySelectorAll('.ing');
  (r.ingredients || []).forEach((ing, i) => {
    const row = rows[i];
    if (!row) return;
    const x = formatIngredient(ing, f);
    const q = row.querySelector('.ing-qty');
    const n = row.querySelector('.ing-name');
    if (q.textContent !== x.qty) {
      q.textContent = x.qty;
      animate(q, [{ opacity: 0.25, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE.fade, fill: 'none' });
    }
    const nameHtml = `${esc(x.name)}${x.note ? ` <small>${esc(x.note)}</small>` : ''}`;
    if (n.innerHTML !== nameHtml) n.innerHTML = nameHtml;
  });
}

function toggleIngredient(r, row) {
  haptic();
  const k = row.dataset.k;
  const set = checkedByRecipe.get(r.id) || new Set();
  const key = isNaN(Number(k)) ? k : (r.ingredients[Number(k)] && r.ingredients[Number(k)].id) || Number(k);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  checkedByRecipe.set(r.id, set);
  const on = set.has(key);
  row.classList.toggle('on', on);
  row.setAttribute('aria-checked', on);
  const c = row.querySelector('.ing-check');
  if (on) animate(c, [{ transform: 'scale(.6)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 380, easing: EASE.spring, fill: 'none' });
}

async function addToShopping(r) {
  const f = factorFor(r);
  const checked = checkedByRecipe.get(r.id) || new Set();
  const list = (r.ingredients || []).filter((ing, i) => !checked.has(ing.id || i));
  if (!list.length) {
    toast('Alle Zutaten sind abgehakt – du hast schon alles.');
    return;
  }
  const items = list.map((ing) => {
    const top = ing.amountMax ?? ing.amount;
    return { name: ing.name, amount: top == null ? null : top * f, unit: ing.unit, note: '' };
  });
  haptic();
  await addIngredientsToShopping(items, { id: r.id, title: r.title });
  const btn = layer && layer.el.querySelector('.add-shop');
  if (btn) {
    btn.classList.add('done');
    btn.querySelector('span').textContent = 'Auf der Einkaufsliste';
    setTimeout(() => {
      btn.classList.remove('done');
      btn.querySelector('span').textContent = 'Auf die Einkaufsliste';
    }, 2200);
  }
  const n = items.length;
  toast(`${n} ${n === 1 ? 'Zutat' : 'Zutaten'} auf der Einkaufsliste${checked.size ? ' (ohne abgehakte)' : ''}`, {
    action: 'Ansehen',
    onAction: async () => {
      await closeDetail();
      hooks.showTab('shopping');
    },
  });
}

async function moreMenu() {
  const r = recipeById(layer.id);
  if (!r) return;
  const v = await actionSheet({
    options: [
      { label: 'Bearbeiten', value: 'edit', icon: 'pencil' },
      { label: 'Teilen', value: 'share', icon: 'share' },
      { label: 'Kochmodus', value: 'cook', icon: 'chef' },
      { label: 'Löschen', value: 'delete', icon: 'trash', destructive: true },
    ],
  });
  if (v === 'edit') hooks.edit(r.id);
  else if (v === 'share') shareRecipe(r, factorFor(r));
  else if (v === 'cook') hooks.cook(r, factorFor(r));
  else if (v === 'delete') {
    if (await confirmDestructive(`„${r.title}“ löschen?`, 'Das Rezept und sein Foto werden von diesem Gerät entfernt.', 'Rezept löschen')) {
      await deleteRecipe(r.id); // schließt die Seite über subscribe
      toast('Rezept gelöscht');
    }
  }
}

function updateFav() {
  const r = recipeById(layer.id);
  const b = layer.el.querySelector('.fav-btn');
  if (r && b) {
    b.classList.toggle('on', !!r.favorite);
    b.setAttribute('aria-pressed', r.favorite ? 'true' : 'false');
  }
}

function updateTimerChips() {
  for (const b of layer.el.querySelectorAll('.chip-timer')) {
    const t = findTimer(b.dataset.key);
    b.classList.toggle('running', !!t && !t.done);
    b.querySelector('span').textContent = formatClock(t ? remaining(t) : Number(b.dataset.sec));
    b.querySelector('small').textContent = t ? (t.done ? 'Fertig' : t.paused ? 'Pause' : 'läuft') : 'Timer';
  }
}

function refreshContent() {
  const r = recipeById(layer.id);
  const top = layer.scroll.scrollTop;
  layer.el.querySelector('.dsheet').innerHTML = contentHtml(r);
  layer.el.querySelector('.dnav-title').textContent = r.title;
  const hero = layer.el.querySelector('.hero');
  hero.innerHTML = heroHtml(r);
  loadFull(r);
  updateFav();
  updateTimerChips();
  layer.scroll.scrollTop = top;
}

async function loadFull(r) {
  if (!r.imageId) return;
  const img = layer && layer.el.querySelector('.hero-img');
  if (!img) return;
  if (!img.getAttribute('src')) img.src = (await imageUrl(r.imageId, 'thumb')) || '';
  const full = await imageUrl(r.imageId, 'full');
  if (full && img.src !== full) {
    await preload(full);
    if (img.isConnected) img.src = full;
  }
}

// ---------- Öffnen ----------

export async function openDetail(id, source) {
  if (busy || layer) return;
  const r = recipeById(id);
  if (!r) return;
  busy = true;
  // Vorschaubild sicher dekodiert, bevor die Animation startet
  if (r.imageId) {
    const thumb = await imageUrl(r.imageId, 'thumb');
    await preload(thumb);
  }
  const el = buildLayer(r);
  const L = {
    el,
    id,
    page: el.querySelector('.detail-page'),
    scroll: el.querySelector('.detail-scroll'),
    content: el.querySelector('.detail-content'),
    backdrop: el.querySelector('.detail-backdrop'),
    heroH: innerWidth,
  };
  layer = L;
  hooks.mount(el);
  wire(L);
  updateTimerChips();
  const W = innerWidth;
  L.heroH = el.querySelector('.hero').offsetHeight || W;
  const fades = [el.querySelector('.dsheet'), el.querySelector('.dnav'), el.querySelector('.cook-wrap')];
  const heroEl = el.querySelector('.hero');
  const src = source && source.isConnected ? source.getBoundingClientRect() : null;
  hooks.onOpenStart && hooks.onOpenStart();
  if (src && src.width > 0) {
    const k = src.width / W;
    heroEl.style.borderRadius = CARD_RADIUS / k + 'px';
    source.classList.add('is-hidden');
    setHiddenCard(id);
    el.classList.add('animating');
    const anims = [
      animate(L.page, [{ transform: `translate(${src.left}px, ${src.top}px) scale(${k})` }, { transform: 'none' }], { duration: OPEN_MS, easing: EASE.open }),
      animate(L.backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.7, easing: EASE.fade }),
      animate(fades[0], [{ opacity: 0.001, transform: 'translateY(70px)' }, { opacity: 0.001, offset: 0.18 }, { opacity: 1, transform: 'none' }], { duration: OPEN_MS, easing: EASE.open }),
      animate(fades[1], [{ opacity: 0.001 }, { opacity: 0.001, offset: 0.45 }, { opacity: 1 }], { duration: OPEN_MS, easing: 'linear' }),
      animate(fades[2], [{ opacity: 0.001, transform: 'translateY(40px)' }, { opacity: 0.001, offset: 0.4 }, { opacity: 1, transform: 'none' }], { duration: OPEN_MS, easing: EASE.open }),
    ];
    // Vorlauf: zwei Bilder lang am Startpunkt halten, damit Aufbau und Malen der neuen Seite
    // nicht in die Bewegung fallen (sonst stockt das erste Bild)
    anims.forEach((a) => a.pause());
    await nextFrame();
    await nextFrame();
    anims.forEach((a) => a.play());
    await Promise.all(anims.map((a) => a.done));
    anims.forEach((a) => a.cancel());
    el.classList.remove('animating');
    heroEl.style.borderRadius = '';
  } else {
    // ohne Karte (z. B. neues Rezept): von rechts hereinschieben
    const anims = [
      animate(L.page, [{ transform: `translateX(${W}px)` }, { transform: 'none' }], { duration: OPEN_MS * 0.8, easing: EASE.open }),
      animate(L.backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.6, easing: EASE.fade }),
    ];
    await Promise.all(anims.map((a) => a.done));
    anims.forEach((a) => a.cancel());
  }
  busy = false;
  hooks.onOpenEnd && hooks.onOpenEnd();
  loadFull(r);
}

/**
 * Vorwärmen: Die Detailseite einmal fast unsichtbar aufbauen und malen lassen (Schriften, Stile,
 * Bild-Dekodierung). Ohne das stockt das allererste Öffnen nach dem Start kurz (ein Bild ~70 ms).
 */
export async function warmDetail(id) {
  const r = recipeById(id);
  if (!r || layer || busy) return;
  if (r.imageId) await preload(await imageUrl(r.imageId, 'thumb')).catch(() => {});
  if (layer || busy) return;
  const el = buildLayer(r);
  el.classList.add('warming');
  el.setAttribute('aria-hidden', 'true');
  el.removeAttribute('role');
  document.body.appendChild(el);
  await nextFrame();
  await nextFrame();
  await nextFrame();
  el.remove();
}

// ---------- Schließen ----------

function currentTransform(el) {
  const t = getComputedStyle(el).transform;
  return t && t !== 'none' ? t : 'none';
}

export async function closeDetail({ removed = false, fromDrag = false, fast = false } = {}) {
  if (!layer || (busy && !fromDrag)) return;
  busy = true;
  const L = layer;
  const W = innerWidth;
  const from = currentTransform(L.page);
  const fromBackdrop = getComputedStyle(L.backdrop).opacity;
  hooks.onCloseStart && hooks.onCloseStart();
  const media = removed ? null : ensureCardVisible(L.id) || cardMedia(L.id);
  const fades = [L.el.querySelector('.dsheet'), L.el.querySelector('.dnav'), L.el.querySelector('.cook-wrap')];
  const heroEl = L.el.querySelector('.hero');
  const target = media ? media.getBoundingClientRect() : null;
  const dur = fast ? CLOSE_MS * 0.6 : CLOSE_MS;
  let anims;
  if (target && target.width > 0 && target.bottom > 0 && target.top < innerHeight) {
    // Scroll-Position in eine Verschiebung umwandeln, damit das Bild nicht abgeschnitten wird
    const st = L.scroll.scrollTop;
    L.el.classList.add('closing');
    L.el.classList.remove('dragging');
    L.scroll.scrollTop = 0;
    L.content.style.transform = `translateY(${-st}px)`;
    const k = target.width / W;
    heroEl.style.borderRadius = CARD_RADIUS / k + 'px';
    const to = `translate(${target.left}px, ${target.top + st * k}px) scale(${k})`;
    anims = [
      animate(L.page, [{ transform: from }, { transform: to }], { duration: dur, easing: EASE.close }),
      animate(L.backdrop, [{ opacity: fromBackdrop }, { opacity: 0 }], { duration: dur, easing: EASE.close }),
      animate(fades[0], [{ opacity: 1 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], { duration: dur, easing: 'linear' }),
      animate(fades[1], [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], { duration: dur, easing: 'linear' }),
      animate(fades[2], [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], { duration: dur, easing: 'linear' }),
    ];
  } else {
    anims = [
      animate(L.page, [{ transform: from, opacity: 1 }, { transform: `translateX(${W * 0.6}px) scale(.9)`, opacity: 0 }], { duration: dur * 0.8, easing: EASE.close }),
      animate(L.backdrop, [{ opacity: fromBackdrop }, { opacity: 0 }], { duration: dur * 0.8, easing: EASE.close }),
    ];
  }
  await Promise.all(anims.map((a) => a.done));
  setHiddenCard(null);
  if (media) media.classList.remove('is-hidden');
  L.el.remove();
  layer = null;
  busy = false;
  hooks.onCloseEnd && hooks.onCloseEnd();
}

// ---------- Gesten ----------

function setupGestures(L) {
  const { page, scroll, backdrop } = L;
  let g = null;
  const W = () => innerWidth;
  const H = () => innerHeight;

  page.addEventListener(
    'touchstart',
    (e) => {
      if (busy || e.touches.length !== 1) {
        g = null;
        return;
      }
      const t = e.touches[0];
      g = { x0: t.clientX, y0: t.clientY, mode: null, edge: t.clientX < 28, atTop: scroll.scrollTop <= 0, samples: [{ x: t.clientX, y: t.clientY, t: performance.now() }] };
    },
    { passive: true },
  );

  page.addEventListener(
    'touchmove',
    (e) => {
      if (!g || busy) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x0;
      const dy = t.clientY - g.y0;
      if (g.mode === null) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (g.edge && dx > 0 && Math.abs(dx) > Math.abs(dy)) g.mode = 'edge';
        else if (g.atTop && scroll.scrollTop <= 0 && dy > 0 && Math.abs(dy) > Math.abs(dx)) g.mode = 'pull';
        else g.mode = 'none';
        if (g.mode !== 'none') {
          L.el.classList.add('dragging');
          // Ausgangspunkt neu setzen, damit es nicht springt
          g.x0 = t.clientX - Math.sign(dx) * Math.min(Math.abs(dx), 6);
          g.y0 = t.clientY - Math.sign(dy) * Math.min(Math.abs(dy), 6);
        }
      }
      if (g.mode === 'none') return;
      e.preventDefault();
      const ddx = t.clientX - g.x0;
      const ddy = t.clientY - g.y0;
      g.samples.push({ x: t.clientX, y: t.clientY, t: performance.now() });
      if (g.samples.length > 6) g.samples.shift();
      let p;
      let tx;
      let ty;
      if (g.mode === 'edge') {
        p = Math.max(0, Math.min(1, ddx / W()));
        tx = ddx * 0.55;
        ty = ddy * 0.25;
      } else {
        p = Math.max(0, Math.min(1, ddy / (H() * 0.55)));
        tx = ddx * 0.25;
        ty = ddy * 0.5;
      }
      const s = 1 - 0.22 * p;
      const ox = (W() * (1 - s)) / 2;
      const oy = g.mode === 'edge' ? (H() * (1 - s)) / 2 : (H() * (1 - s)) * 0.2;
      g.p = p;
      page.style.transform = `translate(${ox + tx}px, ${oy + ty}px) scale(${s})`;
      backdrop.style.opacity = String(1 - p * 0.9);
    },
    { passive: false },
  );

  const end = async () => {
    if (!g || !g.mode || g.mode === 'none') {
      g = null;
      return;
    }
    const s = g.samples;
    const a = s[0];
    const b = s[s.length - 1];
    const dt = Math.max(1, b.t - a.t);
    const v = g.mode === 'edge' ? (b.x - a.x) / dt : (b.y - a.y) / dt;
    const p = g.p || 0;
    g = null;
    if (p > 0.22 || v > 0.55) {
      haptic();
      await closeDetail({ fromDrag: true });
      return;
    }
    // zurückfedern
    busy = true;
    const from = currentTransform(page);
    const bo = backdrop.style.opacity || '1';
    page.style.transform = '';
    backdrop.style.opacity = '';
    const an = [
      animate(page, [{ transform: from }, { transform: 'none' }], { duration: 420, easing: EASE.spring }),
      animate(backdrop, [{ opacity: bo }, { opacity: 1 }], { duration: 420, easing: EASE.spring }),
    ];
    await Promise.all(an.map((x) => x.done));
    an.forEach((x) => x.cancel());
    L.el.classList.remove('dragging');
    busy = false;
  };
  page.addEventListener('touchend', end);
  page.addEventListener('touchcancel', end);
}

/** Für Tests: Detail sofort schließen */
export function _forceClose() {
  if (layer) {
    layer.el.remove();
    layer = null;
    busy = false;
    setHiddenCard(null);
  }
}

export { nextFrame };
