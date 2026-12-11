// Local-first storage. `doc` is the shared, synced part; `local` stays on this device.
const KEY = 'uh:doc', LKEY = 'uh:local';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
export const doc = load(KEY, { profiles: {}, entries: {} });
export const local = load(LKEY, {});
const subs = new Set();
export const onChange = fn => subs.add(fn);
export function save(silent) {
  localStorage.setItem(KEY, JSON.stringify(doc));
  localStorage.setItem(LKEY, JSON.stringify(local));
  if (!silent) subs.forEach(f => f());
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const today = (d = new Date()) => d.toLocaleDateString('en-CA');
export const addDays = (date, n) => { const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + n); return today(d); };

export function put(e) { doc.entries[e.id] = { deleted: false, ...e, updatedAt: Date.now() }; save(); }
export const remove = id => put({ ...doc.entries[id], deleted: true });
export const entries = pred => Object.values(doc.entries).filter(e => !e.deleted && pred(e));
export const me = () => doc.profiles[local.me];
export function setProfile(p) { doc.profiles[p.pid] = { ...p, updatedAt: Date.now() }; save(); }

// Per-day counters (steps, water, weight) use one record per person per day.
export const dayVal = (type, pid, date, f) => { const e = doc.entries[`${type}:${pid}:${date}`]; return e && !e.deleted ? e[f] : null; };
export const setDayVal = (type, pid, date, f, v) => { const id = `${type}:${pid}:${date}`; put({ ...(doc.entries[id] || { id, type, pid, date }), [f]: v, deleted: false }); };

// Merge two maps of records: newest updatedAt wins per id.
export const mergeMap = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [id, r] of Object.entries(b)) if (!out[id] || (r.updatedAt || 0) > (out[id].updatedAt || 0)) out[id] = r;
  return out;
};
export const mergeDocs = (a, b) => ({ profiles: mergeMap(a.profiles, b.profiles), entries: mergeMap(a.entries, b.entries) });
