// Shared helpers for Paystack payments. Files starting with "_" are not public routes.
// Env vars (Vercel): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, PAYSTACK_SECRET_KEY,
//   PRICE_UPLOAD_NGN (required, whole naira), PRICE_REPLACE_NGN (default 1000), PRICE_ADVERT_NGN (default 2000), SITE_URL
const SB = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const svcHeaders = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' });

function prices() {
  const n = (v, d) => { const x = parseInt(v, 10); return x > 0 ? x : d; };
  return { upload: n(process.env.PRICE_UPLOAD_NGN, null), replace: n(process.env.PRICE_REPLACE_NGN, 1000), advert: n(process.env.PRICE_ADVERT_NGN, 2000) };
}
function isOpen() {
  return !!(process.env.PAYSTACK_SECRET_KEY && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && prices().upload);
}
function siteUrl(req) {
  const e = (process.env.SITE_URL || '').replace(/\/$/, '');
  if (e) return e;
  const host = (req && req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || 'holix-seven.vercel.app';
  return 'https://' + host;
}
async function userFromToken(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const r = await fetch(SB() + '/auth/v1/user', { headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id && u.email ? u : null;
}
async function paystack(path, opts) {
  const r = await fetch('https://api.paystack.co' + path, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY, 'Content-Type': 'application/json' }, (opts && opts.headers) || {}) }));
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, j };
}
async function getPayment(ref) {
  const r = await fetch(`${SB()}/rest/v1/payments?reference=eq.${encodeURIComponent(ref)}&select=reference,user_id,purpose,amount_ngn,status&limit=1`, { headers: svcHeaders() });
  if (!r.ok) throw new Error('payment lookup ' + r.status);
  return (await r.json())[0] || null;
}
// Ask Paystack if this reference was really paid, for the right amount, then unlock once.
async function settle(ref) {
  const pay = await getPayment(ref);
  if (!pay) return { status: 'unknown' };
  if (pay.status === 'paid') return { status: 'paid', purpose: pay.purpose };
  const v = await paystack('/transaction/verify/' + encodeURIComponent(ref));
  const d = v.j && v.j.data;
  if (!v.ok || !d) return { status: 'pending' };
  if (d.status !== 'success') return { status: d.status === 'failed' || d.status === 'abandoned' ? 'failed' : 'pending' };
  if (d.currency !== 'NGN' || d.amount !== pay.amount_ngn * 100 || d.reference !== ref) { console.error('amount/currency mismatch', ref, d.amount, d.currency); return { status: 'mismatch' }; }
  const f = await fetch(SB() + '/rest/v1/rpc/fulfil_payment', { method: 'POST', headers: svcHeaders(), body: JSON.stringify({ p_ref: ref }) });
  if (!f.ok) throw new Error('fulfil ' + f.status + ' ' + await f.text());
  return { status: 'paid', purpose: pay.purpose };
}
module.exports = { SB, svcHeaders, prices, isOpen, siteUrl, userFromToken, paystack, getPayment, settle };
