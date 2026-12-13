import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIngredientLine as p, parseNumber, formatIngredient as f, formatFraction, formatDecimal,
  findDuration, formatClock, formatMinutes, servingsLabel, inflectName, singularKey, ingredientToText,
} from '../../src/lib/quantity.js';

test('Zahlen parsen', () => {
  assert.equal(parseNumber('150'), 150);
  assert.equal(parseNumber('0,5'), 0.5);
  assert.equal(parseNumber('1.5'), 1.5);
  assert.equal(parseNumber(',5'), 0.5);
  assert.equal(parseNumber('1/2'), 0.5);
  assert.equal(parseNumber('1 1/2'), 1.5);
  assert.equal(parseNumber('1½'), 1.5);
  assert.equal(parseNumber('¾'), 0.75);
  assert.equal(parseNumber('1/0'), null);
  assert.equal(parseNumber('abc'), null);
});

test('Zutatenzeilen parsen', () => {
  assert.deepEqual(p('150 g Naturjoghurt (3,5 % Fett)'),
    { amount: 150, amountMax: null, unit: 'g', name: 'Naturjoghurt (3,5 % Fett)', note: '', approx: false });
  assert.deepEqual(p('150g Joghurt'), { amount: 150, amountMax: null, unit: 'g', name: 'Joghurt', note: '', approx: false });
  assert.deepEqual(p('2-3 EL Honig'), { amount: 2, amountMax: 3, unit: 'EL', name: 'Honig', note: '', approx: false });
  assert.deepEqual(p('2 – 3 EL Honig'), { amount: 2, amountMax: 3, unit: 'EL', name: 'Honig', note: '', approx: false });
  assert.deepEqual(p('1 Prise Zimt'), { amount: 1, amountMax: null, unit: 'Prise', name: 'Zimt', note: '', approx: false });
  assert.deepEqual(p('eine Prise Salz'), { amount: 1, amountMax: null, unit: 'Prise', name: 'Salz', note: '', approx: false });
  assert.deepEqual(p('ein halbes Brötchen'), { amount: 0.5, amountMax: null, unit: '', name: 'Brötchen', note: '', approx: false });
  assert.deepEqual(p('10 g Walnüsse, grob gehackt'), { amount: 10, amountMax: null, unit: 'g', name: 'Walnüsse', note: 'grob gehackt', approx: false });
  assert.deepEqual(p('ca. 200 ml Milch'), { amount: 200, amountMax: null, unit: 'ml', name: 'Milch', note: '', approx: true });
  assert.deepEqual(p('2 Eier'), { amount: 2, amountMax: null, unit: '', name: 'Eier', note: '', approx: false });
  assert.deepEqual(p('1½ TL Backpulver'), { amount: 1.5, amountMax: null, unit: 'TL', name: 'Backpulver', note: '', approx: false });
  assert.deepEqual(p('1 l Milch'), { amount: 1, amountMax: null, unit: 'l', name: 'Milch', note: '', approx: false });
  assert.deepEqual(p('1 Pck. Vanillezucker'), { amount: 1, amountMax: null, unit: 'Packung', name: 'Vanillezucker', note: '', approx: false });
  assert.deepEqual(p('Salz und Pfeffer'), { amount: null, amountMax: null, unit: '', name: 'Salz und Pfeffer', note: '', approx: false });
  assert.deepEqual(p('etwas Butter'), { amount: null, amountMax: null, unit: '', name: 'etwas Butter', note: '', approx: false });
  assert.deepEqual(p('Cashewkerne'), { amount: null, amountMax: null, unit: '', name: 'Cashewkerne', note: '', approx: false });
  assert.deepEqual(p('- 1 Hand voll Spinat'), { amount: 1, amountMax: null, unit: 'Handvoll', name: 'Spinat', note: '', approx: false });
  assert.deepEqual(p('  '), { amount: null, amountMax: null, unit: '', name: '', note: '', approx: false });
  assert.deepEqual(p('3 Knoblauchzehen, fein gehackt (oder 1 TL Pulver)'),
    { amount: 3, amountMax: null, unit: '', name: 'Knoblauchzehen', note: 'fein gehackt (oder 1 TL Pulver)', approx: false });
});

test('Brüche und Dezimalzahlen formatieren', () => {
  assert.equal(formatFraction(1), '1');
  assert.equal(formatFraction(0.5), '½');
  assert.equal(formatFraction(1.5), '1½');
  assert.equal(formatFraction(0.333), '⅓');
  assert.equal(formatFraction(2.25), '2¼');
  assert.equal(formatFraction(0.66), '⅔');
  assert.equal(formatFraction(0.97), '1');
  assert.equal(formatFraction(0.01), '⅛');
  assert.equal(formatFraction(12.4), '12');
  assert.equal(formatDecimal(7.5), '7,5');
  assert.equal(formatDecimal(1.25), '1,25');
  assert.equal(formatDecimal(150), '150');
});

test('Skalieren und Anzeigen', () => {
  const j = p('150 g Naturjoghurt');
  assert.equal(f(j, 1).qty, '150 g');
  assert.equal(f(j, 2).qty, '300 g');
  assert.equal(f(j, 3).qty, '450 g');
  assert.equal(f(j, 8).qty, '1,2 kg');
  assert.equal(f(p('1 kg Kartoffeln'), 0.5).qty, '500 g');
  assert.equal(f(p('250 ml Sahne'), 4).qty, '1 l');
  assert.equal(f(p('0,5 l Milch'), 1).qty, '0,5 l');
  assert.equal(f(p('7 g Hefe'), 1.5).qty, '10,5 g');
  assert.equal(f(p('1 TL Honig'), 1).qty, '1 TL');
  assert.equal(f(p('1 TL Honig'), 1.5).qty, '1½ TL');
  assert.equal(f(p('1 TL Honig'), 0.5).qty, '½ TL');
  assert.equal(f(p('1 Prise Zimt'), 2).qty, '2 Prisen');
  assert.equal(f(p('1 Prise Zimt'), 1).qty, '1 Prise');
  assert.equal(f(p('1 Dose Tomaten'), 1.5).qty, '1½ Dosen');
  assert.equal(f(p('2-3 EL Öl'), 2).qty, '4–6 EL');
  assert.equal(f(p('ca. 200 ml Milch'), 1).qty, 'ca. 200 ml');
  assert.equal(f(p('Salz'), 3).qty, '');
  assert.equal(f(p('Salz'), 3).name, 'Salz');
});

test('Einzahl und Mehrzahl bei Namen', () => {
  assert.deepEqual(f(p('2 Eier'), 0.5), { qty: '1', name: 'Ei', note: '' });
  assert.deepEqual(f(p('1 Ei'), 3), { qty: '3', name: 'Eier', note: '' });
  assert.equal(f(p('1 Zwiebel, gewürfelt'), 2).name, 'Zwiebeln');
  assert.equal(inflectName('Banane', 2), 'Bananen');
  assert.equal(inflectName('Äpfel', 1), 'Apfel');
  assert.equal(inflectName('Haferflocken', 2), 'Haferflocken');
  assert.equal(singularKey('Eier'), 'ei');
  assert.equal(singularKey('  Zwiebeln  '), 'zwiebel');
  assert.equal(ingredientToText(p('10 g Walnüsse, grob gehackt'), 2), '20 g Walnüsse, grob gehackt');
});

test('Zeiten in Schritten finden', () => {
  assert.deepEqual(findDuration('5 Minuten quellen lassen'), { seconds: 300, label: '5 Minuten' });
  assert.deepEqual(findDuration('2–3 Minuten rösten'), { seconds: 180, label: '2–3 Minuten' });
  assert.deepEqual(findDuration('Bei 180 Grad 1 Std. backen'), { seconds: 3600, label: '1 Std.' });
  assert.deepEqual(findDuration('30 Sek. mixen'), { seconds: 30, label: '30 Sek.' });
  assert.equal(findDuration('Alles verrühren'), null);
  assert.equal(findDuration('5 Minzblätter'), null);
  assert.equal(formatClock(305), '5:05');
  assert.equal(formatClock(3720), '1:02:00');
  assert.equal(formatMinutes(5), '5 Min.');
  assert.equal(formatMinutes(90), '1 Std. 30 Min.');
  assert.equal(formatMinutes(120), '2 Std.');
  assert.equal(servingsLabel(1), '1 Portion');
  assert.equal(servingsLabel(4), '4 Portionen');
});
