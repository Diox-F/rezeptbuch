// App-Zustand: Rezepte und Einkaufsliste im Speicher, jede Änderung geht sofort in die IndexedDB.
import * as db from './db.js';
import { saveImageBuffers, deleteImage } from './images.js';
import { SEED_RECIPES, buildSeedRecipe } from '../seed.js';
import { addToList, sortList, newId } from './shopping.js';
import { parseIngredientLine } from './quantity.js';

const listeners = new Set();
export const state = {
  recipes: [],
  shopping: [],
  settings: { theme: 'system' },
  ready: false,
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(what) {
  for (const fn of listeners) {
    try { fn(what); } catch (e) { console.error(e); }
  }
}

export function recipeById(id) {
  return state.recipes.find((r) => r.id === id) || null;
}

/** Rezepte, neueste zuerst */
export function sortedRecipes() {
  return [...state.recipes].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export function categories() {
  const set = new Map();
  for (const r of state.recipes) {
    const c = (r.category || '').trim();
    if (c) set.set(c.toLowerCase(), c);
  }
  return [...set.values()].sort((a, b) => a.localeCompare(b, 'de'));
}

async function fetchBuffer(path) {
  const res = await fetch(new URL(path, document.baseURI), { cache: 'force-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.arrayBuffer();
}

/** Startrezept (mit Foto) anlegen */
export async function installSeed(seed = SEED_RECIPES[0], now = Date.now()) {
  const recipe = buildSeedRecipe(seed, now);
  const imageId = 'img_' + seed.id;
  try {
    const [full, thumb] = await Promise.all([fetchBuffer(seed.image.full), fetchBuffer(seed.image.thumb)]);
    await saveImageBuffers(imageId, full, thumb);
    recipe.imageId = imageId;
  } catch (e) {
    console.warn('Startfoto fehlt', e);
    recipe.imageId = null;
  }
  delete recipe.image;
  await db.put('recipes', recipe);
  const i = state.recipes.findIndex((r) => r.id === recipe.id);
  if (i >= 0) state.recipes[i] = recipe;
  else state.recipes.push(recipe);
  emit('recipes');
  return recipe;
}

export async function init() {
  await db.openDB();
  const [recipes, shopping, settings, seeded] = await Promise.all([
    db.getAll('recipes'),
    db.getAll('shopping'),
    db.kv.get('settings'),
    db.kv.get('seeded'),
  ]);
  state.recipes = recipes;
  state.shopping = shopping;
  if (settings) state.settings = { ...state.settings, ...settings };
  if (!seeded) {
    await installSeed();
    await db.kv.set('seeded', Date.now());
  }
  state.ready = true;
  db.requestPersist();
  emit('all');
}

// ---------- Rezepte ----------

export async function saveRecipe(recipe) {
  const now = Date.now();
  const r = { ...recipe, updatedAt: now };
  if (!r.id) r.id = newId('r');
  if (!r.createdAt) r.createdAt = now;
  await db.put('recipes', r);
  const i = state.recipes.findIndex((x) => x.id === r.id);
  if (i >= 0) state.recipes[i] = r;
  else state.recipes.push(r);
  emit('recipes');
  return r;
}

export async function deleteRecipe(id) {
  const r = recipeById(id);
  if (!r) return;
  await db.del('recipes', id);
  if (r.imageId && !state.recipes.some((x) => x.id !== id && x.imageId === r.imageId)) {
    await deleteImage(r.imageId);
  }
  state.recipes = state.recipes.filter((x) => x.id !== id);
  emit('recipes');
}

export async function toggleFavorite(id) {
  const r = recipeById(id);
  if (!r) return null;
  r.favorite = !r.favorite;
  await db.put('recipes', r);
  emit('favorite');
  return r.favorite;
}

/** Zutatenzeilen (Text) in gespeicherte Zutaten umwandeln */
export function ingredientsFromLines(lines) {
  return lines
    .map((l) => String(l || '').trim())
    .filter(Boolean)
    .map((line) => ({ id: newId('i'), ...parseIngredientLine(line), line }));
}

// ---------- Einkaufsliste ----------

async function saveShopping(next) {
  const removed = state.shopping.filter((x) => !next.some((y) => y.id === x.id));
  state.shopping = next;
  await db.putMany('shopping', next);
  for (const r of removed) await db.del('shopping', r.id);
  emit('shopping');
}

export async function addIngredientsToShopping(items, source) {
  const { list, added, merged } = addToList(state.shopping, items, source);
  await saveShopping(list);
  return { added, merged };
}

export async function setShopping(list) {
  await saveShopping(list);
}

export async function toggleShoppingItem(id) {
  const next = state.shopping.map((x) => (x.id === id ? { ...x, checked: !x.checked, checkedAt: !x.checked ? Date.now() : 0 } : x));
  await saveShopping(next);
}

export async function removeShoppingItem(id) {
  await saveShopping(state.shopping.filter((x) => x.id !== id));
}

export async function clearCheckedShopping() {
  await saveShopping(state.shopping.filter((x) => !x.checked));
}

export function shoppingSorted() {
  return sortList(state.shopping);
}

// ---------- Einstellungen ----------

export async function setSetting(key, value) {
  state.settings = { ...state.settings, [key]: value };
  await db.kv.set('settings', state.settings);
  emit('settings');
}

// ---------- Backup ----------

function bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

function base64ToBuf(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export async function exportBackup() {
  const images = await db.getAll('images');
  const used = new Set(state.recipes.map((r) => r.imageId).filter(Boolean));
  return {
    app: 'rezeptbuch',
    version: 1,
    exportedAt: new Date().toISOString(),
    recipes: state.recipes,
    shopping: state.shopping,
    settings: state.settings,
    images: images
      .filter((im) => used.has(im.id))
      .map((im) => ({
        id: im.id,
        fullType: im.fullType,
        thumbType: im.thumbType,
        width: im.width,
        height: im.height,
        full: bufToBase64(im.full),
        thumb: bufToBase64(im.thumb),
      })),
  };
}

/** Backup einlesen: Rezepte/Bilder/Einträge mit gleicher ID werden überschrieben, alles andere bleibt */
export async function importBackup(data) {
  if (!data || data.app !== 'rezeptbuch' || !Array.isArray(data.recipes)) {
    throw new Error('Das ist keine Rezeptbuch-Sicherung.');
  }
  const images = (data.images || []).map((im) => ({
    id: im.id,
    fullType: im.fullType || 'image/jpeg',
    thumbType: im.thumbType || 'image/jpeg',
    width: im.width,
    height: im.height,
    full: base64ToBuf(im.full),
    thumb: base64ToBuf(im.thumb),
    createdAt: Date.now(),
  }));
  const recipes = data.recipes.filter((r) => r && r.id && r.title);
  const shopping = (data.shopping || []).filter((x) => x && x.id && x.name);
  if (images.length) await db.putMany('images', images);
  if (recipes.length) await db.putMany('recipes', recipes);
  if (shopping.length) await db.putMany('shopping', shopping);
  const byId = new Map(state.recipes.map((r) => [r.id, r]));
  for (const r of recipes) byId.set(r.id, r);
  state.recipes = [...byId.values()];
  const sById = new Map(state.shopping.map((x) => [x.id, x]));
  for (const x of shopping) sById.set(x.id, x);
  state.shopping = [...sById.values()];
  emit('all');
  return { recipes: recipes.length, images: images.length, shopping: shopping.length };
}

export async function counts() {
  return { recipes: state.recipes.length, images: await db.count('images'), shopping: state.shopping.length };
}
