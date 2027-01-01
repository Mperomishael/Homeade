// GET  /api/pay            -> { open, prices }   (no sign-in needed; lets the dashboard show the real prices)
// POST /api/pay {purpose}  -> { url }            purpose: "upload" | "replace" | "advert"  (Authorization: Bearer <Supabase token>)
// Starts a Paystack checkout. The price always comes from the server, never from the browser.
const crypto = require('crypto');
const P = require('./_pay');
const LABEL = { upload: 'Video upload', replace: 'Change video', advert: 'Featured advert (30 days)' };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pr = P.prices();
  if (req.method === 'GET') return res.status(200).json({ open: P.isOpen(), prices: pr });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!P.isOpen()) return res.status(503).json({ error: 'not_open', message: 'Payments are not open yet.' });

  const purpose = String((req.body && req.body.purpose) || '');
  if (!LABEL[purpose]) return res.status(400).json({ error: 'Unknown payment type.' });
  const amount = pr[purpose];
  if (!amount) return res.status(503).json({ error: 'not_open', message: 'Payments are not open yet.' });

  try {
    const user = await P.userFromToken(req);
    if (!user) return res.status(401).json({ error: 'Please sign in again.' });
    const pf = await fetch(`${P.SB()}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id&limit=1`, { headers: P.svcHeaders() });
    if (!pf.ok || !(await pf.json())[0]) return res.status(409).json({ error: 'Please save your profile first.' });

    const reference = 'hx_' + crypto.randomUUID().replace(/-/g, '');
    const ins = await fetch(P.SB() + '/rest/v1/payments', { method: 'POST', headers: { ...P.svcHeaders(), Prefer: 'return=minimal' }, body: JSON.stringify({ reference, user_id: user.id, purpose, amount_ngn: amount }) });
    if (!ins.ok) throw new Error('payment insert ' + ins.status + ' ' + await ins.text());

    const init = await P.paystack('/transaction/initialize', { method: 'POST', body: JSON.stringify({
      email: user.email, amount: amount * 100, currency: 'NGN', reference,
      callback_url: P.siteUrl(req) + '/dashboard',
      metadata: { user_id: user.id, purpose, custom_fields: [{ display_name: 'Payment for', variable_name: 'payment_for', value: 'Hólix Sports Ecosystem: ' + LABEL[purpose] }] }
    }) });
    if (!init.ok || !init.j.data || !init.j.data.authorization_url) { console.error('paystack init', JSON.stringify(init.j)); return res.status(502).json({ error: 'Could not start the payment. Please try again.' }); }
    return res.status(200).json({ url: init.j.data.authorization_url, reference });
  } catch (e) {
    console.error('pay', e && e.message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
