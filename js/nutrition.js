// Pure nutrition maths. No DOM, so it runs in node tests.
export const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'iron', 'calcium', 'b12', 'vitC', 'vitD', 'sodium', 'potassium'];
export const CORE = ['kcal', 'protein', 'carbs', 'fat'];
export const UNITS = { kcal: 'kcal', iron: 'mg', calcium: 'mg', b12: 'µg', vitC: 'mg', vitD: 'µg', sodium: 'mg', potassium: 'mg' };
export const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 };
export const KCAL_PER_KG = 7700; // energy in 1 kg body weight (common approximation)

// Mifflin-St Jeor (1990)
export const bmr = ({ sex, kg, cm, age }) => Math.round(10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161));

export function targets(p, kg = p.kg) {
  const b = bmr({ ...p, kg }), tdee = b * (ACTIVITY[p.activity] ?? 1.2);
  const lossCap = (kg * 0.01 * KCAL_PER_KG) / 7; // max 1% body weight per week
  const adj = p.goal === 'lose' ? -Math.min(500, lossCap) : p.goal === 'gain' ? 300 : 0;
  const floor = p.sex === 'male' ? 1500 : 1200;
  const kcal = Math.round(Math.max(floor, tdee + adj));
  const protein = Math.round(kg * (p.goal === 'maintain' ? 1.2 : 1.6));
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fibre = Math.round((kcal / 2000) * 30);
  return { bmr: b, tdee: Math.round(tdee), adj: Math.round(adj), floor, floored: tdee + adj < floor, kcal, protein, fat, carbs, fibre };
}

// Nutrients for `g` grams of a per-100 g food. null stays null.
export const scale = (per100, g) => Object.fromEntries(KEYS.map(k => [k, per100[k] == null ? null : (per100[k] * g) / 100]));

// Sum items [{per100, grams}]. Unknown (null) values are skipped and reported in `missing`.
export function totals(items) {
  const sum = Object.fromEntries(KEYS.map(k => [k, null])), missing = {};
  for (const it of items) {
    const v = scale(it.per100, it.grams);
    for (const k of KEYS) v[k] == null ? (missing[k] = true) : (sum[k] = (sum[k] ?? 0) + v[k]);
  }
  return { ...sum, missing, incomplete: CORE.some(k => missing[k]) };
}

// true if label kcal differs from 4/4/9 macro maths by > 15%; null if it can't be checked.
export function macroFlag(f) {
  if (!f.kcal || [f.protein, f.carbs, f.fat].some(v => v == null)) return null;
  return Math.abs(f.kcal - (4 * f.protein + 4 * f.carbs + 9 * f.fat)) / f.kcal > 0.15;
}

// ICMR-NIN 2020 adult RDAs, only for nutrients we are sure of.
export const rda = sex => ({ iron: sex === 'male' ? 19 : 29, calcium: 1000, vitC: sex === 'male' ? 80 : 65, b12: 2.5, vitD: 15 });

// points [{date:'YYYY-MM-DD', kg}] → adds avg of all points in the 7 days ending that date.
export function movingAvg(points) {
  const ps = [...points].sort((a, b) => a.date.localeCompare(b.date)), day = d => Date.parse(d) / 864e5;
  return ps.map(p => {
    const w = ps.filter(q => day(q.date) <= day(p.date) && day(q.date) > day(p.date) - 7);
    return { ...p, avg: w.reduce((s, q) => s + q.kg, 0) / w.length };
  });
}

// Home dish from ingredients [{f (per-100 g food), g}]. totalG = cooked weight (defaults to raw sum).
// A nutrient is null if any ingredient doesn't know it (never guessed).
export function recipePer100(ings, totalG) {
  const raw = ings.reduce((s, i) => s + i.g, 0), total = totalG > 0 ? totalG : raw;
  return Object.fromEntries(KEYS.map(k => [k, !ings.length || ings.some(i => i.f[k] == null) ? null : (ings.reduce((s, i) => s + (i.f[k] * i.g) / 100, 0) / total) * 100]));
}
