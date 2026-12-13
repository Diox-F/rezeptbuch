// Einkaufsliste: Zutaten zusammenführen (gleicher Name + passende Einheit werden addiert).
import { UNITS, singularKey, formatIngredient, parseIngredientLine } from './quantity.js';

/** Einheiten-Familie: g/kg/mg -> "g", ml/l/cl/dl -> "ml", sonst die Einheit selbst */
export function unitFamily(unit) {
  const u = UNITS[unit];
  if (u && u.base) return u.base;
  return unit || '';
}

/** Schlüssel, unter dem Einträge zusammengeführt werden */
export function mergeKey(item) {
  return `${singularKey(item.name)}|${item.amount == null ? '-' : unitFamily(item.unit)}`;
}

/** Menge in Basiseinheit (g / ml) oder unverändert */
function toBase(amount, unit) {
  const u = UNITS[unit];
  if (u && u.base) return { amount: amount * u.f, unit: u.base };
  return { amount, unit };
}

/** Basiseinheit wieder lesbar machen: 1500 g -> 1,5 kg */
export function normalizeAmount(amount, unit) {
  if (amount == null) return { amount, unit };
  if (unit === 'g' && amount >= 1000) return { amount: Math.round(amount) / 1000, unit: 'kg' };
  if (unit === 'ml' && amount >= 1000) return { amount: Math.round(amount) / 1000, unit: 'l' };
  if (unit === 'g' || unit === 'ml') return { amount: Math.round(amount * 100) / 100, unit };
  return { amount: Math.round(amount * 1000) / 1000, unit };
}

let counter = 0;
export function newId(prefix = 'id') {
  counter = (counter + 1) % 100000;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

/**
 * Neue Zutaten in eine bestehende Liste einfügen.
 * items: [{ name, amount, unit, note }], source: { id, title } (optional)
 * Gibt eine NEUE Liste zurück und wie viele Einträge neu bzw. ergänzt wurden.
 */
export function addToList(list, items, source = null, now = Date.now()) {
  const out = list.map((x) => ({ ...x, sources: [...(x.sources || [])] }));
  let added = 0;
  let merged = 0;
  for (const raw of items) {
    if (!raw || !String(raw.name || '').trim()) continue;
    const base = raw.amount == null ? { amount: null, unit: '' } : toBase(raw.amount, raw.unit || '');
    const item = { name: String(raw.name).trim(), amount: base.amount, unit: base.unit, note: raw.note || '' };
    const key = mergeKey(item);
    // Nur mit offenen (nicht abgehakten) Einträgen zusammenführen
    const hit = out.find((x) => !x.checked && mergeKey(x) === key);
    if (hit) {
      if (hit.amount != null && item.amount != null) {
        const n = normalizeAmount(toBase(hit.amount, hit.unit).amount + item.amount, item.unit);
        hit.amount = n.amount;
        hit.unit = n.unit;
      }
      if (source && !hit.sources.some((s) => s.id === source.id)) hit.sources.push({ ...source });
      hit.updatedAt = now;
      merged++;
    } else {
      const n = normalizeAmount(item.amount, item.unit);
      out.push({
        id: newId('s'),
        name: item.name,
        amount: n.amount,
        unit: n.unit,
        note: item.note,
        checked: false,
        sources: source ? [{ ...source }] : [],
        createdAt: now + added,
        updatedAt: now,
      });
      added++;
    }
  }
  return { list: out, added, merged };
}

/** Freitext ("500 g Mehl") als Einkaufseintrag hinzufügen */
export function addTextToList(list, text, now = Date.now()) {
  const p = parseIngredientLine(text);
  if (!p.name) return { list, added: 0, merged: 0 };
  return addToList(list, [{ name: p.name, amount: p.amount, unit: p.unit, note: p.note }], null, now);
}

/** Anzeige-Text eines Eintrags */
export function itemLabel(item) {
  return formatIngredient({ amount: item.amount, unit: item.unit, name: item.name, note: '' }, 1);
}

/** Offene zuerst (in Einfügereihenfolge), erledigte danach */
export function sortList(list) {
  return [...list].sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    if (a.checked) return (b.checkedAt || 0) - (a.checkedAt || 0);
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

/** Liste als Text zum Teilen */
export function listToText(list) {
  const open = sortList(list).filter((x) => !x.checked);
  if (!open.length) return 'Einkaufsliste ist leer.';
  return ['Einkaufsliste', ...open.map((x) => {
    const l = itemLabel(x);
    return `• ${[l.qty, l.name].filter(Boolean).join(' ')}`;
  })].join('\n');
}
