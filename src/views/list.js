// Tab „Rezepte“: großer Titel, Suche, Kategorie-Chips, Karten-Raster, Kontextmenü.
import { state, sortedRecipes, categories, toggleFavorite, deleteRecipe, recipeById, subscribe } from '../lib/store.js';
import { imageUrl, cachedUrl } from '../lib/images.js';
import { formatMinutes, ingredientToText } from '../lib/quantity.js';
import { icon } from '../ui/icons.js';
import { esc, h, haptic, toast, animate, EASE, confirmDestructive, shareText, isIOS, isStandalone } from '../ui/util.js';
import { kv } from '../lib/db.js';

let root;
let grid;
let filter = 'Alle';
let query = '';
let hooks = {};

export function placeholderArt(id, cls = '') {
  // feste Farbe je Rezept
  let n = 0;
  for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const hue = [18, 32, 8, 42, 350, 24][n % 6];
  return `<div class="ph ${cls}" style="--h:${hue}">${icon('utensils')}</div>`;
}

export function recipeMeta(r) {
  return [r.category, formatMinutes(r.minutes)].filter(Boolean).join(' · ');
}

function matches(r) {
  if (filter === 'Favoriten' && !r.favorite) return false;
  if (filter !== 'Alle' && filter !== 'Favoriten' && (r.category || '').toLowerCase() !== filter.toLowerCase()) return false;
  if (!query) return true;
  const q = query.toLowerCase();
  const hay = [r.title, r.description, r.category, ...(r.tags || []), ...(r.ingredients || []).map((i) => i.name)]
    .join(' ')
    .toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

function cardHtml(r, featured) {
  const url = cachedUrl(r.imageId, 'thumb');
  return `<article class="rcard${featured ? ' featured' : ''}" data-id="${esc(r.id)}">
    <div class="rcard-media">
      ${r.imageId ? `<img class="rcard-img" alt="" draggable="false" decoding="async" ${url ? `src="${url}"` : ''}>` : placeholderArt(r.id)}
      <button type="button" class="rcard-fav${r.favorite ? ' on' : ''}" aria-label="Favorit" aria-pressed="${r.favorite ? 'true' : 'false'}">${icon('heart')}</button>
    </div>
    <div class="rcard-text">
      ${featured ? '<span class="rcard-eyebrow">Zuletzt hinzugefügt</span>' : ''}
      <h3>${esc(r.title)}</h3>
      <span class="rcard-meta">${esc(recipeMeta(r))}</span>
    </div>
  </article>`;
}

function renderChips() {
  const el = root.querySelector('.chips');
  const cats = categories();
  if (filter !== 'Alle' && filter !== 'Favoriten' && !cats.some((c) => c.toLowerCase() === filter.toLowerCase())) filter = 'Alle';
  const all = ['Alle', 'Favoriten', ...cats];
  el.innerHTML = all
    .map((c) => `<button type="button" class="chip${c === filter ? ' on' : ''}" data-chip="${esc(c)}">${c === 'Favoriten' ? icon('heart') : ''}${esc(c)}</button>`)
    .join('');
}

export function renderList() {
  if (!root) return;
  renderChips();
  const all = sortedRecipes();
  const list = all.filter(matches);
  const featured = !query && filter === 'Alle' && list.length ? list[0] : null;
  const rest = featured ? list.slice(1) : list;
  let html = '';
  if (featured) html += cardHtml(featured, true);
  html += rest.map((r) => cardHtml(r, false)).join('');
  if (!list.length) {
    html = `<div class="empty">
      ${icon(all.length ? 'search' : 'book')}
      <b>${all.length ? 'Nichts gefunden' : 'Noch keine Rezepte'}</b>
      <span>${all.length ? (filter === 'Favoriten' && !query ? 'Tippe auf das Herz eines Rezepts, um es hier zu sammeln.' : 'Versuch es mit einem anderen Wort.') : 'Leg mit „+“ dein erstes Rezept an.'}</span>
    </div>`;
  }
  grid.innerHTML = html;
  // Bilder nachladen, die noch nicht im Zwischenspeicher liegen
  for (const img of grid.querySelectorAll('.rcard-img:not([src])')) {
    const id = img.closest('.rcard').dataset.id;
    const r = recipeById(id);
    imageUrl(r && r.imageId, 'thumb').then((u) => {
      if (u) img.src = u;
    });
  }
  if (hooks.hiddenId) {
    const media = cardMedia(hooks.hiddenId);
    if (media) media.classList.add('is-hidden');
  }
  root.querySelector('.count').textContent = all.length === 1 ? '1 Rezept' : `${all.length} Rezepte`;
}

export function cardMedia(id) {
  return grid ? grid.querySelector(`.rcard[data-id="${CSS.escape(id)}"] .rcard-media`) : null;
}

/** Karte sichtbar machen (vor dem Schrumpfen zurück in die Karte) */
export function ensureCardVisible(id) {
  const media = cardMedia(id);
  if (!media) return null;
  const sc = root.querySelector('.scroller');
  const r = media.getBoundingClientRect();
  const top = 100;
  const bottom = innerHeight - 110;
  if (r.top < top || r.bottom > bottom) {
    sc.scrollTop += r.top - Math.max(top, (innerHeight - r.height) / 2);
  }
  return media;
}

// ---------- Kontextmenü (lange drücken) ----------

async function contextMenu(card, fromTouch = false) {
  const id = card.dataset.id;
  const r = recipeById(id);
  if (!r) return;
  haptic();
  const media = card.querySelector('.rcard-media');
  const rect = media.getBoundingClientRect();
  const items = [
    { act: 'open', label: 'Öffnen', ic: 'book' },
    { act: 'fav', label: r.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten', ic: 'heart' },
    { act: 'edit', label: 'Bearbeiten', ic: 'pencil' },
    { act: 'share', label: 'Teilen', ic: 'share' },
    { act: 'delete', label: 'Löschen', ic: 'trash', destructive: true },
  ];
  const el = h(`<div class="ctx" role="menu">
    <div class="ctx-bg"></div>
    <div class="ctx-preview"></div>
    <div class="ctx-menu">${items.map((i) => `<button type="button" role="menuitem" class="ctx-item${i.destructive ? ' destructive' : ''}" data-act="${i.act}"><span>${esc(i.label)}</span>${icon(i.ic)}</button>`).join('')}</div>
  </div>`);
  document.body.appendChild(el);
  const prev = el.querySelector('.ctx-preview');
  prev.appendChild(media.cloneNode(true));
  prev.querySelector('.rcard-fav')?.remove();
  const size = Math.min(rect.width * 1.12, innerWidth - 48, 300);
  const menu = el.querySelector('.ctx-menu');
  const mh = items.length * 48 + 2;
  let left = rect.left + rect.width / 2 - size / 2;
  left = Math.max(24, Math.min(innerWidth - 24 - size, left));
  let top = rect.top + rect.height / 2 - size / 2;
  const maxTop = innerHeight - 40 - size - 12 - mh;
  top = Math.max(60, Math.min(maxTop, top));
  Object.assign(prev.style, { left: left + 'px', top: top + 'px', width: size + 'px', height: size + 'px' });
  const mw = 250;
  const mLeft = Math.max(16, Math.min(innerWidth - 16 - mw, rect.left + rect.width / 2 - mw / 2));
  Object.assign(menu.style, { left: mLeft + 'px', top: top + size + 12 + 'px', width: mw + 'px' });
  media.classList.add('is-hidden');
  const fromScale = rect.width / size;
  const dx = rect.left - left;
  const dy = rect.top - top;
  animate(el.querySelector('.ctx-bg'), [{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: EASE.fade });
  animate(prev, [{ transform: `translate(${dx}px,${dy}px) scale(${fromScale})` }, { transform: 'none' }], { duration: 520, easing: EASE.spring });
  animate(menu, [{ opacity: 0, transform: 'translateY(-10px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 440, delay: 60, easing: EASE.open });

  // Der Klick, den das Loslassen des Fingers erzeugt, darf das Menü nicht sofort auslösen
  let armed = !fromTouch;
  if (fromTouch) {
    const arm = () => setTimeout(() => (armed = true), 80);
    document.addEventListener('touchend', arm, { once: true });
    document.addEventListener('touchcancel', arm, { once: true });
  }
  const act = await new Promise((resolve) => {
    const pick = (v) => armed && resolve(v);
    el.querySelector('.ctx-bg').addEventListener('click', () => pick(null));
    prev.addEventListener('click', () => pick('open'));
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b) pick(b.dataset.act);
    });
  });
  // Schließen: Vorschau zurück in die Karte (außer beim Öffnen: dann wächst das Rezept aus der Karte)
  animate(menu, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.94)' }], { duration: 220, easing: EASE.close });
  animate(el.querySelector('.ctx-bg'), [{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: EASE.close });
  if (act === 'open') {
    el.remove();
    media.classList.remove('is-hidden');
    hooks.open(id, media);
    return;
  }
  await animate(prev, [{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px) scale(${fromScale})` }], { duration: 380, easing: EASE.close }).done;
  media.classList.remove('is-hidden');
  el.remove();
  if (act === 'fav') {
    const on = await toggleFavorite(id);
    toast(on ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt');
  } else if (act === 'edit') {
    hooks.edit(id);
  } else if (act === 'share') {
    shareRecipe(r);
  } else if (act === 'delete') {
    if (await confirmDestructive(`„${r.title}“ löschen?`, 'Das Rezept und sein Foto werden von diesem Gerät entfernt.', 'Rezept löschen')) {
      await deleteRecipe(id);
      toast('Rezept gelöscht');
    }
  }
}

export function recipeAsText(r, factor = 1) {
  const lines = [r.title, ''];
  if (r.description) lines.push(r.description, '');
  const meta = [formatMinutes(r.minutes), `${(r.servings || 1) * factor} ${(r.servings || 1) * factor === 1 ? 'Portion' : 'Portionen'}`].filter(Boolean);
  lines.push(meta.join(' · '), '', 'Zutaten:');
  for (const i of r.ingredients || []) lines.push('• ' + ingredientToText(i, factor));
  lines.push('', 'Zubereitung:');
  (r.steps || []).forEach((s, i) => lines.push(`${i + 1}. ${s.text}`));
  if (r.notes) lines.push('', 'Tipps:', ...r.notes.split('\n').filter(Boolean).map((t) => '• ' + t));
  return lines.join('\n');
}

export function shareRecipe(r, factor = 1) {
  return shareText(r.title, recipeAsText(r, factor));
}

// ---------- Aufbau ----------

export function mountList(el, h_) {
  root = el;
  hooks = h_;
  el.innerHTML = `
    <header class="nav">
      <div class="nav-bg"></div>
      <div class="nav-title">Rezepte</div>
      <button type="button" class="nav-btn add-btn" aria-label="Neues Rezept">${icon('plus')}</button>
    </header>
    <div class="scroller">
      <div class="large-title"><h1>Rezepte</h1><span class="count"></span></div>
      <div class="install-hint" hidden></div>
      <label class="search">${icon('search')}<input type="search" enterkeyhint="search" placeholder="Rezepte, Zutaten, Tags" autocomplete="off" autocorrect="off" spellcheck="false"><button type="button" class="search-clear" aria-label="Suche leeren" hidden>${icon('x')}</button></label>
      <div class="chips" role="tablist"></div>
      <div class="grid"></div>
    </div>`;
  grid = el.querySelector('.grid');
  const input = el.querySelector('.search input');
  const clearBtn = el.querySelector('.search-clear');
  input.addEventListener('input', () => {
    query = input.value.trim();
    clearBtn.hidden = !input.value;
    renderList();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  clearBtn.addEventListener('click', () => {
    input.value = '';
    query = '';
    clearBtn.hidden = true;
    renderList();
  });
  el.querySelector('.chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]');
    if (!b) return;
    haptic();
    filter = b.dataset.chip;
    renderList();
    b.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  });
  el.querySelector('.add-btn').addEventListener('click', () => hooks.create());

  // Karten: Tippen öffnet, Herz schaltet Favorit, lange drücken = Menü
  let press = null;
  let suppressClick = false;
  grid.addEventListener('click', async (e) => {
    if (suppressClick) {
      suppressClick = false;
      e.preventDefault();
      return;
    }
    const card = e.target.closest('.rcard');
    if (!card) return;
    const fav = e.target.closest('.rcard-fav');
    if (fav) {
      haptic();
      const on = await toggleFavorite(card.dataset.id);
      fav.classList.toggle('on', on);
      fav.setAttribute('aria-pressed', on ? 'true' : 'false');
      animate(fav, [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 420, easing: EASE.spring, fill: 'none' });
      if (filter === 'Favoriten') renderList();
      return;
    }
    hooks.open(card.dataset.id, card.querySelector('.rcard-media'));
  });
  grid.addEventListener(
    'touchstart',
    (e) => {
      const card = e.target.closest('.rcard');
      if (!card || e.touches.length > 1 || e.target.closest('.rcard-fav')) return;
      const t = e.touches[0];
      press = { card, x: t.clientX, y: t.clientY, timer: setTimeout(() => {
        suppressClick = true;
        const still = !!press;
        press = null;
        contextMenu(card, still);
      }, 480) };
    },
    { passive: true },
  );
  const cancelPress = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  grid.addEventListener(
    'touchmove',
    (e) => {
      if (!press) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - press.x, t.clientY - press.y) > 8) cancelPress();
    },
    { passive: true },
  );
  grid.addEventListener('touchend', () => {
    cancelPress();
    // Klick nach langem Drücken unterdrücken, aber nur kurz
    if (suppressClick) setTimeout(() => (suppressClick = false), 400);
  });
  grid.addEventListener('touchcancel', cancelPress);
  grid.addEventListener('contextmenu', (e) => {
    const card = e.target.closest('.rcard');
    if (!card) return;
    e.preventDefault();
    cancelPress();
    contextMenu(card);
  });

  subscribe((what) => {
    if (what === 'recipes' || what === 'all' || what === 'favorite') renderList();
  });
  renderList();
  setupInstallHint(el.querySelector('.install-hint'));
}

async function setupInstallHint(box) {
  if (isStandalone()) return;
  if (await kv.get('hintDismissed')) return;
  box.innerHTML = `<div class="hint-ic">${icon('squarePlus')}</div>
    <div class="hint-txt"><b>Als App installieren</b><span>${isIOS() ? 'In Safari unten auf <em>Teilen</em> tippen, dann <em>Zum Home-Bildschirm</em>. Dann startet das Rezeptbuch im Vollbild und läuft offline.' : 'Im Browser-Menü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.'}</span></div>
    <button type="button" class="hint-close" aria-label="Hinweis schließen">${icon('x')}</button>`;
  box.hidden = false;
  box.querySelector('.hint-close').addEventListener('click', async () => {
    await animate(box, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 260, easing: EASE.close }).done;
    box.hidden = true;
    kv.set('hintDismissed', Date.now());
  });
}

export function setHiddenCard(id) {
  hooks.hiddenId = id;
}

export function scrollListTop() {
  root.querySelector('.scroller').scrollTo({ top: 0, behavior: 'smooth' });
}
