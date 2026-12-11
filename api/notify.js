// Vercel function: sends a push notification to the partner when a message is sent.
// It looks up the partner's push subscription inside the shared space, so it only needs the space code.
// Env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, SUPABASE_URL, SUPABASE_KEY.
import * as webpush from 'web-push';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const { code, to, from, text } = req.body || {};
  if (!/^[a-z0-9]{12}$/.test(code || '') || typeof to !== 'string' || !text) return res.status(400).json({ ok: false });
  const key = process.env.SUPABASE_KEY;
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/get_space`, {
    method: 'POST', body: JSON.stringify({ p_code: code }),
    headers: { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) } });
  const space = r.ok ? await r.json() : null, e = space?.entries?.[`push:${to}`];
  if (!e || e.deleted || !e.sub) return res.status(200).json({ ok: false, reason: 'partner has notifications off' });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  try {
    await webpush.sendNotification(e.sub, JSON.stringify({ title: `💌 ${String(from || 'Your partner').slice(0, 30)}`, body: String(text).slice(0, 200) }), { TTL: 86400, urgency: 'high' });
    res.status(200).json({ ok: true });
  } catch (err) { res.status(502).json({ ok: false, status: err.statusCode }); }
}
