// Bundled foods + live search (USDA FoodData Central, Open Food Facts). Live failures fall back silently.
import { KEYS, macroFlag } from './nutrition.js';

let bundled = [];
export const norm = f => ({ ...f, ...Object.fromEntries(KEYS.map(k => [k, f[k] ?? null])), portions: f.portions?.length ? f.portions : [], flag: macroFlag(f) });
export async function loadFoods() {
  // Indian cooked dishes (INDB, IFCT-based) first, then the small staples list.
  const get = async u => { try { return (await (await fetch(u)).json()).foods.map(norm); } catch { return []; } };
  const [indb, staples] = await Promise.all([get('data/indb.json'), get('data/foods.json')]);
  bundled = [...indb, ...staples];
  return bundled;
}
export const allBundled = () => bundled;

const match = (q, name) => q.toLowerCase().split(/\s+/).every(w => name.toLowerCase().includes(w));
// Verified sources (INDB, USDA, your own) rank above recalled values; then names starting with the search word.
export const searchLocal = (q, extra = []) => {
  const w = q.toLowerCase().split(/\s+/)[0];
  return [...extra, ...bundled].filter(f => match(q, f.name)).sort((a, b) => (!a.verified - !b.verified) || (!a.name.toLowerCase().startsWith(w) - !b.name.toLowerCase().startsWith(w))).slice(0, 30);
};

const NUM = { kcal: ['208', '957', '958'], protein: ['203'], carbs: ['205'], fat: ['204'], fibre: ['291'], sugar: ['269', '269.3'],
  iron: ['303'], calcium: ['301'], b12: ['418'], vitC: ['401'], vitD: ['328'], sodium: ['307'], potassium: ['306'] };

async function usda(q, key) {
  const u = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=12&dataType=Foundation,SR%20Legacy`;
  const r = await fetch(u, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw r.status;
  return (await r.json()).foods.map(f => {
    const by = Object.fromEntries(f.foodNutrients.map(n => [String(n.nutrientNumber), n.value]));
    const v = Object.fromEntries(KEYS.map(k => [k, NUM[k].map(n => by[n]).find(x => x != null) ?? null]));
    const portions = (f.foodMeasures || []).filter(m => m.gramWeight > 0).slice(0, 4).map(m => ({ label: m.disseminationText, g: m.gramWeight }));
    return norm({ id: `usda:${f.fdcId}`, name: f.description, ...v, portions, source: 'USDA', verified: true });
  }).filter(f => f.kcal != null);
}

async function off(q) {
  const u = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,brands,nutriments,serving_quantity`;
  const r = await fetch(u, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw r.status;
  return (await r.json()).products.map(p => {
    const n = p.nutriments || {}, g = k => (n[k] === '' || n[k] == null ? null : +n[k]);
    const kcal = g('energy-kcal_100g') ?? (g('energy_100g') != null ? g('energy_100g') / 4.184 : null);
    const sodium = g('sodium_100g') != null ? g('sodium_100g') * 1000 : null;
    return norm({ id: `off:${p.code}`, name: [p.product_name, p.brands].filter(Boolean).join(' · '), kcal, protein: g('proteins_100g'), carbs: g('carbohydrates_100g'),
      fat: g('fat_100g'), fibre: g('fiber_100g'), sugar: g('sugars_100g'), sodium, portions: +p.serving_quantity > 0 ? [{ label: '1 serving', g: +p.serving_quantity }] : [],
      source: 'OFF', verified: false }); // crowd-sourced → user should check
  }).filter(f => f.name && f.kcal != null);
}

export async function searchLive(q, cfg) {
  const rs = await Promise.allSettled([usda(q, cfg.USDA_KEY || 'DEMO_KEY'), off(q)]);
  return rs.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
}
