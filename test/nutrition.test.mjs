// Run: node test/nutrition.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../js/nutrition.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };

t('BMR male 30y 80kg 180cm = 1780', () => assert.equal(N.bmr({ sex: 'male', age: 30, kg: 80, cm: 180 }), 1780));
t('BMR female 30y 60kg 165cm = 1320', () => assert.equal(N.bmr({ sex: 'female', age: 30, kg: 60, cm: 165 }), 1320));
t('maintain = BMR × activity', () => assert.equal(N.targets({ sex: 'male', age: 30, kg: 80, cm: 180, activity: 'moderate', goal: 'maintain' }).kcal, Math.round(1780 * 1.55)));
t('lose = −500 when 1% cap allows', () => assert.equal(N.targets({ sex: 'male', age: 30, kg: 80, cm: 180, activity: 'moderate', goal: 'lose' }).kcal, Math.round(1780 * 1.55 - 500)));
t('lose capped at 1% bw/week (45 kg → 495)', () => assert.equal(N.targets({ sex: 'female', age: 25, kg: 45, cm: 150, activity: 'active', goal: 'lose' }).adj, -495));
t('gain = +300', () => assert.equal(N.targets({ sex: 'male', age: 30, kg: 80, cm: 180, activity: 'sedentary', goal: 'gain' }).kcal, Math.round(1780 * 1.2 + 300)));
t('floor 1200 women', () => { const x = N.targets({ sex: 'female', age: 60, kg: 45, cm: 150, activity: 'sedentary', goal: 'lose' }); assert.equal(x.kcal, 1200); assert.ok(x.floored); });
t('floor 1500 men', () => assert.equal(N.targets({ sex: 'male', age: 70, kg: 50, cm: 155, activity: 'sedentary', goal: 'lose' }).kcal, 1500));
t('protein 1.6 g/kg lose, 1.2 maintain', () => {
  assert.equal(N.targets({ sex: 'male', age: 30, kg: 80, cm: 180, activity: 'light', goal: 'lose' }).protein, 128);
  assert.equal(N.targets({ sex: 'male', age: 30, kg: 80, cm: 180, activity: 'light', goal: 'maintain' }).protein, 96);
});
t('null excluded from totals, day marked incomplete', () => {
  const tot = N.totals([{ per100: { kcal: 100, protein: 10, carbs: 0, fat: null }, grams: 200 }, { per100: { kcal: 50, protein: null, carbs: 5, fat: 1 }, grams: 100 }]);
  assert.equal(tot.kcal, 250); assert.equal(tot.protein, 20); assert.equal(tot.fat, 1);
  assert.ok(tot.incomplete); assert.ok(tot.missing.fat && tot.missing.protein);
  assert.equal(tot.iron, null, 'all-unknown nutrient stays null, never 0');
});
t('complete data is not incomplete', () => assert.equal(N.totals([{ per100: { kcal: 100, protein: 5, carbs: 10, fat: 4 }, grams: 100 }]).incomplete, false));
t('4/4/9 flag > 15%', () => {
  assert.equal(N.macroFlag({ kcal: 100, protein: 5, carbs: 10, fat: 4 }), false); // 96
  assert.equal(N.macroFlag({ kcal: 200, protein: 5, carbs: 10, fat: 4 }), true);
  assert.equal(N.macroFlag({ kcal: 100, protein: null, carbs: 10, fat: 4 }), null);
});
t('7-day moving average', () => {
  const m = N.movingAvg([{ date: '2026-01-01', kg: 80 }, { date: '2026-01-03', kg: 82 }, { date: '2026-01-09', kg: 78 }]);
  assert.equal(m[1].avg, 81); assert.equal(m[2].avg, 80); // Jan 9 window = Jan 3..9
});
t('recipe per 100 g uses cooked weight, unknown stays null', () => {
  const r = N.recipePer100([{ f: { kcal: 100, protein: 10, iron: 1 }, g: 200 }, { f: { kcal: 900, protein: 0, iron: null }, g: 10 }], 400);
  assert.equal(r.kcal, (200 + 90) / 4); assert.equal(r.protein, 5); assert.equal(r.iron, null);
});
t('indb.json: 1,014 Indian recipes, valid numbers, sane servings', () => {
  const { foods } = JSON.parse(readFileSync(new URL('../data/indb.json', import.meta.url)));
  assert.equal(foods.length, 1014);
  for (const f of foods) {
    assert.equal(f.source, 'INDB');
    for (const k of N.KEYS) assert.ok(f[k] === null || (typeof f[k] === 'number' && f[k] >= 0), `${f.name}.${k}`);
    assert.ok(f.portions.every(p => p.g >= 1 && p.g <= 2000), f.name);
  }
  const roti = foods.find(f => f.name === 'Chapati/Roti');
  assert.ok(roti && Math.abs(roti.kcal - 202.3) < 0.1 && roti.portions[0].g === 36, 'roti matches INDB');
  console.log(`  ${foods.filter(N.macroFlag).length} INDB dishes flagged by 4/4/9`);
});
t('foods.json: valid fields, sources, no invented values', () => {
  const { foods } = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
  assert.ok(foods.length >= 55);
  const ids = new Set();
  for (const f of foods) {
    assert.ok(!ids.has(f.id), 'dup id ' + f.id); ids.add(f.id);
    assert.ok(['IFCT2017', 'USDA', 'OFF', 'user', 'INDB'].includes(f.source), f.name);
    assert.equal(typeof f.verified, 'boolean');
    for (const k of N.KEYS) assert.ok(f[k] === null || (typeof f[k] === 'number' && f[k] >= 0), `${f.name}.${k}`);
    assert.ok(f.portions.length && f.portions.every(p => p.label && p.g > 0), f.name);
  }
  const flagged = foods.filter(N.macroFlag).map(f => f.name);
  console.log(`  ${foods.length} foods, ${flagged.length} flagged by 4/4/9: ${flagged.join(', ')}`);
});
console.log(`\n${n} tests passed`);
