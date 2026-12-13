// Tab „Einkaufsliste“: abhaken (wandert nach unten), nach links wischen zum Löschen, Freitext, Teilen.
import { state, shoppingSorted, toggleShoppingItem, removeShoppingItem, clearCheckedShopping, setShopping, subscribe } from '../lib/store.js';
import { addTextToList, itemLabel, listToText } from '../lib/shopping.js';
import { icon } from '../ui/icons.js';
import { esc, haptic, toast, animate, EASE, shareText, confirmDestructive } from '../ui/util.js';

let root;
let listEl;

function rowHtml(x) {
  const l = itemLabel(x);
  const src = (x.sources || []).map((s) => s.title).join(', ');
  return `<li class="srow${x.checked ? ' on' : ''}" data-id="${esc(x.id)}">
    <div class="srow-del" aria-hidden="true">${icon('trash')}<span>Löschen</span></div>
    <div class="srow-main" role="checkbox" aria-checked="${!!x.checked}" tabindex="0">
      <span class="ing-check">${icon('check')}</span>
      <span class="srow-txt"><span class="srow-name">${l.qty ? `<b>${esc(l.qty)}</b> ` : ''}${esc(l.name)}</span>${src ? `<small>${esc(src)}</small>` : ''}</span>
      <button type="button" class="srow-x" aria-label="Eintrag löschen">${icon('x')}</button>
    </div>
  </li>`;
}

/** Liste neu zeichnen; bewegte Zeilen gleiten an ihren neuen Platz (FLIP) */
export function renderShopping({ animateMoves = false } = {}) {
  if (!root) return;
  const before = new Map();
  if (animateMoves) for (const li of listEl.children) before.set(li.dataset.id, li.getBoundingClientRect().top);
  const items = shoppingSorted();
  const open = items.filter((x) => !x.checked).length;
  const done = items.length - open;
  root.querySelector('.count').textContent = items.length ? `${open} offen${done ? ` · ${done} erledigt` : ''}` : '';
  root.querySelector('.clear-done').hidden = !done;
  root.querySelector('.share-btn').disabled = !open;
  listEl.innerHTML = items.map(rowHtml).join('');
  root.querySelector('.s-empty').hidden = items.length > 0;
  if (animateMoves) {
    for (const li of listEl.children) {
      const t0 = before.get(li.dataset.id);
      if (t0 == null) continue;
      const d = t0 - li.getBoundingClientRect().top;
      if (Math.abs(d) > 1) animate(li, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: EASE.open, fill: 'none' });
    }
  }
}

async function removeRow(li) {
  const id = li.dataset.id;
  const item = state.shopping.find((x) => x.id === id);
  const hgt = li.offsetHeight;
  li.style.height = hgt + 'px';
  await animate(li, [{ height: hgt + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 260, easing: EASE.close }).done;
  await removeShoppingItem(id);
  if (item) {
    toast(`„${item.name}“ gelöscht`, {
      action: 'Rückgängig',
      onAction: () => setShopping([...state.shopping, item]),
    });
  }
}

export function mountShopping(el) {
  root = el;
  el.innerHTML = `
    <header class="nav">
      <div class="nav-bg"></div>
      <div class="nav-title">Einkaufsliste</div>
      <button type="button" class="nav-btn share-btn" aria-label="Liste teilen">${icon('share')}</button>
    </header>
    <div class="scroller">
      <div class="large-title"><h1>Einkaufsliste</h1><span class="count"></span></div>
      <form class="s-add" autocomplete="off">
        <span class="s-add-ic">${icon('plus')}</span>
        <input type="text" placeholder="Artikel hinzufügen, z. B. 500 g Mehl" enterkeyhint="done" autocapitalize="sentences">
      </form>
      <ul class="slist"></ul>
      <div class="s-empty empty" hidden>${icon('basket')}<b>Alles erledigt</b><span>Im Rezept auf „Auf die Einkaufsliste“ tippen oder oben selbst etwas eintragen.</span></div>
      <button type="button" class="btn-plain clear-done" hidden>${icon('trash')}<span>Erledigte löschen</span></button>
    </div>`;
  listEl = el.querySelector('.slist');

  el.querySelector('.s-add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = e.target.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    const { list, added, merged } = addTextToList(state.shopping, text);
    if (!added && !merged) return;
    haptic();
    input.value = '';
    await setShopping(list);
    const first = listEl.querySelector('.srow:not(.on):last-of-type');
    if (added && first) animate(first, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE.fade, fill: 'none' });
  });

  el.querySelector('.share-btn').addEventListener('click', () => shareText('Einkaufsliste', listToText(state.shopping)));
  el.querySelector('.clear-done').addEventListener('click', async () => {
    const n = state.shopping.filter((x) => x.checked).length;
    if (await confirmDestructive('Erledigte löschen?', `${n} abgehakte ${n === 1 ? 'Eintrag wird' : 'Einträge werden'} entfernt.`, 'Erledigte löschen')) {
      await clearCheckedShopping();
    }
  });

  listEl.addEventListener('click', async (e) => {
    const li = e.target.closest('.srow');
    if (!li || li.dataset.swiped) return;
    if (e.target.closest('.srow-x') || e.target.closest('.srow-del')) {
      haptic();
      removeRow(li);
      return;
    }
    haptic();
    li.classList.toggle('on');
    await new Promise((r) => setTimeout(r, 140));
    await toggleShoppingItem(li.dataset.id);
  });
  listEl.addEventListener('keydown', (e) => {
    const li = e.target.closest('.srow');
    if (li && (e.key === ' ' || e.key === 'Enter') && e.target.classList.contains('srow-main')) {
      e.preventDefault();
      toggleShoppingItem(li.dataset.id);
    }
  });

  // nach links wischen
  let g = null;
  listEl.addEventListener(
    'touchstart',
    (e) => {
      const li = e.target.closest('.srow');
      if (!li || e.touches.length !== 1) return;
      const t = e.touches[0];
      const main = li.querySelector('.srow-main');
      const open = li.classList.contains('swiped') ? -92 : 0;
      g = { li, main, x0: t.clientX, y0: t.clientY, mode: null, base: open, dx: 0 };
      // andere offene Zeilen schließen
      for (const o of listEl.querySelectorAll('.srow.swiped')) if (o !== li) closeSwipe(o);
    },
    { passive: true },
  );
  listEl.addEventListener(
    'touchmove',
    (e) => {
      if (!g) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x0;
      const dy = t.clientY - g.y0;
      if (!g.mode) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        g.mode = Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'scroll';
      }
      if (g.mode !== 'swipe') return;
      e.preventDefault();
      let x = Math.min(0, g.base + dx);
      if (x < -92) x = -92 + (x + 92) * 0.6; // Gummiband
      g.dx = x;
      g.main.style.transform = `translateX(${x}px)`;
      g.li.classList.toggle('arm', x < -g.li.offsetWidth * 0.55);
    },
    { passive: false },
  );
  const end = async () => {
    if (!g) return;
    const { li, main, mode, dx } = g;
    g = null;
    if (mode !== 'swipe') return;
    li.dataset.swiped = '1';
    setTimeout(() => delete li.dataset.swiped, 50);
    const from = main.style.transform || 'none';
    if (dx < -li.offsetWidth * 0.55) {
      haptic();
      await animate(main, [{ transform: from }, { transform: `translateX(${-li.offsetWidth}px)` }], { duration: 220, easing: EASE.close }).done;
      removeRow(li);
      return;
    }
    const to = dx < -46 ? -92 : 0;
    main.style.transform = to ? `translateX(${to}px)` : '';
    li.classList.toggle('swiped', !!to);
    li.classList.remove('arm');
    animate(main, [{ transform: from }, { transform: to ? `translateX(${to}px)` : 'none' }], { duration: 320, easing: EASE.spring, fill: 'none' });
  };
  listEl.addEventListener('touchend', end);
  listEl.addEventListener('touchcancel', end);

  subscribe((what) => {
    if (what === 'shopping' || what === 'all') renderShopping({ animateMoves: true });
  });
  renderShopping();
}

function closeSwipe(li) {
  const main = li.querySelector('.srow-main');
  li.classList.remove('swiped');
  const from = main.style.transform || 'none';
  main.style.transform = '';
  animate(main, [{ transform: from }, { transform: 'none' }], { duration: 300, easing: EASE.spring, fill: 'none' });
}
