import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToList, addTextToList, itemLabel, sortList, listToText, mergeKey } from '../../src/lib/shopping.js';
import { parseIngredientLine as p } from '../../src/lib/quantity.js';

const yog = { id: 'r1', title: 'Joghurt-Bowl' };

test('Zutaten werden zusammengeführt', () => {
  let { list, added } = addToList([], [p('150 g Joghurt'), p('30 g Haferflocken'), p('1 Prise Zimt')], yog, 1000);
  assert.equal(added, 3);
  ({ list } = addToList(list, [p('0,85 kg Joghurt'), p('2 Prisen Zimt')], { id: 'r2', title: 'Kuchen' }, 2000));
  assert.equal(list.length, 3);
  const j = list.find((x) => x.name === 'Joghurt');
  assert.equal(j.amount, 1);
  assert.equal(j.unit, 'kg');
  assert.deepEqual(itemLabel(j).qty, '1 kg');
  assert.deepEqual(j.sources.map((s) => s.id), ['r1', 'r2']);
  const z = list.find((x) => x.name === 'Zimt');
  assert.equal(itemLabel(z).qty, '3 Prisen');
});

test('Unterschiedliche Einheiten bleiben getrennt', () => {
  const { list } = addToList([], [p('1 EL Honig'), p('20 g Honig'), p('Salz'), p('Salz')], null, 1);
  assert.equal(list.length, 3);
  assert.equal(list.filter((x) => x.name === 'Salz').length, 1);
});

test('Einzahl/Mehrzahl wird beim Zusammenführen erkannt', () => {
  const { list } = addToList([], [p('1 Ei'), p('2 Eier')], null, 1);
  assert.equal(list.length, 1);
  assert.equal(list[0].amount, 3);
  assert.equal(mergeKey({ name: 'Eier', amount: 1, unit: '' }), mergeKey({ name: 'ei', amount: 2, unit: '' }));
});

test('Abgehakte Einträge werden nicht weiter addiert', () => {
  let { list } = addToList([], [p('200 g Mehl')], null, 1);
  list[0].checked = true;
  ({ list } = addToList(list, [p('300 g Mehl')], null, 2));
  assert.equal(list.length, 2);
});

test('Freitext, Sortierung, Text zum Teilen', () => {
  let { list } = addTextToList([], '500 g Mehl', 1);
  ({ list } = addTextToList(list, '2 Zitronen', 2));
  ({ list } = addTextToList(list, '   ', 3));
  assert.equal(list.length, 2);
  list[0].checked = true;
  const sorted = sortList(list);
  assert.equal(sorted[0].name, 'Zitronen');
  assert.equal(listToText(list), 'Einkaufsliste\n• 2 Zitronen');
});
