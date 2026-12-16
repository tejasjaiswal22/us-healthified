// Bundled foods + live search (USDA FoodData Central, Open Food Facts). Live failures fall back silently.
import { KEYS, macroFlag } from './nutrition.js';

let bundled = [];
// INDB's "1 bowl/glass" is one recipe serving (47 g to 1 kg). Wet dishes and drinks also get standard Indian household
// measures (assumes ~1 g per ml, see README) and those become the default; the INDB serving stays as an option.
const STD = { drink: [{ label: '1 cup (150 ml)', g: 150, std: true }, { label: '1 glass (250 ml)', g: 250, std: true }], wet: [{ label: '1 katori', g: 150, std: true }] };
const withStd = f => { const l = f.portions?.[0]?.label || '', k = /glass|tea cup|half-pint/.test(l) ? 'drink' : /bowl|plate|dish|\bcup/.test(l) ? 'wet' : null;
  return k ? { ...f, portions: [...STD[k], ...f.portions] } : f; };
export const norm = f => ({ ...f, ...Object.fromEntries(KEYS.map(k => [k, f[k] ?? null])), portions: f.portions?.length ? f.portions : [], flag: macroFlag(f) });
export async function loadFoods() {
  // Indian cooked dishes (INDB, IFCT-based) first, then the small staples list.
  const get = async u => { try { return (await (await fetch(u)).json()).foods.map(f => norm(f.source === 'INDB' ? withStd(f) : f)); } catch { return []; } };
  const [indb, staples] = await Promise.all([get('data/indb.json'), get('data/foods.json')]);
  bundled = [...indb, ...staples];
  return bundled;
}
export const allBundled = () => bundled;

// Everyday words → how the databases name things (e.g. INDB calls milk tea "Hot tea (Garam Chai)").
// Phrases are rewritten; single words also match their alternatives (dahi finds dahi or curd).
const PHRASE = [[/\b(milk tea|doodh (wali )?chai|masala chai|cutting chai|adrak chai)\b/g, 'chai'], [/\b(milk|filter) coffee\b/g, 'coffee']];
const ALT = { chai: ['tea'], chawal: ['rice'], dahi: ['curd'], curd: ['dahi'], anda: ['egg'], aloo: ['potato'], sabzi: ['vegetable'], subzi: ['vegetable'],
  bhindi: ['okra'], rajma: ['kidney bean'], chole: ['chickpea', 'chana'], paratha: ['parantha'], parantha: ['paratha'], gobi: ['cauliflower', 'gobhi'] };
const words = q => PHRASE.reduce((s, [re, to]) => s.replace(re, to), q.toLowerCase().trim()).split(/\s+/).filter(Boolean).map(w => [w, ...(ALT[w] || [])]);
// A word matches the start of any word in the name, so "tea" finds "Hot tea" but not "steamed".
const hit1 = (w, name) => new RegExp('(^|[^a-z])' + w.replace(/[^a-z0-9 ]/g, '')).test(name.toLowerCase());
const hit = (alts, name) => alts.some(w => hit1(w, name));
// Per word: the word itself as a whole word 3, as a word start 2, an alternative 1.
const score = (alts, name) => new RegExp('(^|[^a-z])' + alts[0].replace(/[^a-z0-9 ]/g, '') + '([^a-z]|$)').test(name.toLowerCase()) ? 3 : hit1(alts[0], name) ? 2 : hit(alts, name) ? 1 : 0;
// Foods matching every word come first; if that finds little, foods matching some of the words follow.
// Ties: matches the first word, closer word match, verified sources (INDB, USDA, your own) above recalled values, shorter names.
export const searchLocal = (q, extra = []) => {
  const ws = words(q); if (!ws.length) return [];
  const scored = [...extra, ...bundled].map(f => [f, ws.filter(w => hit(w, f.name)).length, ws.reduce((t, w) => t + score(w, f.name), 0)]).filter(([, n]) => n > 0);
  const all = scored.filter(([, n]) => n === ws.length).length >= 5;
  return scored.filter(([, n]) => !all || n === ws.length)
    .sort(([a, n, x], [b, m, y]) => (m - n) || (!hit(ws[0], a.name) - !hit(ws[0], b.name)) || (y - x) || (!a.verified - !b.verified) || (a.name.length - b.name.length))
    .map(([f]) => f).slice(0, 30);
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
