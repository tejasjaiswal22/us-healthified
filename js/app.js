import * as S from './store.js';
import * as N from './nutrition.js';
import * as F from './foods.js';
import { h, ring, toast, sheet, buzz } from './ui.js';
import * as Y from './sync.js';

let cfg = { USDA_KEY: 'DEMO_KEY', SUPABASE_URL: '', SUPABASE_ANON_KEY: '' };
try { cfg = { ...cfg, ...(await import('../config.js')).default }; } catch { /* no config.js yet */ }
await F.loadFoods();

const MEALS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
export const THEMES = {
  coral: { name: 'Coral', accent: '#E2563B' }, rose: { name: 'Rosé', accent: '#C2577A' }, teal: { name: 'Teal', accent: '#2F8F83' },
  plum: { name: 'Plum', accent: '#7A5C9E' }, sage: { name: 'Sage', accent: '#5E8B62' }, honey: { name: 'Honey', accent: '#C98F2E' },
};
const themeOf = p => (p?.theme && THEMES[p.theme] ? p.theme : p?.color === '#2F8F83' ? 'teal' : 'coral');
const accent = p => THEMES[themeOf(p)].accent;
const $view = document.getElementById('view');
const r1 = v => (v == null ? 'n/a' : String(Math.round(v * 10) / 10));
const r0 = v => (v == null ? 'n/a' : String(Math.round(v)));
const fmt = n => Math.round(n).toLocaleString();
const defaultMeal = () => { const hr = new Date().getHours(); return hr < 11 ? 'Breakfast' : hr < 16 ? 'Lunch' : hr < 19 ? 'Snack' : 'Dinner'; };
const greet = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'; };
const avatar = (p, size = 44) => h('div', { class: 'avatar', style: `--a:${accent(p)};width:${size}px;height:${size}px;font-size:${size * 0.42}px` }, (p?.name || '?')[0].toUpperCase());
const ICON = {
  today: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  together: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  progress: '<path d="M4 19h16M6 15l4-4 3 3 5-6"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
};
const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = ICON[n]; return s; };

// ---------- data helpers ----------
let idx = null, memo = {}; // caches, rebuilt after any change
S.onChange(() => { idx = null; memo = {}; });
const cached = (k, f) => (k in memo ? memo[k] : (memo[k] = f()));
const foodsOn = (pid, date) => (idx ??= Object.values(S.doc.entries).reduce((m, e) => { if (!e.deleted && e.type === 'food') (m[e.pid + e.date] ??= []).push(e); return m; }, {}))[pid + date] || [];
const people = () => Object.values(S.doc.profiles).filter(p => !p.deleted);
const partner = () => { const me = S.me(), o = people().filter(p => p.pid !== S.local.me).sort((a, b) => b.updatedAt - a.updatedAt);
  return o.find(p => p.name.trim().toLowerCase() !== me?.name.trim().toLowerCase()) || o[0]; };
const weekStart = d => S.addDays(d, -((new Date(d + 'T12:00').getDay() + 6) % 7));
const latestKg = p => S.entries(e => e.type === 'weight' && e.pid === p.pid).sort((a, b) => b.date.localeCompare(a.date))[0]?.kg ?? p.kg;
const targetsFor = p => cached('t' + p.pid, () => N.targets(p, latestKg(p)));
const customFoods = () => S.entries(e => e.type === 'cfood').map(e => F.norm(e.food));
const favs = pid => S.entries(e => e.type === 'fav' && e.pid === pid).map(e => F.norm(e.food));
const findFood = id => [...customFoods(), ...F.allBundled()].find(f => f.id === id);
// Per food: the latest log (for "your usual amount") and how often it was eaten at each meal.
const usual = pid => cached('u' + pid, () => { const m = new Map();
  for (const e of S.entries(e => e.type === 'food' && e.pid === pid && e.foodId !== 'quick').sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (!m.has(e.foodId)) m.set(e.foodId, { last: e, meals: {} });
    const u = m.get(e.foodId); u.meals[e.meal] = (u.meals[e.meal] || 0) + 1;
  }
  return m; });
const entryFood = e => findFood(e.foodId) || F.norm({ id: e.foodId, name: e.name, ...e.per100, portions: e.portions, source: e.source, verified: e.verified });
// Most recent first, but foods you've had at this meal before come first.
const recents = (pid, meal) => [...usual(pid).values()].sort((a, b) => !a.meals[meal] - !b.meals[meal]).slice(0, 12).map(u => entryFood(u.last));
const G100 = { label: '100 g', g: 100 };
const fq = q => (Math.floor(q) || '') + ['', '¼', '½', '¾'][Math.round((q % 1) * 4) % 4] || '0';
// Default serving: the amount you used last time, else the food's first household portion.
function serving(f, pid) {
  const l = usual(pid).get(f.id)?.last, u0 = f.portions[0] ?? G100;
  if (!l) return { unit: u0, qty: 1, grams: u0.g };
  const unit = l.unit && [...f.portions, G100].find(u => u.label === l.unit);
  return unit ? { unit, qty: l.qty || 1, grams: l.grams } : { unit: G100, qty: l.grams / 100, grams: l.grams };
}
const qtyLabel = (qty, label) => qty === 1 || qty == null ? label : `${fq(qty)} × ${label.replace(/^1 /, '')}`;
const servingText = s => s.unit === G100 ? `${r0(s.grams)} g` : `${qtyLabel(s.qty, s.unit.label)} · ${r0(s.grams)} g`;
const logFood = (pid, date, meal, f, grams, unit = null, qty = null, id = S.uid()) => (S.put({ id, type: 'food', pid, date, meal, foodId: f.id, name: f.name, grams, unit: unit?.label ?? null, qty,
  per100: Object.fromEntries(N.KEYS.map(k => [k, f[k]])), portions: f.portions, source: f.source, verified: f.verified, flag: f.flag }), id);
const copyMeal = (pid, from, to, meal) => foodsOn(pid, from).filter(e => e.meal === meal).forEach(e => S.put({ ...e, id: S.uid(), date: to }));
const badges = f => [!f.verified && h('span', { class: 'badge', title: 'Recalled or crowd-sourced value: please check against the label' }, '≈ check'),
  f.flag && h('span', { class: 'badge warn', title: 'kcal differs from 4/4/9 macro maths by more than 15%' }, '⚑ kcal≠macros')];

// Move everything a duplicate profile logged onto another profile, then retire the duplicate.
function mergeProfile(fromPid, toPid) {
  const now = Date.now(), E = S.doc.entries;
  for (const e of Object.values(E)) {
    if (e.type === 'cheer' && e.to === fromPid) E[e.id] = { ...e, to: toPid, updatedAt: now };
    if (e.pid !== fromPid || e.deleted) continue;
    const keyed = ['steps', 'water', 'weight'].includes(e.type) ? `${e.type}:${toPid}:${e.date}` : e.type === 'fav' ? `fav:${toPid}:${e.food?.id}` : null;
    if (!keyed) { E[e.id] = { ...e, pid: toPid, updatedAt: now }; continue; }
    if (!E[keyed] || E[keyed].deleted || E[keyed].updatedAt < e.updatedAt) E[keyed] = { ...e, id: keyed, pid: toPid, updatedAt: now };
    E[e.id] = { ...e, deleted: true, updatedAt: now };
  }
  S.doc.profiles[fromPid] = { ...S.doc.profiles[fromPid], deleted: true, updatedAt: now };
  S.save();
}

// ---------- start / pairing ----------
let start = { step: 'welcome' };
const go = st => { start = st; render(); };
function themePicker(cur, onPick) {
  return h('div', { class: 'swatches' }, Object.entries(THEMES).map(([k, t]) => h('button', { type: 'button', class: 'swatch' + (k === cur ? ' on' : ''), style: `--a:${t.accent}`, 'aria-label': t.name,
    onclick: () => onPick(k) }, h('span', null), h('small', null, t.name))));
}
function profileForm(p, btn, onSave, withKg) {
  let theme = themeOf(p);
  const sel = (name, opts, v) => h('select', { name }, opts.map(([k, l]) => h('option', { value: k, selected: k === v }, l)));
  const num = (name, v, min, max, step = 1) => h('input', { name, type: 'number', inputmode: 'decimal', min, max, step, required: true, value: v ?? '' });
  const row = (l, el) => h('label', null, h('span', null, l), el);
  const pick = h('div');
  const drawPick = () => pick.replaceChildren(themePicker(theme, k => { theme = k; applyTheme(k); drawPick(); }));
  drawPick();
  const f = h('form', { class: 'card form' },
    row('Name', h('input', { name: 'name', required: true, maxlength: 20, value: p.name || '' })),
    row('Your colour', pick),
    row('Sex (used by the BMR formula)', sel('sex', [['female', 'Female'], ['male', 'Male']], p.sex)),
    h('div', { class: 'two' }, row('Age', num('age', p.age, 15, 100)), row('Height (cm)', num('cm', p.cm, 120, 230))),
    withKg && row('Weight (kg)', num('kg', p.kg, 30, 300, 0.1)),
    row('Activity', sel('activity', [['sedentary', 'Mostly sitting (×1.2)'], ['light', 'Light exercise 1–3 days/wk (×1.375)'], ['moderate', 'Moderate 3–5 days/wk (×1.55)'], ['active', 'Hard exercise 6–7 days/wk (×1.725)']], p.activity || 'light')),
    row('Goal', sel('goal', [['lose', 'Lose weight'], ['maintain', 'Maintain'], ['gain', 'Gain weight']], p.goal || 'maintain')),
    row('Daily step goal', num('stepGoal', p.stepGoal ?? 6000, 1000, 30000, 500)),
    h('button', { class: 'btn' }, btn));
  f.onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    for (const k of ['age', 'cm', 'kg', 'stepGoal']) if (d[k] != null) d[k] = +d[k];
    onSave({ ...d, theme, color: THEMES[theme].accent });
  };
  return f;
}

async function joinSpace(code, msg) {
  code = code.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (code.length !== 12) return void (msg.textContent = 'Codes are 12 letters and numbers.');
  msg.textContent = 'Joining…';
  try {
    const remote = await Y.getSpace(code);
    if (!remote) return void (msg.textContent = 'No space with that code. Check for typos?');
    S.local.code = code;
    Y.adopt(remote);
    return true;
  } catch { msg.textContent = 'Couldn’t reach the server. Check your connection and try again.'; }
}

function viewStart() {
  const hero = h('div', { class: 'welcome' }, h('div', { class: 'logo' }, h('span'), h('span')), h('h1', { class: 'big' }, 'Us, ', h('b', null, 'Healthified')),
    h('p', null, 'Eat well, move more and keep each other going. No sign-up, no email.'));
  if (start.step === 'welcome') return h('div', { class: 'stack start' }, hero,
    Y.configured() ? [
      h('button', { class: 'btn', onclick: () => { S.local.code = Y.newCode(); S.save(true); go({ step: 'profile' }); } }, 'Create our space'),
      h('button', { class: 'btn ghost', onclick: () => go({ step: 'join' }) }, 'Join with a code'),
      h('button', { class: 'link center', onclick: () => { S.local.solo = true; S.save(true); go({ step: 'profile' }); } }, 'Try it on my own first')]
      : h('button', { class: 'btn', onclick: () => { S.local.solo = true; S.save(true); go({ step: 'profile' }); } }, 'Let’s begin'));
  if (start.step === 'join') {
    const msg = h('small', { class: 'muted' }), inp = h('input', { class: 'code-in', placeholder: 'abcd efgh jkmn', maxlength: 16, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
    return h('div', { class: 'stack start' }, h('h1', null, 'Join your ', h('b', null, 'partner')), h('p', { class: 'muted' }, 'Ask them for the 12-character code in their Me tab.'),
      inp, msg, h('button', { class: 'btn', onclick: async () => { if (await joinSpace(inp.value, msg)) go(people().length ? { step: 'who' } : { step: 'profile' }); } }, 'Join'),
      h('button', { class: 'link center', onclick: () => go({ step: 'welcome' }) }, '← Back'));
  }
  if (start.step === 'who') return h('div', { class: 'stack start' }, h('h1', null, 'Who’s ', h('b', null, 'this?')),
    h('p', { class: 'muted' }, 'Already set up on another phone? Pick your name to bring all your logs here.'),
    people().map(p => h('button', { class: 'who', onclick: () => { S.local.me = p.pid; S.save(); Y.syncNow(); toast(`Welcome back, ${p.name} 💛`); } }, avatar(p), h('b', null, p.name))),
    h('button', { class: 'btn ghost', onclick: () => go({ step: 'profile' }) }, 'I’m new here'));
  const taken = people().map(themeOf);
  return h('div', { class: 'stack start' }, h('h1', null, 'About ', h('b', null, 'you')), h('p', { class: 'muted' }, 'This sets your calorie and protein targets.'),
    profileForm({ theme: taken.includes('coral') ? 'rose' : 'coral' }, 'Start', d => {
      const pid = S.uid();
      S.local.me = pid;
      S.setProfile({ pid, ...d });
      S.setDayVal('weight', pid, S.today(), 'kg', d.kg);
      Y.syncNow();
      if (S.local.code && !partner()) location.hash = '#me';
    }, true));
}

const sendCheer = (from, to, text) => {
  text = text.trim(); if (!text) return;
  S.put({ id: S.uid(), type: 'cheer', pid: from.pid, to: to.pid, text, date: S.today(), at: Date.now() }); buzz(); toast(`Sent to ${to.name} 💌`);
  if (S.local.code) fetch('api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: S.local.code, to: to.pid, from: from.name, text }) }).catch(() => {});
};
// ---------- push notifications ----------
const VAPID_PUBLIC = 'BOIdd1SAz7IhGLLdu3hiONapzydjjwQpe6WqFY2eQXRjVQb-8jfMcP-fQS9ligs9yBqtHkRnNoVdNz4nvlAx0dg';
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushOn = p => pushOK() && Notification.permission === 'granted' && S.doc.entries['push:' + p.pid] && !S.doc.entries['push:' + p.pid].deleted && S.local.pushOn;
async function enablePush(p) {
  if (!pushOK()) return toast(/iphone|ipad/i.test(navigator.userAgent) ? 'On iPhone, add the app to your Home Screen first, then turn this on.' : 'This browser can’t show notifications.');
  if (await Notification.requestPermission() !== 'granted') return toast('Notifications are blocked: allow them for this site in your browser settings.');
  try {
    const reg = await navigator.serviceWorker.ready, key = Uint8Array.from(atob(VAPID_PUBLIC.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
    S.local.pushOn = true;
    S.put({ id: 'push:' + p.pid, type: 'push', pid: p.pid, sub: sub.toJSON() });
    toast('Notifications on 🔔');
  } catch { toast('Couldn’t turn on notifications. Try again in a moment.'); }
}
const pushCard = (p, pa) => !pushOn(p) && S.local.pushAsked !== true && h('div', { class: 'card banner tint' },
  h('span', null, `🔔 Get a notification when ${pa.name} messages you`),
  h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => enablePush(p) }, 'Turn on'), h('button', { class: 'link', onclick: () => { S.local.pushAsked = true; S.save(); } }, 'Later')));
// Unread messages: shown on Today with one-tap replies.
function cheersIn(p) {
  const seen = (S.local.seen ??= {});
  return S.entries(e => e.type === 'cheer' && e.to === p.pid && !seen[e.id]).map(e => {
    const from = S.doc.profiles[e.pid], inp = h('input', { class: 'grow', maxlength: 200, placeholder: 'Reply…', onkeydown: e => e.key === 'Enter' && reply(inp.value) });
    const reply = t => { seen[e.id] = 1; if (from && t) sendCheer(p, from, t); else S.save(); };
    return h('div', { class: 'card tint msg' }, h('div', null, h('b', null, `💌 ${from?.name || 'Your partner'}`), h('div', null, e.text)),
      h('div', { class: 'row' }, inp, h('button', { class: 'btn small', onclick: () => reply(inp.value) }, 'Reply'), h('button', { class: 'link', onclick: () => reply('') }, 'Close')));
  });
}
// Last few messages between the two of you, newest at the bottom.
const thread = (me, pa) => S.entries(e => e.type === 'cheer' && [me.pid, pa.pid].includes(e.pid)).sort((a, b) => (a.at || a.updatedAt) - (b.at || b.updatedAt)).slice(-6)
  .map(e => h('div', { class: 'bubble' + (e.pid === me.pid ? ' mine' : '') }, e.text));
// Toast the moment a new message arrives from a sync, wherever you are in the app.
let known = null;
S.onChange(() => { const me = S.me(); if (!me) return; const ids = S.entries(e => e.type === 'cheer' && e.to === me.pid).map(e => e.id);
  if (known) ids.filter(id => !known.has(id)).forEach(id => { const e = S.doc.entries[id]; toast(`💌 ${S.doc.profiles[e.pid]?.name}: ${e.text}`); buzz([40, 60, 40]); });
  known = new Set(ids); });
function installHint() {
  if (S.local.a2hs || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return h('div', { class: 'card banner' }, h('span', null, ios ? '📲 Get the full-screen app: in Safari tap Share, then “Add to Home Screen”.' : '📲 Get the full-screen app: Chrome ⋮ menu → “Install app”.'),
    h('button', { class: 'link', onclick: () => { S.local.a2hs = true; S.save(); } }, 'OK'));
}

// ---------- habits ----------
function hits(p, d) { return cached('h' + p.pid + d, () => hits0(p, d)); }
function hits0(p, d) {
  const t = targetsFor(p), fs = foodsOn(p.pid, d), tot = N.totals(fs), steps = S.dayVal('steps', p.pid, d, 'n') ?? 0;
  return { food: fs.length > 0 && Math.abs((tot.kcal ?? 0) - t.kcal) <= t.kcal * 0.1, steps: steps >= (p.stepGoal || 6000),
    water: (S.dayVal('water', p.pid, d, 'n') ?? 0) >= 8, protein: (tot.protein ?? 0) >= t.protein, steps10k: steps >= 10000, logged: fs.length > 0 };
}
const core = x => x.food && x.steps && x.water;
const pts = x => +x.food + +x.steps + +x.water;
const firstDate = ps => S.entries(e => e.date && ps.some(p => p.pid === e.pid)).map(e => e.date).sort()[0];
function days(from, to) { const out = []; for (let d = from; d && d <= to; d = S.addDays(d, 1)) out.push(d); return out; }
// Days BOTH hit core goals. One missed day per Mon–Sun week is forgiven (freeze). Today never breaks it.
function streak(a, b) {
  return cached('streak', () => {
    const today = S.today(), used = {};
    let cur = 0, best = 0;
    for (const d of days(firstDate([a, b]), today)) {
      if (core(hits(a, d)) && core(hits(b, d))) cur++;
      else if (d === today) { /* still time today */ }
      else if (cur > 0 && !used[weekStart(d)]) used[weekStart(d)] = d;
      else cur = 0;
      best = Math.max(best, cur);
    }
    return { cur, best, frozeThisWeek: !!used[weekStart(today)] };
  });
}
const CHALLENGES = [
  { t: 'Walk 100,000 steps together', goal: 100000, f: (p, d) => S.dayVal('steps', p.pid, d, 'n') ?? 0, u: 'steps' },
  { t: 'Drink 100 glasses of water together', goal: 100, f: (p, d) => S.dayVal('water', p.pid, d, 'n') ?? 0, u: 'glasses' },
  { t: 'Hit your protein goal 8 times between you', goal: 8, f: (p, d) => +hits(p, d).protein, u: 'times' },
  { t: '10 breakfasts logged between you', goal: 10, f: (p, d) => +foodsOn(p.pid, d).some(e => e.meal === 'Breakfast'), u: 'breakfasts' },
];

// ---------- Today ----------
function viewToday() {
  const p = S.me(), pa = partner(), d = S.today(), t = targetsFor(p), items = foodsOn(p.pid, d), tot = N.totals(items), A = accent(p);
  const kcal = tot.kcal ?? 0, steps = S.dayVal('steps', p.pid, d, 'n') ?? 0, water = S.dayVal('water', p.pid, d, 'n') ?? 0, kg = S.dayVal('weight', p.pid, d, 'kg');
  const stepGoal = p.stepGoal || 6000, yest = S.addDays(d, -1), left = t.kcal - kcal;
  const nudge = steps === 0 && new Date().getHours() >= 12 && S.local.nudged !== d &&
    h('div', { class: 'card banner' }, h('span', null, '👟 Check your phone’s step counter and add today’s steps.'), h('button', { class: 'link', onclick: () => { S.local.nudged = d; S.save(); } }, 'OK'));
  const macro = (label, v, goal) => h('div', { class: 'macro' }, ring(`m${label}${d}`, (v ?? 0) / goal, A, `${Math.min(999, Math.round(((v ?? 0) / goal) * 100))}%`, '', null, 52),
    h('span', null, label), h('b', null, `${r0(v ?? 0)}`, h('small', null, `/${goal} g`)));
  const st = pa && streak(p, pa);
  return h('div', { class: 'stack' },
    h('header', { class: 'top' }, avatar(p), h('div', null, h('small', null, greet()), h('h1', null, h('b', null, p.name))),
      st ? h('a', { class: 'pill', href: '#together' }, `🔥 ${st.cur}`) : null),
    cheersIn(p), pa && pushCard(p, pa), installHint(), nudge,
    h('section', { class: 'hero' },
      h('div', { class: 'legend' },
        h('div', null, h('i', { style: 'background:#fff' }), h('b', null, `${fmt(t.kcal)} kcal`), h('small', null, 'Target')),
        h('div', null, h('i', { style: `background:${A}` }), h('b', null, `${fmt(kcal)} kcal`), h('small', null, 'Eaten')),
        h('div', null, h('i', { style: 'background:#ffffff55' }), h('b', null, `${fmt(Math.abs(left))} kcal`), h('small', null, left >= 0 ? 'Remaining' : 'Over target'))),
      ring(`kcal${d}`, kcal / t.kcal, A, fmt(kcal), 'kcal', 'Calorie target reached for today 🎯', 148),
      tot.incomplete && h('small', { class: 'hero-note' }, 'ⓘ Incomplete data: some foods have unknown values.')),
    pa && (() => { const pt = targetsFor(pa), pk = N.totals(foodsOn(pa.pid, d)).kcal ?? 0, ps = S.dayVal('steps', pa.pid, d, 'n') ?? 0;
      return h('a', { class: 'card partner', href: '#together' }, avatar(pa, 36), h('div', null, h('b', null, pa.name), h('small', null, `${fmt(pk)} / ${fmt(pt.kcal)} kcal · ${fmt(ps)} steps`)),
        ring(`pk${pa.pid}${d}`, pk / pt.kcal, accent(pa), '', '', null, 36)); })(),
    h('section', { class: 'card tint' }, h('h2', null, 'Daily ', h('b', null, 'intake')),
      h('div', { class: 'macros' }, macro('Protein', tot.protein, t.protein), macro('Carbs', tot.carbs, t.carbs), macro('Fat', tot.fat, t.fat), macro('Fibre', tot.fibre, t.fibre))),
    h('div', { class: 'tiles' },
      h('section', { class: 'tile t2' }, h('small', null, 'Steps'), h('div', { class: 'num' }, fmt(steps)), h('small', null, `of ${fmt(stepGoal)}`),
        h('div', { class: 'bar' }, h('span', { style: `width:${Math.min(100, (steps / stepGoal) * 100)}%` })),
        h('button', { class: 'btn small', onclick: () => { S.setDayVal('steps', p.pid, d, 'n', steps + 1000); buzz(); if (steps < stepGoal && steps + 1000 >= stepGoal) toast('Step goal done! 🎉'); } }, '+1000'),
        h('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: 'Set total', onchange: e => e.target.value !== '' && S.setDayVal('steps', p.pid, d, 'n', Math.max(0, +e.target.value)) })),
      h('section', { class: 'tile t3' }, h('small', null, 'Water'), h('div', { class: 'num' }, String(water), h('small', null, ' / 8')), h('small', null, 'glasses'),
        h('button', { class: 'btn small', onclick: () => { S.setDayVal('water', p.pid, d, 'n', water + 1); buzz(); if (water + 1 === 8) toast('8 glasses! Nicely hydrated 💧'); } }, '+1 glass'),
        h('div', { class: 'glasses' }, Array.from({ length: Math.max(8, water + 1) }, (_, i) =>
          h('button', { class: 'glass' + (i < water ? ' full' : ''), 'aria-label': `${i + 1} glasses`, onclick: () => {
            const n = i + 1 === water ? i : i + 1;
            S.setDayVal('water', p.pid, d, 'n', n); buzz();
            if (n === 8 && water < 8) toast('8 glasses! Nicely hydrated 💧');
          } }))))),
    h('section', { class: 'card meals' }, h('div', { class: 'row' }, h('h2', null, 'Today’s ', h('b', null, 'meals')), h('button', { class: 'btn small', onclick: () => openAdd() }, '+ Add food')),
      MEALS.map(m => {
        const es = items.filter(e => e.meal === m), mt = N.totals(es), yHas = foodsOn(p.pid, yest).some(e => e.meal === m);
        return h('div', { class: 'meal' },
          h('div', { class: 'row' }, h('b', null, m), h('span', { class: 'muted' }, es.length ? `${fmt(mt.kcal ?? 0)} kcal${mt.missing.kcal ? ' + n/a' : ''}` : ''),
            h('button', { class: 'add', 'aria-label': `Add to ${m}`, onclick: () => openAdd(m) }, '+')),
          es.map(e => { const v = N.scale(e.per100, e.grams);
            const quick = e.foodId === 'quick';
            return h('div', { class: 'item' }, h('div', { class: quick ? '' : 'tap', onclick: () => !quick && openAdd(e.meal, e) }, h('div', null, e.name),
              h('small', null, quick ? `${r0(v.kcal)} kcal · macros n/a` : `${e.unit && e.unit !== '100 g' ? `${qtyLabel(e.qty, e.unit)} · ` : ''}${r0(e.grams)} g · ${r0(v.kcal)} kcal · P ${r1(v.protein)} g`), ...badges(e)),
              h('button', { class: 'x', 'aria-label': 'Remove', onclick: () => S.remove(e.id) }, '×')); }),
          !es.length && yHas && h('button', { class: 'chip', onclick: () => { copyMeal(p.pid, yest, d, m); buzz(); toast(`Same ${m.toLowerCase()} as yesterday ✔`); } }, '↻ Same as yesterday'));
      })),
    h('section', { class: 'tile t1 row' }, h('div', null, h('small', null, 'Weight today'), h('div', { class: 'num' }, kg ? r1(kg) : '—', h('small', null, ' kg'))),
      h('input', { type: 'number', inputmode: 'decimal', step: 0.1, min: 30, max: 300, placeholder: 'kg', value: kg ?? '',
        onchange: e => +e.target.value > 0 && (S.setDayVal('weight', p.pid, d, 'kg', +e.target.value), toast('Weight saved ✔')) })),
    h('section', { class: 'card' }, h('h2', null, 'Vitamins & ', h('b', null, 'minerals')), h('small', { class: 'muted' }, '% of ICMR-NIN 2020 adult RDA. Many foods lack these values, so treat as a minimum.'),
      Object.entries(N.rda(p.sex)).map(([k, goal]) => h('div', { class: 'row line' }, h('span', null, { iron: 'Iron', calcium: 'Calcium', vitC: 'Vitamin C', b12: 'Vitamin B12', vitD: 'Vitamin D' }[k]),
        h('small', null, tot[k] == null ? 'n/a' : `${Math.round((tot[k] / goal) * 100)}%${tot.missing[k] ? ' (incomplete)' : ''}`)))));
}

// ---------- Progress ----------
function weightChart(p) {
  const pts = N.movingAvg(S.entries(e => e.type === 'weight' && e.pid === p.pid).slice().sort((a, b) => a.date.localeCompare(b.date)).slice(-90));
  if (pts.length < 2) return h('p', { class: 'muted' }, 'Log your weight on a few days to see the trend.');
  const W = 320, H = 140, P = 8, ks = pts.flatMap(x => [x.kg, x.avg]), lo = Math.min(...ks) - 0.5, hi = Math.max(...ks) + 0.5;
  const t0 = Date.parse(pts[0].date), span = Date.parse(pts.at(-1).date) - t0 || 1;
  const X = x => P + ((Date.parse(x.date) - t0) / span) * (W - 2 * P), Y = v => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const el = h('div', { class: 'chart' });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight chart">` +
    pts.map(x => `<circle cx="${X(x)}" cy="${Y(x.kg)}" r="3.5" fill="currentColor" opacity=".35"/>`).join('') +
    `<polyline fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(x => `${X(x)},${Y(x.avg)}`).join(' ')}"/></svg>` +
    `<small>Dots: daily weigh-ins · Line: 7-day average · ${lo + 0.5 | 0}–${Math.ceil(hi - 0.5)} kg</small>`;
  return el;
}
function viewProgress() {
  const p = S.me(), t = targetsFor(p), kg = latestKg(p), d = S.today();
  const week = days(S.addDays(d, -6), d), kc = week.map(x => N.totals(foodsOn(p.pid, x)).kcal ?? 0), max = Math.max(t.kcal, ...kc);
  return h('div', { class: 'stack' }, h('h1', null, 'Your ', h('b', null, 'progress')),
    h('section', { class: 'tile t2' }, h('small', null, 'Last 7 days · kcal'), h('div', { class: 'bars' }, week.map((x, i) => h('div', { class: 'col' + (x === d ? ' now' : '') },
      h('span', { style: `height:${(kc[i] / max) * 100}%`, title: `${fmt(kc[i])} kcal` }), h('small', null, new Date(x + 'T12:00').toLocaleDateString('en', { weekday: 'short' })))))),
    h('section', { class: 'tile t1' }, h('div', { class: 'row' }, h('small', null, 'Weight'), h('div', { class: 'num' }, r1(kg), h('small', null, ' kg'))), weightChart(p)),
    h('section', { class: 'card' }, h('h2', null, 'Your daily ', h('b', null, 'targets')),
      [['BMR', `${t.bmr} kcal`], ['Maintenance (TDEE)', `${t.tdee} kcal`], ['Goal adjustment', `${t.adj > 0 ? '+' : ''}${t.adj} kcal`], ['Calories', `${t.kcal} kcal${t.floored ? ' (safety floor)' : ''}`],
        ['Protein', `${t.protein} g`], ['Carbs', `${t.carbs} g`], ['Fat', `${t.fat} g`], ['Fibre', `${t.fibre} g`]].map(([a, b]) => h('div', { class: 'row line' }, h('span', null, a), h('b', null, b))),
      h('a', { href: '#how', class: 'link' }, 'How we calculate →')));
}

// ---------- Me ----------
function viewMe() {
  const p = S.me(), ps = people(), msg = h('small', { class: 'muted' });
  const inp = h('input', { class: 'grow', placeholder: '12-character code', maxlength: 16, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const space = S.local.code
    ? h('section', { class: 'card tint' }, h('h2', null, 'Our ', h('b', null, 'space')),
      h('div', { class: 'row' }, h('div', { class: 'code' }, S.local.code), h('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(S.local.code).then(() => toast('Code copied ✔'), () => toast('Long-press the code to copy it')) }, 'Copy')),
      h('small', { class: 'muted' }, ps.length < 2 ? 'Send this to your partner. They open the app, tap “Join with a code” and pick up from there.' : 'Keep it private: anyone with the code can see your logs. Use it to sign in on a new phone.'),
      ps.map(x => h('div', { class: 'row line' }, avatar(x, 28), h('span', { class: 'grow' }, x.name + (x.pid === p.pid ? ' (you)' : '')),
        x.pid !== p.pid && x.name.trim().toLowerCase() === p.name.trim().toLowerCase() && h('button', { class: 'chip', onclick: () => { mergeProfile(x.pid, p.pid); toast('Merged into your profile ✔'); } }, 'Merge into me'),
        x.pid !== p.pid && ps.length > 2 && h('button', { class: 'chip', onclick: () => { S.doc.profiles[x.pid] = { ...x, deleted: true, updatedAt: Date.now() }; S.save(); } }, 'Remove'))))
    : Y.configured() && h('section', { class: 'card tint' }, h('h2', null, 'Pair with your ', h('b', null, 'partner')),
      h('button', { class: 'btn', onclick: () => { S.local.code = Y.newCode(); S.local.solo = false; S.save(); Y.syncNow(); } }, 'Create our space'),
      h('small', { class: 'muted' }, 'or join theirs:'), h('div', { class: 'row' }, inp, h('button', { class: 'btn small', onclick: async () => {
        if (!(await joinSpace(inp.value, msg))) return;
        const same = people().find(x => x.pid !== p.pid && x.name.trim().toLowerCase() === p.name.trim().toLowerCase());
        if (same) { mergeProfile(p.pid, same.pid); S.local.me = same.pid; }
        S.save(); Y.syncNow(); toast('You’re paired! 🎉'); location.hash = '#together';
      } }, 'Join')), msg);
  return h('div', { class: 'stack' }, h('header', { class: 'top' }, avatar(p, 56), h('h1', null, h('b', null, p.name))),
    h('section', { class: 'card row' }, h('div', null, h('h2', null, 'Message ', h('b', null, 'notifications')), h('small', { class: 'muted' }, pushOn(p) ? 'On for this phone' : 'Off on this phone')),
      pushOn(p) ? h('span', null, '🔔') : h('button', { class: 'btn small', onclick: () => enablePush(p) }, 'Turn on')),
    h('section', { class: 'card' }, h('h2', null, 'Your ', h('b', null, 'colour')), themePicker(themeOf(p), k => S.setProfile({ ...p, theme: k, color: THEMES[k].accent }))),
    space,
    h('h2', { class: 'pad' }, 'Profile'),
    profileForm(p, 'Save', d => { S.setProfile({ ...p, ...d }); toast('Saved ✔'); }),
    h('a', { href: '#how', class: 'link center' }, 'How we calculate →'),
    h('section', { class: 'card' }, h('h2', null, 'Start ', h('b', null, 'over')),
      h('small', { class: 'muted' }, S.local.code ? 'Clears this phone and leaves the space. Your logs stay in the space, so you can rejoin later with the code and pick your name.' : 'Clears everything on this phone and shows the welcome screen again.'),
      h('button', { class: 'btn ghost', onclick: e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to confirm'; return; }
        localStorage.removeItem('uh:doc'); localStorage.removeItem('uh:local'); location.hash = ''; location.reload();
      } }, S.local.code ? 'Leave space & start over' : 'Start over')));
}

function viewHow() {
  const flagged = F.allBundled().filter(f => f.flag).map(f => f.name), li = (...x) => h('li', null, ...x);
  return h('div', { class: 'stack how' }, h('h1', null, 'How we ', h('b', null, 'calculate')),
    h('div', { class: 'card' }, h('ul', null,
      li(h('b', null, 'BMR (Mifflin-St Jeor): '), '10 × kg + 6.25 × cm − 5 × age, then +5 (men) or −161 (women).'),
      li(h('b', null, 'Maintenance: '), 'BMR × activity factor (1.2, 1.375, 1.55 or 1.725).'),
      li(h('b', null, 'Goal: '), 'lose = −500 kcal/day, but never more than 1% of body weight per week (1 kg ≈ 7,700 kcal); gain = +300 kcal/day. Never below 1,200 kcal (women) or 1,500 kcal (men).'),
      li(h('b', null, 'Protein: '), '1.6 g per kg body weight when losing or gaining, 1.2 g/kg when maintaining.'),
      li(h('b', null, 'Fat and carbs: '), 'fat = 30% of calories (÷ 9), carbs = the rest (÷ 4). Fibre = 30 g per 2,000 kcal (ICMR-NIN).'),
      li(h('b', null, 'Home dishes: '), 'we add up the ingredients and divide by the cooked weight (or the raw total if you skip it). If any ingredient lacks a value, the dish shows n/a for it.'),
      li(h('b', null, 'Vitamins & minerals: '), 'ICMR-NIN 2020 adult RDAs: iron 19 mg (men) / 29 mg (women), calcium 1,000 mg, vitamin C 80 / 65 mg, vitamin B12 2.5 µg, vitamin D 15 µg (600 IU). Sodium and potassium are tracked but not scored.'),
      li(h('b', null, 'Missing values: '), 'unknown values show “n/a” and are left out of totals, and the day is marked “incomplete data”. They are never counted as 0.'),
      li(h('b', null, 'Sanity check: '), 'we flag ⚑ any food whose calories differ by more than 15% from protein × 4 + carbs × 4 + fat × 9. Low-calorie vegetables often trip this because fibre is counted as carbs.'),
      li(h('b', null, 'Weight trend: '), 'the line is the average of all weigh-ins in the last 7 days.'),
      li(h('b', null, 'Indian dishes: '), '1,014 cooked Indian recipes from the Indian Nutrient Databank (INDB; Vijayakumar et al., Current Developments in Nutrition, 2024), calculated from ICMR-NIN’s IFCT 2017 tables. Serving sizes (bowl, piece…) come from the same database. Because one INDB “bowl” can be anything from 47 g to 1 kg, curries and dals also get a standard 1 katori (150 g) and drinks a 1 cup (150 ml) or 1 glass (250 ml), taking 1 ml as about 1 g. Fried recipes count all the frying oil as eaten, so they can read high.'),
      li(h('b', null, 'Sources: '), 'USDA FoodData Central, IFCT 2017 (Indian Food Composition Tables, NIN), Open Food Facts (crowd-sourced), and your own foods. “≈ check” means the value was recalled rather than looked up, or is crowd-sourced: compare it with the pack label.'))),
    flagged.length && h('div', { class: 'card' }, h('h2', null, `⚑ Flagged bundled foods (${flagged.length})`), h('small', { class: 'muted' }, flagged.join(', '))),
    h('p', { class: 'note' }, 'This app is for general wellbeing. It is not medical advice. Please talk to a doctor or dietitian about medical conditions, pregnancy or big changes.'));
}

// ---------- Together ----------
function viewTogether() {
  const me = S.me(), pa = partner(), d = S.today();
  if (!pa) return h('div', { class: 'stack' }, h('h1', null, h('b', null, 'Together')),
    h('section', { class: 'hero solo' }, h('h2', null, 'Better together 💞'), h('p', null, 'Pair with your partner to see each other’s rings, keep a shared streak and send cheers.'),
      h('a', { class: 'btn light', href: '#me' }, S.local.code ? 'Share our code' : 'Pair up')));
  const two = [me, pa], ws = weekStart(d), week = days(ws, d), st = streak(me, pa);
  const ch = CHALLENGES[Math.floor(Date.parse(ws) / 6048e5) % CHALLENGES.length];
  const chv = two.reduce((s, p) => s + week.reduce((t, x) => t + ch.f(p, x), 0), 0);
  const sc = two.map(p => week.reduce((s, x) => s + pts(hits(p, x)), 0));
  const lead = sc[0] === sc[1] ? 'Neck and neck! 🤝' : `${two[sc[0] > sc[1] ? 0 : 1].name} is ahead. Plenty of week left 😉`;
  const steps = p => S.dayVal('steps', p.pid, d, 'n') ?? 0;
  const col = p => { const t = targetsFor(p), k = N.totals(foodsOn(p.pid, d)).kcal ?? 0, A = accent(p);
    return h('div', { class: 'person' }, avatar(p, 32), h('b', null, p.pid === me.pid ? 'You' : p.name),
      ring(`t-kcal-${p.pid}${d}`, k / t.kcal, A, fmt(k), `/ ${fmt(t.kcal)} kcal`, null, 112),
      ring(`t-steps-${p.pid}${d}`, steps(p) / (p.stepGoal || 6000), A, fmt(steps(p)), 'steps', null, 112),
      h('small', null, core(hits(p, d)) ? '✓ all goals today' : `${pts(hits(p, d))}/3 goals today`)); };
  const lw = days(S.addDays(ws, -7), S.addDays(ws, -1));
  const recap = p => { const logged = lw.filter(x => foodsOn(p.pid, x).length), kc = logged.map(x => N.totals(foodsOn(p.pid, x)).kcal ?? 0);
    return { avg: kc.length ? Math.round(kc.reduce((a, b) => a + b, 0) / kc.length) : null, steps: lw.reduce((s, x) => s + (S.dayVal('steps', p.pid, x, 'n') ?? 0), 0),
      water: lw.reduce((s, x) => s + (S.dayVal('water', p.pid, x, 'n') ?? 0), 0), goals: lw.filter(x => core(hits(p, x))).length }; };
  const rc = two.map(recap), both = lw.filter(x => core(hits(me, x)) && core(hits(pa, x))).length;
  const ever = (p, k) => days(firstDate([p]), d).some(x => hits(p, x)[k]);
  const B = [['🌱', 'First log', p => ever(p, 'logged')], ['🔥', '3-day streak', () => st.best >= 3], ['🏆', '7-day streak', () => st.best >= 7],
    ['👟', '10k steps day', p => ever(p, 'steps10k')], ['💪', 'Protein goal', p => ever(p, 'protein')]];
  const cheerIn = h('input', { class: 'grow', maxlength: 200, placeholder: `Message ${pa.name}…`, onkeydown: e => { if (e.key === 'Enter') { cheer(cheerIn.value); cheerIn.value = ''; } } });
  const cheer = text => sendCheer(me, pa, text);
  return h('div', { class: 'stack' }, h('h1', null, h('b', null, me.name), ' & ', h('b', null, pa.name)),
    h('section', { class: 'card duo' }, two.map(col)),
    h('section', { class: 'hero streak' }, h('div', null, h('small', null, 'Shared streak'), h('div', { class: 'num' }, `🔥 ${st.cur}`), h('small', null, `best ${st.best}${st.frozeThisWeek ? ' · freeze used this week' : ' · 1 freeze day a week'}`)),
      h('div', null, h('small', null, 'Steps together today'), h('div', { class: 'num' }, fmt(steps(me) + steps(pa))))),
    h('small', { class: 'muted pad' }, 'A streak day = you both log food within 10% of your calorie target, reach your step goal and drink 8 glasses.'),
    h('section', { class: 'tile t2' }, h('small', null, 'This week’s challenge'), h('h2', null, ch.t),
      h('div', { class: 'bar' }, h('span', { style: `width:${Math.min(100, (chv / ch.goal) * 100)}%;background:linear-gradient(90deg,${accent(me)},${accent(pa)})` })),
      h('small', null, `${fmt(chv)} / ${fmt(ch.goal)} ${ch.u}${chv >= ch.goal ? ' 🎉 Done together!' : ''}`)),
    h('section', { class: 'card' }, h('h2', null, 'Friendly ', h('b', null, 'head-to-head')),
      two.map((p, i) => h('div', { class: 'row line' }, avatar(p, 28), h('span', { class: 'grow' }, p.name), h('b', null, `${sc[i]} pts`))),
      h('small', { class: 'muted' }, `1 point per goal per day (food, steps, water). ${lead}`)),
    h('section', { class: 'tile t3' }, h('h2', null, `Chat with ${pa.name}`), h('div', { class: 'thread' }, thread(me, pa)),
      h('div', { class: 'row' }, cheerIn, h('button', { class: 'btn small', onclick: () => { cheer(cheerIn.value); cheerIn.value = ''; } }, 'Send'))),
    rc.some(r => r.avg != null || r.steps) && h('section', { class: 'card' }, h('h2', null, 'Last week’s ', h('b', null, 'recap')),
      two.map((p, i) => h('div', { class: 'line' }, h('b', null, p.name),
        h('small', null, ` · ${rc[i].avg == null ? 'no food logged' : `avg ${rc[i].avg} kcal on logged days`} · ${fmt(rc[i].steps)} steps · ${rc[i].water} glasses · goals hit ${rc[i].goals}/7 days`))),
      h('small', null, `Days you both hit every goal: ${both} 💞`)),
    h('section', { class: 'card' }, h('h2', null, h('b', null, 'Badges')), h('div', { class: 'badges' }, B.map(([e, name, f]) => {
      const who = two.filter(f);
      return h('div', { class: 'badge-tile' + (who.length ? '' : ' locked') }, h('b', null, e), name, h('div', null, who.map(p => h('span', { class: 'dotc', style: `background:${accent(p)}` }))));
    }))));
}

// ---------- add-food sheet ----------
// Search UI shared by "add food" and "make a dish". onPick(food).
// onQuick(food, serving) makes the row's + log your usual serving in one tap; meal() orders Recent for that meal.
function foodSearch(onPick, mine = true, onQuick = null, meal = defaultMeal) {
  const p = S.me();
  let q = '', live = [], seq = 0, timer, tab = mine && usual(p.pid).size ? 'Recent' : 'Foods';
  const list = h('div', { class: 'list' }), tabs = h('div', { class: 'seg' });
  const input = h('input', { type: 'search', class: 'search', placeholder: 'Search foods, e.g. roti, dal, paneer', autocomplete: 'off',
    oninput: e => { q = e.target.value.trim(); live = []; draw(); clearTimeout(timer); if (q.length > 2) timer = setTimeout(goLive, 450); } });
  const row = f => { const s = serving(f, p.pid), v = N.scale(f, s.grams);
    return h('div', { class: 'item pick', onclick: () => onPick(f) },
      h('div', null, h('div', null, f.name), h('small', null, `${servingText(s)} · `, h('b', null, `${r0(v.kcal)} kcal`), ` · P ${r1(v.protein)} · C ${r1(v.carbs)} · F ${r1(v.fat)}`), ...badges(f)),
      h('button', { class: 'add', 'aria-label': `Add ${servingText(s)}`, onclick: e => { if (!onQuick) return; e.stopPropagation(); onQuick(f, s); e.currentTarget.textContent = '✓'; } }, '+')); };
  async function goLive() {
    const my = ++seq, qq = q;
    list.append(h('small', { class: 'muted pad' }, 'Searching USDA & Open Food Facts…'));
    const res = await F.searchLive(qq, cfg).catch(() => []);
    if (my === seq && qq === q) { live = res; draw(); }
  }
  const TABS = { Recent: () => recents(p.pid, meal()), Favourites: () => favs(p.pid), 'My dishes': customFoods, Foods: () => F.allBundled() };
  function draw() {
    tabs.replaceChildren(...(q ? [] : Object.keys(TABS).filter(k => mine || k === 'Foods').map(k => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; draw(); } }, k))));
    const fs = q ? null : TABS[tab]();
    list.replaceChildren(...(q ? [...F.searchLocal(q, customFoods()).map(row), live.length ? h('h3', null, 'From the web') : null, ...live.map(row)].filter(Boolean)
      : fs.length ? fs.map(row) : [h('p', { class: 'muted pad' }, tab === 'My dishes' ? 'Dishes and foods you create show up here.' : tab === 'Favourites' ? 'Tap ☆ on a food to keep it here.' : 'Nothing yet.')]));
  }
  draw();
  setTimeout(() => input.focus(), 50);
  return h('div', { class: 'picker' }, input, tabs, list);
}

// edit = an existing food entry to change (amount or meal) instead of adding.
function openAdd(meal = defaultMeal(), edit = null) {
  const p = S.me(), d = S.today(), body = h('div'), close = sheet(body), added = [], tally = h('div', { class: 'tally' });
  const drawTally = () => { const es = added.map(id => S.doc.entries[id]).filter(e => e && !e.deleted), k = N.totals(es).kcal;
    tally.replaceChildren(...(es.length ? [h('span', null, `${es.length} added · ${r0(k)} kcal`), h('button', { class: 'link', onclick: () => { S.remove(added.pop()); drawTally(); } }, 'Undo'),
      h('button', { class: 'btn small', onclick: close }, 'Done')] : [])); };
  const add = (f, s) => { added.push(logFood(p.pid, d, meal, f, s.grams, s.unit, s.qty)); buzz(); toast(`${f.name.split(/[,(]/)[0].trim()} added to ${meal} ✔`); drawTally(); };
  const head = title => h('div', { class: 'row sheet-head' }, h('h2', null, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: close }, '×'));
  const mealSeg = () => { const el = h('div', { class: 'seg' }); const dr = () => el.replaceChildren(...MEALS.map(m => h('button', { class: m === meal ? 'on' : '', onclick: () => { meal = m; dr(); } }, m))); dr(); return el; };
  const home = () => { body.replaceChildren(head('Add food'), mealSeg(), foodSearch(pick, true, add, () => meal),
    h('div', { class: 'three' }, h('button', { class: 'btn ghost', onclick: dish }, '🍲 Dish'), h('button', { class: 'btn ghost', onclick: custom }, '🏷️ Label'),
      h('button', { class: 'btn ghost', onclick: quick }, '⚡ Calories')), tally); drawTally(); };
  function pick(f) {
    let { unit, qty, grams } = edit ? { unit: [...f.portions, G100].find(u => u.label === edit.unit) || G100, qty: edit.unit ? edit.qty || 1 : edit.grams / 100, grams: edit.grams } : serving(f, p.pid);
    const favId = `fav:${p.pid}:${f.id}`, isFav = () => S.doc.entries[favId] && !S.doc.entries[favId].deleted;
    const out = h('div', { class: 'preview' }), gIn = h('input', { type: 'number', inputmode: 'decimal', min: 1, value: grams, oninput: e => { grams = +e.target.value || 0; upd(); } });
    const btn = h('button', { class: 'btn', onclick: () => { if (!(grams > 0)) return;
      if (edit) { logFood(p.pid, edit.date, meal, f, grams, unit, qty, edit.id); toast('Updated ✔'); return close(); }
      add(f, { unit, qty, grams }); home(); } });
    const upd = () => { const v = N.scale(f, grams); out.replaceChildren(h('div', { class: 'num' }, r0(v.kcal), h('small', null, ' kcal')),
      h('small', null, `Protein ${r1(v.protein)} g · Carbs ${r1(v.carbs)} g · Fat ${r1(v.fat)} g · Fibre ${r1(v.fibre)} g`)); btn.textContent = `${edit ? 'Save' : `Add to ${meal}`} · ${r0(v.kcal)} kcal`; };
    const setUnit = (u, n) => { unit = u; qty = n; grams = Math.round(u.g * n * 10) / 10; gIn.value = grams; upd(); drawP(); };
    const pChips = h('div', { class: 'chips' }), qtyEl = h('b', { class: 'qty' });
    const drawP = () => { qtyEl.textContent = `× ${fq(qty)}`; pChips.replaceChildren(...[...f.portions, G100].map(u => h('button', { class: 'chip' + (u.label === unit.label ? ' on' : ''), onclick: () => setUnit(u, 1) }, u === G100 ? '100 g' : `${u.label} · ${u.g} g`))); };
    const favBtn = h('button', { class: 'link', onclick: () => { S.put({ id: favId, type: 'fav', pid: p.pid, food: f, deleted: !!isFav() }); favBtn.textContent = isFav() ? '★ Favourite' : '☆ Favourite'; } }, isFav() ? '★ Favourite' : '☆ Favourite');
    body.replaceChildren(h('div', { class: 'row sheet-head' }, edit ? h('button', { class: 'link', onclick: () => { S.remove(edit.id); toast('Removed'); close(); } }, 'Remove') : h('button', { class: 'link', onclick: home }, '← Back'), favBtn, edit && h('button', { class: 'x', 'aria-label': 'Close', onclick: close }, '×')),
      h('h2', null, f.name), h('div', null, ...badges(f), h('small', { class: 'muted' }, ` Source: ${f.source}`)),
      mealSeg(), h('small', { class: 'muted' }, 'Portion'), pChips,
      h('div', { class: 'row stepper' }, h('button', { class: 'round', onclick: () => qty > 0.25 && setUnit(unit, qty - (qty > 1 ? 0.5 : 0.25)) }, '−'), qtyEl,
        h('button', { class: 'round', onclick: () => setUnit(unit, qty + (qty >= 1 ? 0.5 : 0.25)) }, '+'), h('span', { class: 'grow' }), gIn, h('span', null, 'g')),
      out, h('small', { class: 'muted' }, `Per 100 g: ${N.KEYS.slice(0, 6).map(k => `${k} ${r1(f[k])}`).join(' · ')}`), btn);
    drawP(); upd();
  }
  function dish() {
    const ings = [], nameIn = h('input', { placeholder: 'e.g. Rajma chawal, Mom’s dal', maxlength: 40 }), cooked = h('input', { type: 'number', inputmode: 'decimal', min: 0, placeholder: 'optional' }),
      serv = h('input', { type: 'number', inputmode: 'numeric', min: 1, placeholder: 'optional' }), list = h('div'), sum = h('small', { class: 'muted' });
    const draw = () => {
      list.replaceChildren(...ings.map((i, n) => h('div', { class: 'item' }, h('div', { class: 'grow' }, i.f.name, ...badges(i.f)),
        h('input', { type: 'number', inputmode: 'decimal', min: 1, value: i.g, class: 'g', oninput: e => { i.g = +e.target.value || 0; tot(); } }), h('span', null, 'g'),
        h('button', { class: 'x', onclick: () => { ings.splice(n, 1); draw(); } }, '×'))));
      tot();
    };
    const tot = () => { const raw = ings.reduce((s, i) => s + i.g, 0), k = ings.some(i => i.f.kcal == null) ? null : ings.reduce((s, i) => s + (i.f.kcal * i.g) / 100, 0);
      sum.textContent = ings.length ? `Whole dish: ${r0(k)} kcal · raw weight ${fmt(raw)} g` : 'Add each ingredient with the amount you used for the whole pot.'; };
    const form = () => body.replaceChildren(h('div', { class: 'row sheet-head' }, h('button', { class: 'link', onclick: home }, '← Back'), h('h2', null, 'Make a dish')),
      h('label', { class: 'form' }, h('span', null, 'Dish name'), nameIn), h('h3', null, 'Ingredients (whole recipe)'), list, sum,
      h('button', { class: 'btn ghost', onclick: () => body.replaceChildren(h('div', { class: 'row sheet-head' }, h('button', { class: 'link', onclick: () => { form(); draw(); } }, '← Back'), h('h2', null, 'Add ingredient')),
        foodSearch(f => { ings.push({ f, g: f.portions[0]?.g ?? 100 }); form(); draw(); }, false)) }, '+ Add ingredient'),
      h('div', { class: 'two' }, h('label', { class: 'form' }, h('span', null, 'Cooked weight (g)'), cooked), h('label', { class: 'form' }, h('span', null, 'Servings'), serv)),
      h('small', { class: 'muted' }, 'Weigh the finished pot for the most accurate numbers (water and oil change the weight). Otherwise we use the raw total.'),
      h('button', { class: 'btn', onclick: () => {
        if (!nameIn.value.trim() || !ings.length) return toast('Add a name and at least one ingredient');
        const raw = ings.reduce((s, i) => s + i.g, 0), total = +cooked.value > 0 ? +cooked.value : raw, sv = +serv.value;
        const food = F.norm({ id: `cf:${S.uid()}`, name: nameIn.value.trim(), ...N.recipePer100(ings, total),
          portions: [...(sv > 0 ? [{ label: '1 serving', g: Math.round(total / sv) }] : []), { label: '1 katori', g: 150 }],
          recipe: ings.map(i => ({ id: i.f.id, name: i.f.name, g: i.g })), source: 'user', verified: ings.every(i => i.f.verified) });
        S.put({ id: food.id, type: 'cfood', pid: p.pid, food });
        toast('Dish saved to My dishes ✔'); pick(food);
      } }, 'Save dish'));
    form(); draw();
  }
  function custom() {
    const fld = (name, label, req) => h('label', null, h('span', null, label), h('input', { name, type: name === 'name' || name === 'plabel' ? 'text' : 'number', step: 'any', min: 0, required: !!req, placeholder: req ? '' : 'blank if unknown' }));
    const f = h('form', { class: 'form' }, h('div', { class: 'row sheet-head' }, h('button', { type: 'button', class: 'link', onclick: home }, '← Back'), h('h2', null, 'From a label')),
      h('small', { class: 'muted' }, 'Copy the “per 100 g” column from the pack. Leave a box blank if it isn’t on the label.'),
      fld('name', 'Name', 1), h('div', { class: 'two' }, fld('kcal', 'kcal', 1), fld('protein', 'Protein g')), h('div', { class: 'two' }, fld('carbs', 'Carbs g'), fld('fat', 'Fat g')),
      h('div', { class: 'two' }, fld('fibre', 'Fibre g'), fld('sugar', 'Sugar g')), h('div', { class: 'two' }, fld('plabel', 'Portion name'), fld('pg', 'Portion g')), h('button', { class: 'btn' }, 'Save food'));
    f.onsubmit = e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f)), num = x => (x === '' ? null : +x);
      const food = F.norm({ id: `cf:${S.uid()}`, name: v.name, ...Object.fromEntries(['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar'].map(k => [k, num(v[k])])),
        portions: v.plabel && +v.pg > 0 ? [{ label: v.plabel, g: +v.pg }] : [], source: 'user', verified: true });
      S.put({ id: food.id, type: 'cfood', pid: p.pid, food });
      pick(food);
    };
    body.replaceChildren(f);
  }
  // Calories only (e.g. eating out). Macros stay null, so the day shows as incomplete rather than pretending 0.
  function quick() {
    const name = h('input', { placeholder: 'e.g. Office canteen thali', maxlength: 40 }), kc = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 5000, placeholder: 'kcal' });
    body.replaceChildren(h('div', { class: 'row sheet-head' }, h('button', { class: 'link', onclick: home }, '← Back'), h('h2', null, 'Just calories')), mealSeg(),
      h('label', { class: 'form' }, h('span', null, 'What was it?'), name), h('label', { class: 'form' }, h('span', null, 'Calories'), kc),
      h('small', { class: 'muted' }, 'Protein, carbs and fat show as n/a for this item, and the day is marked “incomplete data”.'),
      h('button', { class: 'btn', onclick: () => { if (!(+kc.value > 0)) return toast('Enter the calories');
        add(F.norm({ id: 'quick', name: name.value.trim() || 'Quick add', kcal: +kc.value, source: 'user', verified: true }), { unit: null, qty: null, grams: 100 }); home(); } }, 'Add'));
    setTimeout(() => kc.focus(), 50);
  }
  edit ? pick(entryFood(edit)) : home();
}

// ---------- router ----------
function applyTheme(k) {
  const a = THEMES[k]?.accent || THEMES.coral.accent;
  document.documentElement.style.setProperty('--accent', a);
}
const views = { today: viewToday, together: viewTogether, progress: viewProgress, me: viewMe, how: viewHow };
function render() {
  const r = location.hash.slice(1) || 'today', me = S.me();
  document.body.classList.toggle('onboard', !me);
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.hash === '#' + r));
  if (me) applyTheme(themeOf(me));
  $view.replaceChildren(me ? (views[r] || viewToday)() : viewStart());
}
document.querySelectorAll('#tabs a').forEach(a => a.prepend(icon(a.hash.slice(1))));
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
addEventListener('visibilitychange', () => document.visibilityState === 'visible' && render());
document.getElementById('fab').onclick = () => openAdd();
const dot = document.getElementById('dot');
Y.startSync(cfg, s => { dot.className = s; dot.title = { ok: 'Synced', syncing: 'Syncing…', offline: 'Offline: changes are saved on this phone', error: 'Sync failed, will retry', off: 'Sync off' }[s]; });
S.onChange(render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
