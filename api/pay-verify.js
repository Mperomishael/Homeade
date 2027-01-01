// GET /api/pay-verify?ref=hx_...  (Authorization: Bearer <token>)
// Called when the member comes back from Paystack. Confirms the payment with Paystack and unlocks straight away.
const P = require('./_pay');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!P.isOpen()) return res.status(503).json({ error: 'not_open' });
  const ref = String((req.query && req.query.ref) || '');
  if (!/^hx_[a-f0-9]{32}$/.test(ref)) return res.status(400).json({ error: 'Bad reference.' });
  try {
    const user = await P.userFromToken(req);
    if (!user) return res.status(401).json({ error: 'Please sign in again.' });
    const pay = await P.getPayment(ref);
    if (!pay || pay.user_id !== user.id) return res.status(404).json({ error: 'Payment not found.' });
    const r = await P.settle(ref);
    return res.status(200).json(r);
  } catch (e) {
    console.error('pay-verify', e && e.message);
    return res.status(500).json({ error: 'Could not check the payment. Please refresh in a minute.' });
  }
};
