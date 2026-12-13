// Startrezept, das beim ersten Öffnen der App angelegt wird.
// Zutaten als Textzeilen – sie werden mit parseIngredientLine() in Menge/Einheit/Name zerlegt.
// Nährwerte: berechnet aus Open-Food-Facts-Medianen (siehe data/naehrwerte-startrezept.json).
import { parseIngredientLine } from './lib/quantity.js';

export const SEED_RECIPES = [
  {
    id: 'seed-joghurt-hafer',
    title: 'Joghurt mit Haferflocken & Beeren',
    description:
      'Der schnelle Abendsnack: cremiger Joghurt, nussig geröstete Haferflocken, Heidelbeeren und ein Hauch Zimt. In 5 Minuten fertig.',
    category: 'Snack',
    tags: ['Abends', 'Schnell', 'Vegetarisch'],
    servings: 1,
    minutes: 5,
    image: { full: 'seed/joghurt-hafer.jpg', thumb: 'seed/joghurt-hafer-thumb.jpg' },
    ingredientLines: [
      '150 g Naturjoghurt (3,5 % Fett), oder Skyr für mehr Eiweiß',
      '30 g Haferflocken, zart',
      '50 g Heidelbeeren, frisch oder TK (aufgetaut)',
      '1 TL Honig, oder Ahornsirup',
      '10 g Walnusskerne, grob gehackt',
      '1 Prise Zimt',
    ],
    steps: [
      'Haferflocken in einer Pfanne ohne Fett bei mittlerer Hitze 2–3 Minuten rösten, bis sie duften und leicht goldbraun sind. Kurz abkühlen lassen. (Optional – ungeröstet geht auch.)',
      'Joghurt in eine Schale geben und mit dem Zimt glatt rühren.',
      'Haferflocken darüberstreuen oder unterheben. Wer es weicher mag, lässt alles 5 Minuten quellen.',
      'Heidelbeeren und Walnüsse darauf verteilen, mit Honig beträufeln und sofort genießen.',
    ],
    notes: [
      'Mehr Eiweiß: Joghurt ganz oder zur Hälfte durch Skyr oder Magerquark ersetzen.',
      'Knuspriger: Haferflocken erst direkt vor dem Essen darüberstreuen.',
      'TK-Beeren am Nachmittag in den Kühlschrank stellen, dann sind sie abends aufgetaut.',
    ].join('\n'),
    nutrition: {
      kcal: 335,
      protein: 13,
      carbs: 35,
      fat: 15,
      fiber: 5,
      sugar: 17,
      note: 'Richtwerte pro Portion, berechnet mit Durchschnittswerten aus Open Food Facts (1 TL Honig ≈ 7 g).',
    },
  },
];

let n = 0;
const iid = () => `i_seed_${++n}`;

/** Startrezept in das Speicherformat der App bringen */
export function buildSeedRecipe(seed, now = Date.now()) {
  const { ingredientLines, ...rest } = seed;
  return {
    ...rest,
    ingredients: ingredientLines.map((line) => ({ id: iid(), ...parseIngredientLine(line) })),
    steps: seed.steps.map((text, i) => ({ id: `st_seed_${i + 1}`, text })),
    favorite: false,
    createdAt: now,
    updatedAt: now,
  };
}
