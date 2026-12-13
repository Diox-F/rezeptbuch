// Rezept-Editor als Blatt von unten. Hintergrund schrumpft leicht (wie iOS).
// Zutaten als Textzeilen (werden automatisch erkannt), Schritte als wachsende Textfelder.
import { recipeById, saveRecipe, deleteRecipe, categories, ingredientsFromLines } from '../lib/store.js';
import { processImage, saveImage, deleteImage, imageUrl } from '../lib/images.js';
import { parseIngredientLine, ingredientToText, formatIngredient } from '../lib/quantity.js';
import { newId } from '../lib/shopping.js';
import { icon } from '../ui/icons.js';
import { esc, h, haptic, toast, animate, EASE, actionSheet, confirmDestructive, autoGrow } from '../ui/util.js';

const DEFAULT_CATS = ['Frühstück', 'Snack', 'Hauptgericht', 'Salat', 'Suppe', 'Beilage', 'Dessert', 'Backen', 'Getränk'];
const OPEN_MS = 560;
const CLOSE_MS = 420;

let hooks = {};
export function initEditor(h_) {
  hooks = h_;
}

function parsedHint(line) {
  const p = parseIngredientLine(line);
  if (!p.name) return '';
  const f = formatIngredient(p, 1);
  return [f.qty ? `<b>${esc(f.qty)}</b>` : '<b class="dim">ohne Menge</b>', esc(f.name), f.note ? `<i>${esc(f.note)}</i>` : ''].filter(Boolean).join(' · ');
}

function ingRow(text = '') {
  return `<div class="ed-row ing-row">
    <span class="drag-dot"></span>
    <div class="ed-row-main"><input class="ing-input" type="text" value="${esc(text)}" placeholder="z. B. 150 g Joghurt, gut gekühlt" enterkeyhint="next" autocomplete="off" autocapitalize="sentences">
    <div class="ing-parsed">${parsedHint(text)}</div></div>
    <button type="button" class="row-del" aria-label="Zeile entfernen">${icon('x')}</button>
  </div>`;
}

function stepRow(text = '', n = 1) {
  return `<div class="ed-row step-row">
    <span class="step-n">${n}</span>
    <textarea class="step-input" rows="1" placeholder="Was ist zu tun?" enterkeyhint="next">${esc(text)}</textarea>
    <button type="button" class="row-del" aria-label="Schritt entfernen">${icon('x')}</button>
  </div>`;
}

function numField(name, label, value, unit) {
  return `<label class="nf"><span>${label}</span><span class="nf-in"><input type="text" inputmode="decimal" name="${name}" value="${value ?? ''}" placeholder="–"><em>${unit}</em></span></label>`;
}

/** Editor öffnen; gibt das gespeicherte Rezept zurück (oder null) */
export function openEditor(id = null) {
  return new Promise(async (resolve) => {
    const orig = id ? recipeById(id) : null;
    const r = orig
      ? JSON.parse(JSON.stringify(orig))
      : { title: '', description: '', category: '', tags: [], servings: 2, minutes: '', ingredients: [], steps: [], notes: '', nutrition: {} };
    let photo = { changed: false, processed: null, previewUrl: r.imageId ? await imageUrl(r.imageId, 'full') : null, removed: false };
    const cats = [...new Set([...DEFAULT_CATS, ...categories()])];
    const n = r.nutrition || {};
    const ingLines = (r.ingredients || []).map((i) => i.line || ingredientToText(i, 1));
    const el = h(`<div class="sheet-layer" role="dialog" aria-modal="true" aria-label="${orig ? 'Rezept bearbeiten' : 'Neues Rezept'}">
      <div class="sheet-dim"></div>
      <div class="sheet">
        <div class="sheet-head">
          <div class="grabber"></div>
          <button type="button" class="head-btn cancel">Abbrechen</button>
          <b class="sheet-title">${orig ? 'Bearbeiten' : 'Neues Rezept'}</b>
          <button type="button" class="head-btn save">Sichern</button>
        </div>
        <div class="sheet-body">
          <div class="ed-photo${photo.previewUrl ? ' has' : ''}">
            <img alt="" ${photo.previewUrl ? `src="${photo.previewUrl}"` : ''}>
            <div class="ed-photo-empty">${icon('camera')}<b>Foto hinzufügen</b><span>Kamera oder Mediathek</span></div>
            <button type="button" class="ed-photo-btn">${icon('image')}<span>${photo.previewUrl ? 'Foto ändern' : 'Foto wählen'}</span></button>
            <input type="file" accept="image/*" class="ed-file" hidden>
          </div>
          <div class="ed-group">
            <input class="ed-title" name="title" type="text" placeholder="Name des Rezepts" value="${esc(r.title)}" autocomplete="off" enterkeyhint="next">
            <textarea class="ed-desc" name="description" rows="2" placeholder="Kurze Beschreibung (optional)">${esc(r.description || '')}</textarea>
          </div>
          <div class="ed-label">Kategorie</div>
          <div class="ed-cats">${cats.map((c) => `<button type="button" class="chip${c === r.category ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}<button type="button" class="chip chip-own" data-cat="">${icon('plus')}Eigene</button></div>
          <input class="ed-cat-own" type="text" placeholder="Eigene Kategorie" value="${cats.includes(r.category) || !r.category ? '' : esc(r.category)}" ${cats.includes(r.category) || !r.category ? 'hidden' : ''} autocomplete="off">
          <div class="ed-group ed-grid2">
            <label class="nf"><span>Zeit</span><span class="nf-in"><input type="text" inputmode="numeric" name="minutes" value="${esc(r.minutes || '')}" placeholder="–"><em>Min.</em></span></label>
            <div class="nf"><span>Portionen</span><div class="stepper small"><button type="button" class="step-btn" data-d="-1" aria-label="Weniger">${icon('minus')}</button><b class="ed-serv">${r.servings || 1}</b><button type="button" class="step-btn" data-d="1" aria-label="Mehr">${icon('plus')}</button></div></div>
          </div>
          <div class="ed-group"><label class="nf wide"><span>Schlagwörter</span><input type="text" name="tags" value="${esc((r.tags || []).join(', '))}" placeholder="z. B. Abends, Schnell" autocomplete="off"></label></div>

          <div class="ed-label">Zutaten <small>eine pro Zeile – Mengen werden erkannt</small></div>
          <div class="ed-group ed-ings">${(ingLines.length ? ingLines : ['']).map((t) => ingRow(t)).join('')}</div>
          <button type="button" class="ed-add add-ing">${icon('plus')}<span>Zutat hinzufügen</span></button>

          <div class="ed-label">Zubereitung</div>
          <div class="ed-group ed-steps">${((r.steps || []).length ? r.steps.map((s) => s.text) : ['']).map((t, i) => stepRow(t, i + 1)).join('')}</div>
          <button type="button" class="ed-add add-step">${icon('plus')}<span>Schritt hinzufügen</span></button>

          <div class="ed-label">Tipps</div>
          <div class="ed-group"><textarea class="ed-notes" name="notes" rows="2" placeholder="Ein Tipp pro Zeile (optional)">${esc(r.notes || '')}</textarea></div>

          <details class="ed-nutri"${Object.keys(n).some((k) => k !== 'note' && n[k] != null && n[k] !== '') ? ' open' : ''}>
            <summary class="ed-label">Nährwerte pro Portion <small>optional</small>${icon('chevronRight')}</summary>
            <div class="ed-group ed-grid2">
              ${numField('kcal', 'Kalorien', n.kcal, 'kcal')}
              ${numField('protein', 'Eiweiß', n.protein, 'g')}
              ${numField('carbs', 'Kohlenhydrate', n.carbs, 'g')}
              ${numField('sugar', 'davon Zucker', n.sugar, 'g')}
              ${numField('fat', 'Fett', n.fat, 'g')}
              ${numField('fiber', 'Ballaststoffe', n.fiber, 'g')}
            </div>
          </details>
          ${orig ? `<button type="button" class="ed-delete">${icon('trash')}<span>Rezept löschen</span></button>` : ''}
          <div class="sheet-bottom-space"></div>
        </div>
      </div>
    </div>`);
    document.body.appendChild(el);
    const sheet = el.querySelector('.sheet');
    const dim = el.querySelector('.sheet-dim');
    const body = el.querySelector('.sheet-body');
    let dirty = false;
    let closing = false;
    let servings = r.servings || 1;
    const markDirty = () => (dirty = true);
    el.addEventListener('input', markDirty);

    body.querySelectorAll('textarea').forEach(autoGrow);
    requestAnimationFrame(() => body.querySelectorAll('textarea').forEach(autoGrow));
    body.addEventListener('input', (e) => {
      if (e.target.tagName === 'TEXTAREA') autoGrow(e.target);
      if (e.target.classList.contains('ing-input')) {
        e.target.closest('.ing-row').querySelector('.ing-parsed').innerHTML = parsedHint(e.target.value);
      }
    });

    // --- Öffnen ---
    hooks.backgroundIn && hooks.backgroundIn(OPEN_MS);
    // fill: 'backwards' – nach dem Ende gilt wieder das CSS, damit das Ziehen per style.transform wirkt
    animate(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: EASE.fade, fill: 'backwards' });
    animate(sheet, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: OPEN_MS, easing: EASE.open, fill: 'backwards' }).done.then(() => {
      if (!orig) el.querySelector('.ed-title').focus({ preventScroll: true });
    });

    async function close(result) {
      if (closing) return;
      closing = true;
      document.activeElement && document.activeElement.blur && document.activeElement.blur();
      const from = getComputedStyle(sheet).transform;
      sheet.style.transform = '';
      hooks.backgroundOut && hooks.backgroundOut(CLOSE_MS);
      animate(dim, [{ opacity: getComputedStyle(dim).opacity }, { opacity: 0 }], { duration: CLOSE_MS, easing: EASE.close });
      await animate(sheet, [{ transform: from === 'none' ? 'none' : from }, { transform: 'translateY(100%)' }], { duration: CLOSE_MS, easing: EASE.close }).done;
      el.remove();
      resolve(result);
    }

    async function askDiscard() {
      if (!dirty) return true;
      const v = await actionSheet({
        message: 'Möchtest du deine Änderungen verwerfen?',
        options: [{ label: 'Änderungen verwerfen', value: 'discard', destructive: true }],
        cancel: 'Weiter bearbeiten',
      });
      return v === 'discard';
    }

    el.querySelector('.cancel').addEventListener('click', async () => {
      if (await askDiscard()) close(null);
    });
    dim.addEventListener('click', async () => {
      if (await askDiscard()) close(null);
    });

    // --- Foto ---
    const fileInput = el.querySelector('.ed-file');
    const photoBox = el.querySelector('.ed-photo');
    const pickPhoto = async () => {
      if (photo.previewUrl) {
        const v = await actionSheet({
          options: [
            { label: 'Anderes Foto wählen', value: 'pick', icon: 'image' },
            { label: 'Foto entfernen', value: 'remove', icon: 'trash', destructive: true },
          ],
        });
        if (v === 'remove') {
          photo = { changed: true, processed: null, previewUrl: null, removed: true };
          photoBox.classList.remove('has');
          photoBox.querySelector('img').removeAttribute('src');
          photoBox.querySelector('.ed-photo-btn span').textContent = 'Foto wählen';
          dirty = true;
          return;
        }
        if (v !== 'pick') return;
      }
      fileInput.click();
    };
    el.querySelector('.ed-photo-btn').addEventListener('click', pickPhoto);
    el.querySelector('.ed-photo-empty').addEventListener('click', pickPhoto);
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!f) return;
      photoBox.classList.add('loading');
      try {
        const processed = await processImage(f);
        const url = URL.createObjectURL(new Blob([processed.full], { type: processed.fullType }));
        photo = { changed: true, processed, previewUrl: url, removed: false };
        const img = photoBox.querySelector('img');
        img.src = url;
        await img.decode().catch(() => {});
        photoBox.classList.add('has');
        photoBox.querySelector('.ed-photo-btn span').textContent = 'Foto ändern';
        animate(img, [{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE.fade, fill: 'none' });
        dirty = true;
      } catch (e) {
        toast('Das Foto konnte nicht geladen werden.');
      } finally {
        photoBox.classList.remove('loading');
      }
    });

    // --- Kategorie ---
    const ownInput = el.querySelector('.ed-cat-own');
    let category = r.category || '';
    el.querySelector('.ed-cats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      haptic();
      el.querySelectorAll('.ed-cats .chip').forEach((c) => c.classList.remove('on'));
      dirty = true;
      if (b.classList.contains('chip-own')) {
        b.classList.add('on');
        ownInput.hidden = false;
        ownInput.focus();
        category = ownInput.value.trim();
      } else if (category === b.dataset.cat) {
        category = '';
        ownInput.hidden = true;
      } else {
        b.classList.add('on');
        category = b.dataset.cat;
        ownInput.hidden = true;
      }
    });
    ownInput.addEventListener('input', () => (category = ownInput.value.trim()));

    // --- Portionen ---
    el.querySelector('.ed-grid2 .stepper').addEventListener('click', (e) => {
      const b = e.target.closest('.step-btn');
      if (!b) return;
      haptic();
      servings = Math.max(1, Math.min(99, servings + Number(b.dataset.d)));
      el.querySelector('.ed-serv').textContent = servings;
      dirty = true;
    });

    // --- Zutaten ---
    const ings = el.querySelector('.ed-ings');
    const addIngRow = (after, text = '', focus = true) => {
      const row = h(ingRow(text));
      if (after) after.after(row);
      else ings.appendChild(row);
      animate(row, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE.fade, fill: 'none' });
      if (focus) row.querySelector('input').focus();
      return row;
    };
    el.querySelector('.add-ing').addEventListener('click', () => addIngRow(null));
    ings.addEventListener('keydown', (e) => {
      if (e.target.classList.contains('ing-input') && e.key === 'Enter') {
        e.preventDefault();
        addIngRow(e.target.closest('.ing-row'));
      }
      if (e.target.classList.contains('ing-input') && e.key === 'Backspace' && !e.target.value && ings.children.length > 1) {
        e.preventDefault();
        const row = e.target.closest('.ing-row');
        const prev = row.previousElementSibling || row.nextElementSibling;
        row.remove();
        prev && prev.querySelector('input').focus();
      }
    });
    ings.addEventListener('paste', (e) => {
      if (!e.target.classList.contains('ing-input')) return;
      const text = (e.clipboardData || window.clipboardData).getData('text');
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) return;
      e.preventDefault();
      const input = e.target;
      const before = input.value.slice(0, input.selectionStart);
      const after = input.value.slice(input.selectionEnd);
      input.value = before + lines[0];
      input.closest('.ing-row').querySelector('.ing-parsed').innerHTML = parsedHint(input.value);
      let row = input.closest('.ing-row');
      lines.slice(1).forEach((l, i) => (row = addIngRow(row, i === lines.length - 2 ? l + after : l, false)));
      row.querySelector('input').focus();
      dirty = true;
    });

    // --- Schritte ---
    const steps = el.querySelector('.ed-steps');
    const renumber = () => steps.querySelectorAll('.step-n').forEach((s, i) => (s.textContent = i + 1));
    const addStepRow = (after, text = '', focus = true) => {
      const row = h(stepRow(text, 1));
      if (after) after.after(row);
      else steps.appendChild(row);
      renumber();
      const ta = row.querySelector('textarea');
      autoGrow(ta);
      animate(row, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE.fade, fill: 'none' });
      if (focus) ta.focus();
      return row;
    };
    el.querySelector('.add-step').addEventListener('click', () => addStepRow(null));
    steps.addEventListener('keydown', (e) => {
      if (e.target.classList.contains('step-input') && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        addStepRow(e.target.closest('.step-row'));
      }
    });
    steps.addEventListener('paste', (e) => {
      if (!e.target.classList.contains('step-input')) return;
      const text = (e.clipboardData || window.clipboardData).getData('text');
      const parts = text.split(/\r?\n\s*\r?\n|\r?\n(?=\s*\d+[.)]\s)/).map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
      if (parts.length < 2) return;
      e.preventDefault();
      const ta = e.target;
      ta.value = (ta.value.slice(0, ta.selectionStart) + parts[0]).trim();
      autoGrow(ta);
      let row = ta.closest('.step-row');
      parts.slice(1).forEach((p) => (row = addStepRow(row, p, false)));
      dirty = true;
    });

    // Zeilen löschen
    el.addEventListener('click', (e) => {
      const del = e.target.closest('.row-del');
      if (!del) return;
      const row = del.closest('.ed-row');
      const box = row.parentElement;
      haptic();
      dirty = true;
      if (box.children.length === 1) {
        const f = row.querySelector('input, textarea');
        f.value = '';
        f.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      animate(row, [{ opacity: 1 }, { opacity: 0, transform: 'translateX(-12px)' }], { duration: 200, easing: EASE.close }).done.then(() => {
        row.remove();
        renumber();
      });
    });

    // --- Löschen ---
    el.querySelector('.ed-delete')?.addEventListener('click', async () => {
      if (await confirmDestructive(`„${orig.title}“ löschen?`, 'Das Rezept und sein Foto werden von diesem Gerät entfernt.', 'Rezept löschen')) {
        await close('deleted');
        await deleteRecipe(orig.id);
        toast('Rezept gelöscht');
      }
    });

    // --- Sichern ---
    el.querySelector('.save').addEventListener('click', async () => {
      const titleEl = el.querySelector('.ed-title');
      const title = titleEl.value.trim();
      if (!title) {
        haptic();
        titleEl.focus();
        animate(titleEl, [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 360, easing: 'ease-out', fill: 'none' });
        toast('Bitte gib dem Rezept einen Namen.');
        return;
      }
      const num = (v) => {
        const x = parseFloat(String(v || '').replace(',', '.'));
        return Number.isFinite(x) ? x : null;
      };
      const nutrition = {};
      for (const k of ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'fiber']) {
        const v = num(el.querySelector(`[name="${k}"]`).value);
        if (v != null) nutrition[k] = v;
      }
      // Hinweis zu automatisch berechneten Werten nur behalten, wenn nichts geändert wurde
      const same = orig && orig.nutrition && ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'fiber'].every((k) => (orig.nutrition[k] ?? null) === (nutrition[k] ?? null));
      if (same && orig.nutrition.note) nutrition.note = orig.nutrition.note;
      const oldIngs = (orig && orig.ingredients) || [];
      const lines = [...el.querySelectorAll('.ing-input')].map((i) => i.value);
      const newIngs = ingredientsFromLines(lines).map((ing) => {
        // IDs stabil halten, wenn die Zeile gleich blieb (abgehakte Zutaten bleiben abgehakt)
        const old = oldIngs.find((o) => (o.line || ingredientToText(o, 1)) === ing.line);
        return old ? { ...ing, id: old.id } : ing;
      });
      const stepsOut = [...el.querySelectorAll('.step-input')]
        .map((t) => t.value.trim())
        .filter(Boolean)
        .map((text) => {
          const old = ((orig && orig.steps) || []).find((s) => s.text === text);
          return { id: old ? old.id : newId('st'), text };
        });
      const out = {
        ...(orig || {}),
        title,
        description: el.querySelector('.ed-desc').value.trim(),
        category: category.trim(),
        tags: el.querySelector('[name="tags"]').value.split(',').map((t) => t.trim()).filter(Boolean),
        minutes: num(el.querySelector('[name="minutes"]').value) || null,
        servings,
        ingredients: newIngs,
        steps: stepsOut,
        notes: el.querySelector('.ed-notes').value.trim(),
        nutrition,
        favorite: orig ? orig.favorite : false,
      };
      const saveBtn = el.querySelector('.save');
      saveBtn.disabled = true;
      try {
        if (photo.changed) {
          const oldImage = orig && orig.imageId;
          if (photo.processed) out.imageId = await saveImage(photo.processed);
          else out.imageId = null;
          if (oldImage && oldImage !== out.imageId) await deleteImage(oldImage);
        }
        const saved = await saveRecipe(out);
        haptic();
        await close(saved);
        toast(orig ? 'Änderungen gesichert' : 'Rezept angelegt');
      } catch (e) {
        console.error(e);
        saveBtn.disabled = false;
        toast('Speichern hat nicht geklappt. Ist der Speicher voll?');
      }
    });

    // --- Herunterziehen zum Schließen ---
    let g = null;
    sheet.addEventListener(
      'touchstart',
      (e) => {
        if (closing || e.touches.length !== 1) return;
        const onHead = !!e.target.closest('.sheet-head');
        const t = e.touches[0];
        g = { y0: t.clientY, x0: t.clientX, onHead, atTop: body.scrollTop <= 0, mode: null, samples: [{ y: t.clientY, t: performance.now() }] };
      },
      { passive: true },
    );
    sheet.addEventListener(
      'touchmove',
      (e) => {
        if (!g) return;
        const t = e.touches[0];
        const dy = t.clientY - g.y0;
        const dx = t.clientX - g.x0;
        if (g.mode === null) {
          if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
          g.mode = dy > 0 && Math.abs(dy) > Math.abs(dx) && (g.onHead || (g.atTop && body.scrollTop <= 0)) && !e.target.closest('textarea:focus, input:focus') ? 'drag' : 'none';
          if (g.mode === 'drag') g.y0 = t.clientY - 6;
        }
        if (g.mode !== 'drag') return;
        e.preventDefault();
        const d = Math.max(0, t.clientY - g.y0);
        g.d = d;
        g.samples.push({ y: t.clientY, t: performance.now() });
        if (g.samples.length > 6) g.samples.shift();
        sheet.style.transform = `translateY(${d}px)`;
        dim.style.opacity = String(Math.max(0, 1 - d / (innerHeight * 0.9)));
      },
      { passive: false },
    );
    const endDrag = async () => {
      if (!g || g.mode !== 'drag') {
        g = null;
        return;
      }
      const s = g.samples;
      const v = (s[s.length - 1].y - s[0].y) / Math.max(1, s[s.length - 1].t - s[0].t);
      const d = g.d || 0;
      g = null;
      const back = async () => {
        const from = getComputedStyle(sheet).transform;
        sheet.style.transform = '';
        const o = dim.style.opacity || '1';
        dim.style.opacity = '';
        animate(dim, [{ opacity: o }, { opacity: 1 }], { duration: 380, easing: EASE.spring, fill: 'none' });
        await animate(sheet, [{ transform: from }, { transform: 'none' }], { duration: 380, easing: EASE.spring, fill: 'none' }).done;
      };
      if (d > innerHeight * 0.22 || v > 0.6) {
        if (!dirty) {
          close(null);
          return;
        }
        await back();
        if (await askDiscard()) close(null);
      } else back();
    };
    sheet.addEventListener('touchend', endDrag);
    sheet.addEventListener('touchcancel', endDrag);
  });
}
