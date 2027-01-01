// POST /api/paystack-webhook  <- Paystack calls this when a payment succeeds, even if the member closed the page.
// Set this URL in Paystack: Settings -> API Keys & Webhooks -> Live/Test Webhook URL.
const crypto = require('crypto');
const P = require('./_pay');
function raw(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'string') return resolve(req.body);
    if (Buffer.isBuffer(req.body)) return resolve(req.body.toString('utf8'));
    if (req.body && typeof req.body === 'object') return resolve(null);  // already parsed: cannot check the signature byte for byte
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); req.on('error', () => resolve(''));
  });
}
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!P.isOpen()) return res.status(200).end();
  const body = await raw(req);
  let evt = null;
  if (body !== null) {
    const sig = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(body).digest('hex');
    if (sig !== String(req.headers['x-paystack-signature'] || '')) return res.status(401).end();
    try { evt = JSON.parse(body); } catch (e) { return res.status(400).end(); }
  } else evt = req.body;   // not a security gap: the payment is always re-checked with Paystack below
  try {
    const ref = evt && evt.event === 'charge.success' && evt.data && evt.data.reference;
    if (ref && /^hx_[a-f0-9]{32}$/.test(ref)) await P.settle(ref);
  } catch (e) { console.error('webhook', e && e.message); return res.status(500).end(); }
  return res.status(200).end();
};
module.exports.config = { api: { bodyParser: false } };
