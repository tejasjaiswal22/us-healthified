// Sync = fetch the space, merge (newest updatedAt per id), push merged. Works offline; retries later.
import * as S from './store.js';

let cfg = {}, busy = false, again = false, onStatus = () => {}, timer;
export let status = 'off';
const set = s => { status = s; onStatus(s); };
export const configured = () => !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

async function rpc(fn, args) {
  const r = await fetch(`${cfg.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST', signal: AbortSignal.timeout(10000), body: JSON.stringify(args),
    headers: { apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json',
      // legacy anon keys are JWTs and go in Authorization too; new publishable keys (sb_publishable_…) must not
      ...(cfg.SUPABASE_ANON_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}` } : {}) } });
  if (!r.ok) throw new Error(`${fn} ${r.status}`);
  return r.json();
}
export const getSpace = code => rpc('get_space', { p_code: code });

// Fold a remote doc into the local one; re-render only if something changed.
export function adopt(remote) {
  const before = JSON.stringify(S.doc), m = S.mergeDocs(S.doc, remote || {});
  S.doc.profiles = m.profiles; S.doc.entries = m.entries;
  S.save(JSON.stringify(S.doc) === before);
}

export async function syncNow() {
  if (!configured() || !S.local.code) return set('off');
  if (!navigator.onLine) return set('offline');
  if (busy) { again = true; return; }
  busy = true; set('syncing');
  try {
    adopt(await getSpace(S.local.code));
    adopt(await rpc('save_space', { p_code: S.local.code, p_data: S.doc }));
    S.local.lastSync = Date.now(); S.save(true);
    set('ok');
  } catch { set(navigator.onLine ? 'error' : 'offline'); }
  busy = false;
  if (again) { again = false; syncNow(); }
}

export function newCode() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => abc[x % abc.length]).join('');
}

export function startSync(c, statusCb) {
  cfg = c; onStatus = statusCb;
  syncNow();
  addEventListener('focus', syncNow);
  addEventListener('online', syncNow);
  addEventListener('offline', () => set('offline'));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow());
  setInterval(syncNow, 60000);
  // Every 10 s while the app is open, ask the server only whether something changed (a few bytes); pull when it did.
  // If the database doesn't have space_version yet, this quietly does nothing and the 60 s sync still runs.
  let ver = null;
  setInterval(async () => {
    if (!configured() || !S.local.code || document.hidden || !navigator.onLine || busy) return;
    try { const v = await rpc('space_version', { p_code: S.local.code }); if (v && v !== ver) { ver = v; syncNow(); } } catch { /* fall back to 60 s */ }
  }, 10000);
  // Push local edits a few seconds after they happen, so a partner sees them on their next sync.
  S.onChange(() => { clearTimeout(timer); timer = setTimeout(syncNow, 1200); });
}
