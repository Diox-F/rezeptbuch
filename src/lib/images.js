// Fotos: Datei -> Vollbild (max. 1600 px, JPEG 0,84) + quadratisches Vorschaubild (640 px, JPEG 0,8).
// Gespeichert als ArrayBuffer + MIME-Typ, angezeigt über Object-URLs (zwischengespeichert).
import { get, put, del } from './db.js';
import { newId } from './shopping.js';

const FULL_MAX = 1600;
const THUMB = 640;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden'));
    img.src = src;
  });
}

function canvasToBuffer(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Bild konnte nicht umgewandelt werden'));
      resolve({ buffer: await blob.arrayBuffer(), type: blob.type || 'image/jpeg' });
    }, 'image/jpeg', quality);
  });
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

/** Bilddatei (oder Blob) in Vollbild + Vorschaubild umwandeln */
export async function processImage(file) {
  const url = URL.createObjectURL(file);
  try {
    // <img> beachtet die EXIF-Drehung (Handyfotos stehen sonst quer)
    const img = await loadImage(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) throw new Error('Leeres Bild');
    const s = Math.min(1, FULL_MAX / Math.max(w, h));
    const fw = Math.round(w * s);
    const fh = Math.round(h * s);
    const full = makeCanvas(fw, fh);
    full.ctx.fillStyle = '#fff';
    full.ctx.fillRect(0, 0, fw, fh);
    full.ctx.drawImage(img, 0, 0, fw, fh);
    const side = Math.min(w, h);
    const t = makeCanvas(THUMB, THUMB);
    t.ctx.fillStyle = '#fff';
    t.ctx.fillRect(0, 0, THUMB, THUMB);
    t.ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, THUMB, THUMB);
    const [fullOut, thumbOut] = await Promise.all([canvasToBuffer(full.c, 0.84), canvasToBuffer(t.c, 0.8)]);
    return {
      full: fullOut.buffer,
      fullType: fullOut.type,
      thumb: thumbOut.buffer,
      thumbType: thumbOut.type,
      width: fw,
      height: fh,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Fertig verarbeitetes Bild speichern, gibt die Bild-ID zurück */
export async function saveImage(processed, id = newId('img')) {
  await put('images', { id, ...processed, createdAt: Date.now() });
  dropUrls(id);
  return id;
}

/** Schon fertige Dateien (Startrezept) ohne Umrechnen speichern */
export async function saveImageBuffers(id, full, thumb, type = 'image/jpeg') {
  await put('images', { id, full, fullType: type, thumb, thumbType: type, createdAt: Date.now() });
  dropUrls(id);
  return id;
}

export async function deleteImage(id) {
  if (!id) return;
  dropUrls(id);
  await del('images', id);
}

const urlCache = new Map();

function dropUrls(id) {
  const c = urlCache.get(id);
  if (c) {
    for (const k of ['full', 'thumb']) if (c[k]) URL.revokeObjectURL(c[k]);
    urlCache.delete(id);
  }
}

/** Object-URL für Vorschau ('thumb') oder Vollbild ('full'); null, wenn es das Bild nicht gibt */
export async function imageUrl(id, kind = 'thumb') {
  if (!id) return null;
  let c = urlCache.get(id);
  if (c && c[kind]) return c[kind];
  const rec = await get('images', id);
  if (!rec || !rec[kind]) return null;
  c = urlCache.get(id) || {};
  c[kind] = URL.createObjectURL(new Blob([rec[kind]], { type: rec[kind + 'Type'] || 'image/jpeg' }));
  urlCache.set(id, c);
  return c[kind];
}

/** Schon erzeugte Object-URL ohne Warten (oder null) */
export function cachedUrl(id, kind = 'thumb') {
  const c = id && urlCache.get(id);
  return (c && c[kind]) || null;
}

/** Bild schon vorab dekodieren, damit der Übergang nicht ruckelt */
export async function preload(url) {
  if (!url) return;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
  } catch { /* egal */ }
}
