// POST /api/join  (Authorization: Bearer <Supabase access token from Google sign-in>)
// 1) verifies the token with Supabase Auth  2) saves/updates the waitlist row  3) sends the welcome email once via Resend.
// Env vars (Vercel): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, FROM_EMAIL (optional), SITE_URL (optional)
const { welcomeEmail } = require('./_email');
const ROLES = ['Athlete','Coach','Federation','Club or scout','Videographer','Photographer','Nutritionist','Event organizer','Fan or supporter','Other'];
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const ANON = process.env.SUPABASE_ANON_KEY, SVC = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL_ || !ANON || !SVC) return res.status(500).json({ error: 'The waitlist is not configured yet. Please try again soon.' });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Please sign in with Google first.' });

  // 1) who is this? (never trust an email sent from the browser)
  let user;
  try {
    const r = await fetch(URL_ + '/auth/v1/user', { headers: { apikey: ANON, Authorization: 'Bearer ' + token } });
    if (!r.ok) return res.status(401).json({ error: 'Your sign-in expired. Please try again.' });
    user = await r.json();
  } catch (e) { return res.status(502).json({ error: 'Could not reach the sign-in service. Please try again.' }); }
  const email = String(user.email || '').toLowerCase();
  if (!email || !(user.email_confirmed_at || user.confirmed_at)) return res.status(401).json({ error: 'We could not confirm your email address.' });
  const md = user.user_metadata || {};
  const name = clean(md.full_name || md.name || '', 120);
  const avatar = clean(md.avatar_url || md.picture || '', 400);

  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const role = ROLES.includes(clean(b.role, 40)) ? clean(b.role, 40) : '';
  const sport = clean(b.sport, 60), phone = clean(b.phone, 30);

  const H = { apikey: SVC, Authorization: 'Bearer ' + SVC, 'Content-Type': 'application/json' };
  const T = URL_ + '/rest/v1/waitlist';
  try {
    // 2) save (insert, or update only the fields that were provided)
    const g = await fetch(`${T}?email=eq.${encodeURIComponent(email)}&select=id,role,welcome_sent_at&limit=1`, { headers: H });
    if (!g.ok) throw new Error('lookup ' + g.status + ' ' + await g.text());
    const found = (await g.json())[0];
    let row = found;
    if (!found) {
      const ins = await fetch(T, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify({ user_id: user.id, email, name: name || null, avatar_url: avatar || null, phone: phone || null, role: role || 'Other', sport: sport || null }) });
      if (!ins.ok) throw new Error('insert ' + ins.status + ' ' + await ins.text());
      row = (await ins.json())[0];
    } else {
      const patch = { user_id: user.id, name: name || undefined, avatar_url: avatar || undefined, phone: phone || undefined, role: role || undefined, sport: sport || undefined };
      Object.keys(patch).forEach(k => patch[k] === undefined && delete patch[k]);
      await fetch(`${T}?id=eq.${row.id}`, { method: 'PATCH', headers: H, body: JSON.stringify(patch) });
    }

    // 3) welcome email, once
    let emailed = true;
    if (!row.welcome_sent_at) {
      emailed = false;
      const key = process.env.RESEND_API_KEY;
      if (key) {
        const mail = welcomeEmail({ name, role: role || row.role, siteUrl: process.env.SITE_URL });
        const s = await fetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: process.env.FROM_EMAIL || 'Hólix <hello@holix.com.ng>', to: [email], subject: mail.subject, html: mail.html, text: mail.text })
        });
        if (s.ok) {
          emailed = true;
          await fetch(`${T}?id=eq.${row.id}`, { method: 'PATCH', headers: H, body: JSON.stringify({ welcome_sent_at: new Date().toISOString() }) });
        } else console.error('resend', s.status, await s.text());
      } else console.error('RESEND_API_KEY missing');
    }
    return res.status(200).json({ ok: true, name, email, emailed, already: !!found });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Something went wrong saving your spot. Please try again.' });
  }
};
