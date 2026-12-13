// Mengen: Einheiten erkennen, Zutatenzeilen parsen, skalieren und schön formatieren.
// Reine Funktionen ohne DOM – werden mit node:test geprüft (tests/unit).

/** Einheiten: Schlüssel -> Anzeige Singular/Plural, Art, Umrechnung zur Basiseinheit */
export const UNITS = {
  mg: { s: 'mg', p: 'mg', kind: 'mass', base: 'g', f: 0.001 },
  g: { s: 'g', p: 'g', kind: 'mass', base: 'g', f: 1 },
  kg: { s: 'kg', p: 'kg', kind: 'mass', base: 'g', f: 1000 },
  ml: { s: 'ml', p: 'ml', kind: 'volume', base: 'ml', f: 1 },
  cl: { s: 'cl', p: 'cl', kind: 'volume', base: 'ml', f: 10 },
  dl: { s: 'dl', p: 'dl', kind: 'volume', base: 'ml', f: 100 },
  l: { s: 'l', p: 'l', kind: 'volume', base: 'ml', f: 1000 },
  EL: { s: 'EL', p: 'EL', kind: 'spoon' },
  TL: { s: 'TL', p: 'TL', kind: 'spoon' },
  Msp: { s: 'Msp.', p: 'Msp.', kind: 'spoon' },
  Prise: { s: 'Prise', p: 'Prisen', kind: 'count' },
  'Stück': { s: 'Stück', p: 'Stück', kind: 'count' },
  Scheibe: { s: 'Scheibe', p: 'Scheiben', kind: 'count' },
  Zehe: { s: 'Zehe', p: 'Zehen', kind: 'count' },
  Dose: { s: 'Dose', p: 'Dosen', kind: 'count' },
  Becher: { s: 'Becher', p: 'Becher', kind: 'count' },
  Packung: { s: 'Packung', p: 'Packungen', kind: 'count' },
  Bund: { s: 'Bund', p: 'Bund', kind: 'count' },
  Tasse: { s: 'Tasse', p: 'Tassen', kind: 'count' },
  Glas: { s: 'Glas', p: 'Gläser', kind: 'count' },
  Handvoll: { s: 'Handvoll', p: 'Handvoll', kind: 'count' },
  Zweig: { s: 'Zweig', p: 'Zweige', kind: 'count' },
  Blatt: { s: 'Blatt', p: 'Blätter', kind: 'count' },
  Stange: { s: 'Stange', p: 'Stangen', kind: 'count' },
  'Würfel': { s: 'Würfel', p: 'Würfel', kind: 'count' },
  Tropfen: { s: 'Tropfen', p: 'Tropfen', kind: 'count' },
  Schuss: { s: 'Schuss', p: 'Schuss', kind: 'count' },
  Spritzer: { s: 'Spritzer', p: 'Spritzer', kind: 'count' },
  Knolle: { s: 'Knolle', p: 'Knollen', kind: 'count' },
  Kopf: { s: 'Kopf', p: 'Köpfe', kind: 'count' },
  Beutel: { s: 'Beutel', p: 'Beutel', kind: 'count' },
  Flasche: { s: 'Flasche', p: 'Flaschen', kind: 'count' },
  Tafel: { s: 'Tafel', p: 'Tafeln', kind: 'count' },
  Rolle: { s: 'Rolle', p: 'Rollen', kind: 'count' },
  cm: { s: 'cm', p: 'cm', kind: 'length' },
};

/** Schreibweisen (klein, ohne Punkt am Ende) -> Einheitenschlüssel */
const ALIASES = {
  mg: 'mg', milligramm: 'mg',
  g: 'g', gr: 'g', gramm: 'g',
  kg: 'kg', kilo: 'kg', kilogramm: 'kg',
  ml: 'ml', milliliter: 'ml',
  cl: 'cl', zentiliter: 'cl',
  dl: 'dl', deziliter: 'dl',
  l: 'l', ltr: 'l', liter: 'l',
  el: 'EL', essl: 'EL', 'esslöffel': 'EL', 'eßlöffel': 'EL',
  tl: 'TL', teel: 'TL', 'teelöffel': 'TL',
  msp: 'Msp', messerspitze: 'Msp', messerspitzen: 'Msp',
  prise: 'Prise', prisen: 'Prise',
  'stück': 'Stück', 'stücke': 'Stück', stk: 'Stück', st: 'Stück',
  scheibe: 'Scheibe', scheiben: 'Scheibe',
  zehe: 'Zehe', zehen: 'Zehe',
  dose: 'Dose', dosen: 'Dose',
  becher: 'Becher',
  packung: 'Packung', packungen: 'Packung', pck: 'Packung', pkg: 'Packung', pack: 'Packung',
  'päckchen': 'Packung',
  bund: 'Bund', bunde: 'Bund',
  tasse: 'Tasse', tassen: 'Tasse',
  glas: 'Glas', 'gläser': 'Glas',
  handvoll: 'Handvoll',
  zweig: 'Zweig', zweige: 'Zweig',
  blatt: 'Blatt', 'blätter': 'Blatt',
  stange: 'Stange', stangen: 'Stange',
  'würfel': 'Würfel',
  tropfen: 'Tropfen',
  schuss: 'Schuss',
  spritzer: 'Spritzer',
  knolle: 'Knolle', knollen: 'Knolle',
  kopf: 'Kopf', 'köpfe': 'Kopf',
  beutel: 'Beutel',
  flasche: 'Flasche', flaschen: 'Flasche',
  tafel: 'Tafel', tafeln: 'Tafel',
  rolle: 'Rolle', rollen: 'Rolle',
  cm: 'cm',
};

/** Einheitenschlüssel aus einem Wort, sonst null */
export function unitFromToken(token) {
  if (!token) return null;
  const t = token.toLowerCase().replace(/\.$/, '');
  return ALIASES[t] || null;
}

/** Häufige Lebensmittel Singular <-> Plural (für "1 Ei" / "2 Eier") */
const NOUNS = [
  ['Ei', 'Eier'], ['Eigelb', 'Eigelb'], ['Eiweiß', 'Eiweiß'],
  ['Zwiebel', 'Zwiebeln'], ['Frühlingszwiebel', 'Frühlingszwiebeln'], ['Schalotte', 'Schalotten'],
  ['Knoblauchzehe', 'Knoblauchzehen'], ['Tomate', 'Tomaten'], ['Kirschtomate', 'Kirschtomaten'],
  ['Kartoffel', 'Kartoffeln'], ['Süßkartoffel', 'Süßkartoffeln'], ['Karotte', 'Karotten'],
  ['Möhre', 'Möhren'], ['Paprikaschote', 'Paprikaschoten'], ['Gurke', 'Gurken'],
  ['Zucchini', 'Zucchini'], ['Aubergine', 'Auberginen'], ['Avocado', 'Avocados'],
  ['Banane', 'Bananen'], ['Apfel', 'Äpfel'], ['Birne', 'Birnen'], ['Orange', 'Orangen'],
  ['Zitrone', 'Zitronen'], ['Limette', 'Limetten'], ['Mango', 'Mangos'], ['Pfirsich', 'Pfirsiche'],
  ['Dattel', 'Datteln'], ['Feige', 'Feigen'], ['Erdbeere', 'Erdbeeren'],
  ['Chilischote', 'Chilischoten'], ['Peperoni', 'Peperoni'], ['Lorbeerblatt', 'Lorbeerblätter'],
  ['Brötchen', 'Brötchen'], ['Tortilla', 'Tortillas'], ['Wrap', 'Wraps'], ['Toast', 'Toasts'],
  ['Champignon', 'Champignons'], ['Hähnchenbrustfilet', 'Hähnchenbrustfilets'],
  ['Lachsfilet', 'Lachsfilets'], ['Würstchen', 'Würstchen'], ['Nudelplatte', 'Nudelplatten'],
];
const TO_PLURAL = new Map(NOUNS.map(([s, p]) => [s.toLowerCase(), p]));
const TO_SINGULAR = new Map(NOUNS.map(([s, p]) => [p.toLowerCase(), s]));

function keepCase(original, replacement) {
  if (original[0] && original[0] === original[0].toLowerCase()) {
    return replacement[0].toLowerCase() + replacement.slice(1);
  }
  return replacement;
}

/** Erstes Wort eines Zutatennamens passend zur Menge in Einzahl/Mehrzahl bringen */
export function inflectName(name, value) {
  if (!name) return name;
  const m = name.match(/^([A-Za-zÄÖÜäöüß-]+)(.*)$/s);
  if (!m) return name;
  const [, word, rest] = m;
  const low = word.toLowerCase();
  if (value != null && value > 1) {
    const p = TO_PLURAL.get(low);
    if (p) return keepCase(word, p) + rest;
  } else if (value != null) {
    const s = TO_SINGULAR.get(low);
    if (s) return keepCase(word, s) + rest;
  }
  return name;
}

/** Name in Grundform (für das Zusammenführen auf der Einkaufsliste) */
export function singularKey(name) {
  const base = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const m = base.match(/^([a-zäöüß-]+)(.*)$/s);
  if (!m) return base;
  const s = TO_SINGULAR.get(m[1]);
  return (s ? s.toLowerCase() : m[1]) + m[2];
}

const UNICODE_FRACTIONS = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4,
  '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6,
  '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
};
const FRAC_CHARS = Object.keys(UNICODE_FRACTIONS).join('');

const NUMBER_WORDS = {
  ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, eins: 1,
  zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10,
  elf: 11, 'zwölf': 12,
  halb: 0.5, halbe: 0.5, halber: 0.5, halbes: 0.5, halben: 0.5,
  anderthalb: 1.5, eineinhalb: 1.5,
};

// Eine Zahl: "1", "1,5", "1.5", ",5", "1/2", "1 1/2", "1½", "½"
const NUM = `(?:\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|\\d*[${FRAC_CHARS}]|\\d+(?:[.,]\\d+)?|[.,]\\d+)`;
const AMOUNT_RE = new RegExp(
  `^(?:(ca\\.?|circa|etwa|ungefähr)\\s*)?(${NUM})(?:\\s*(?:-|–|—|bis)\\s*(${NUM}))?`,
  'i',
);

/** "1 1/2" | "1½" | "0,5" -> Zahl */
export function parseNumber(text) {
  if (text == null) return null;
  let t = String(text).trim();
  if (!t) return null;
  let m = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (m) return Number(m[3]) === 0 ? null : Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = t.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
  m = t.match(new RegExp(`^(\\d*)([${FRAC_CHARS}])$`));
  if (m) return (m[1] ? Number(m[1]) : 0) + UNICODE_FRACTIONS[m[2]];
  t = t.replace(',', '.');
  if (/^\d*\.?\d+$/.test(t)) return Number(t);
  return null;
}

function splitNote(text) {
  const s = text.trim();
  // Komma außerhalb von Klammern trennt den Hinweis ab: "Walnüsse, grob gehackt"
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) {
      return { name: s.slice(0, i).trim(), note: s.slice(i + 1).trim() };
    }
  }
  return { name: s, note: '' };
}

/**
 * Zutatenzeile parsen: "150 g Naturjoghurt, gut gekühlt" ->
 * { amount: 150, amountMax: null, unit: 'g', name: 'Naturjoghurt', note: 'gut gekühlt', approx: false }
 */
export function parseIngredientLine(line) {
  let s = String(line || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[-•*·–]\s*/, '');
  const empty = { amount: null, amountMax: null, unit: '', name: '', note: '', approx: false };
  if (!s) return empty;

  let amount = null;
  let amountMax = null;
  let approx = false;
  let rest = s;

  const m = s.match(AMOUNT_RE);
  if (m) {
    approx = Boolean(m[1]);
    amount = parseNumber(m[2]);
    amountMax = m[3] != null ? parseNumber(m[3]) : null;
    rest = s.slice(m[0].length);
    // "150g" -> Einheit direkt an der Zahl erlaubt, sonst muss ein Leerzeichen folgen
    if (amount == null) {
      rest = s;
      approx = false;
      amountMax = null;
    }
  } else {
    const w = s.match(/^(ca\.?\s+|circa\s+|etwa\s+)?([A-Za-zÄÖÜäöüß]+)\s+(.+)$/i);
    if (w && NUMBER_WORDS[w[2].toLowerCase()] != null) {
      amount = NUMBER_WORDS[w[2].toLowerCase()];
      approx = Boolean(w[1]);
      rest = ' ' + w[3];
      // "ein halbes Brötchen" -> 0,5
      const h = rest.match(/^\s+(halbe[rsnm]?)\s+(.+)$/i);
      if (h && amount === 1) {
        amount = 0.5;
        rest = ' ' + h[2];
      }
    }
  }

  if (amount != null && amountMax != null && amountMax <= amount) amountMax = null;

  let unit = '';
  if (amount != null) {
    const um = rest.match(/^\s*([A-Za-zÄÖÜäöüß]+\.?)(?=\s|$)/);
    if (um) {
      const key = unitFromToken(um[1]);
      // Einbuchstabige Einheit "l"/"g" nur, wenn danach noch ein Name kommt
      if (key) {
        const after = rest.slice(um[0].length).trim();
        if (after || key.length > 1) {
          unit = key;
          rest = after;
        }
      }
    }
    rest = rest.trim();
    // "Handvoll" auch als "Hand voll"
    if (!unit) {
      const hv = rest.match(/^hand\s+voll\s+(.+)$/i);
      if (hv) {
        unit = 'Handvoll';
        rest = hv[1];
      }
    }
  }

  const { name, note } = splitNote(rest);
  if (!name && amount != null && !unit) {
    // Nur eine Zahl ohne Namen -> als Name behalten
    return { ...empty, name: s };
  }
  return { amount, amountMax, unit, name: name || '', note, approx };
}

// ---------- Formatieren ----------

const NICE_FRACTIONS = [
  [0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, ''],
];

/** Zahl mit deutschem Komma, höchstens `digits` Nachkommastellen, ohne Nullen am Ende */
export function formatDecimal(v, digits = 2) {
  const f = Math.pow(10, digits);
  const r = Math.round(v * f) / f;
  let s = r.toFixed(digits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',');
}

/** Zahl als gemischter Bruch: 1.5 -> "1½", 0.333 -> "⅓" */
export function formatFraction(v) {
  if (v >= 10) return String(Math.round(v));
  let whole = Math.floor(v + 1e-9);
  const frac = v - whole;
  let best = NICE_FRACTIONS[0];
  for (const cand of NICE_FRACTIONS) {
    if (Math.abs(frac - cand[0]) < Math.abs(frac - best[0])) best = cand;
  }
  if (best[0] === 1) {
    whole += 1;
    best = NICE_FRACTIONS[0];
  }
  if (whole === 0 && best[0] === 0) best = NICE_FRACTIONS[1]; // sehr kleine Mengen: ⅛
  if (whole === 0) return best[1];
  return `${whole}${best[1]}`;
}

/** Wert passend zur Einheit runden, nachdem skaliert wurde */
function roundMetric(v) {
  if (v < 1) return Math.round(v * 100) / 100;
  if (v < 10) return Math.round(v * 10) / 10;
  if (v < 25) return Math.round(v * 2) / 2;
  if (v < 100) return Math.round(v);
  if (v < 1000) return Math.round(v / 5) * 5;
  return Math.round(v / 10) * 10;
}

/**
 * Menge + Einheit für die Anzeige. Bei factor 1 bleibt alles wie eingegeben,
 * beim Skalieren wird sinnvoll gerundet und g/kg bzw. ml/l umgerechnet.
 */
export function scaleQuantity(amount, unit, factor = 1) {
  if (amount == null) return null;
  const u = UNITS[unit];
  let value = amount * factor;
  let outUnit = unit;
  const scaled = Math.abs(factor - 1) > 1e-9;
  if (u && (u.kind === 'mass' || u.kind === 'volume') && scaled) {
    let baseValue = roundMetric(value * u.f);
    if (u.base === 'g') {
      if (baseValue >= 1000) { outUnit = 'kg'; value = baseValue / 1000; }
      else if (baseValue < 1 && unit === 'mg') { outUnit = 'mg'; value = Math.round(baseValue * 1000); }
      else { outUnit = 'g'; value = baseValue; }
    } else {
      if (baseValue >= 1000) { outUnit = 'l'; value = baseValue / 1000; }
      else { outUnit = 'ml'; value = baseValue; }
    }
  }
  return { value, unit: outUnit };
}

/** Eine Zahl passend zur Einheit als Text */
export function formatNumber(value, unit) {
  const u = UNITS[unit];
  if (u && (u.kind === 'mass' || u.kind === 'volume')) {
    return formatDecimal(value, value < 1 ? 2 : value < 10 ? 2 : 1);
  }
  if (u && u.kind === 'length') return formatDecimal(Math.round(value * 2) / 2, 1);
  return formatFraction(value);
}

/** Einheit in Einzahl/Mehrzahl */
export function unitLabel(unit, value) {
  const u = UNITS[unit];
  if (!u) return unit || '';
  return value != null && value > 1 ? u.p : u.s;
}

/**
 * Zutat für die Anzeige formatieren.
 * Rückgabe: { qty: "150 g", name: "Naturjoghurt", note: "…" }
 */
export function formatIngredient(ing, factor = 1) {
  const name = ing.name || '';
  if (ing.amount == null) {
    return { qty: '', name, note: ing.note || '' };
  }
  const a = scaleQuantity(ing.amount, ing.unit, factor);
  let qty = formatNumber(a.value, a.unit);
  let top = a.value;
  if (ing.amountMax != null) {
    const b = scaleQuantity(ing.amountMax, ing.unit, factor);
    // Bei Umrechnung (g->kg) beide Werte in derselben Einheit zeigen
    const bv = b.unit === a.unit ? b.value : (ing.amountMax * factor * (UNITS[ing.unit]?.f || 1)) / (UNITS[a.unit]?.f || 1);
    qty += '–' + formatNumber(bv, a.unit);
    top = bv;
  }
  const label = unitLabel(a.unit, top);
  if (label) qty += ' ' + label;
  if (ing.approx) qty = 'ca. ' + qty;
  return { qty, name: a.unit ? name : inflectName(name, top), note: ing.note || '' };
}

/** Zutat als eine Textzeile ("150 g Naturjoghurt, gut gekühlt") */
export function ingredientToText(ing, factor = 1) {
  const f = formatIngredient(ing, factor);
  return [f.qty, f.name].filter(Boolean).join(' ') + (f.note ? `, ${f.note}` : '');
}

/** Dauer in einem Schritt finden ("5 Minuten", "2–3 Min.", "1 Std.") -> Sekunden */
export function findDuration(text) {
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?))?\s*(Sekunden|Sek\.?|Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?)(?![a-zäöü])/i;
  const m = String(text || '').match(re);
  if (!m) return null;
  const a = Number(m[1].replace(',', '.'));
  const b = m[2] ? Number(m[2].replace(',', '.')) : null;
  const v = b != null && b > a ? b : a;
  const u = m[3].toLowerCase();
  const mult = u.startsWith('sek') ? 1 : u.startsWith('min') ? 60 : 3600;
  const seconds = Math.round(v * mult);
  if (!seconds || seconds > 24 * 3600) return null;
  return { seconds, label: m[0].trim() };
}

/** Sekunden -> "4:05" oder "1:02:00" */
export function formatClock(total) {
  const t = Math.max(0, Math.round(total));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Minuten als lesbarer Text: 5 -> "5 Min.", 90 -> "1 Std. 30 Min." */
export function formatMinutes(min) {
  const n = Math.round(Number(min) || 0);
  if (n <= 0) return '';
  if (n < 60) return `${n} Min.`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

/** Portionen-Text */
export function servingsLabel(n) {
  const v = Number(n) || 1;
  return `${formatDecimal(v, 1)} ${v === 1 ? 'Portion' : 'Portionen'}`;
}
