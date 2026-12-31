// POST /api/join  (Authorization: Bearer <Supabase access token from Google sign-in>)
// Called once after a member saves their profile. 1) verifies the token with Supabase Auth
// 2) checks the member really has a profile 3) sends the branded welcome email once via Resend.
// Env vars (Vercel): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, FROM_EMAIL (optional), SITE_URL (optional)
const { welcomeEmail } = require('./_email');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const ANON = process.env.SUPABASE_ANON_KEY, SVC = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL_ || !ANON || !SVC) return res.status(500).json({ error: 'Sign-up is not configured yet. Please try again soon.' });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Please sign in with Google first.' });

  // 1) who is this? (never trust an email sent from the browser)
  let user;
  try {
    const r = await fetch(URL_ + '/auth/v1/user', { headers: { apikey: ANON, Authorization: 'Bearer ' + token } });
    if (!r.ok) return res.status(401).json({ error: 'Your sign-in expired. Please sign in again.' });
    user = await r.json();
  } catch (e) { return res.status(502).json({ error: 'Could not reach the sign-in service. Please try again.' }); }
  const email = String(user.email || '').toLowerCase();
  if (!email || !(user.email_confirmed_at || user.confirmed_at)) return res.status(401).json({ error: 'We could not confirm your email address.' });

  const H = { apikey: SVC, Authorization: 'Bearer ' + SVC, 'Content-Type': 'application/json' };
  try {
    // 2) the member must have saved a profile
    const pr = await fetch(`${URL_}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=username,name,role,is_public&limit=1`, { headers: H });
    if (!pr.ok) throw new Error('profile lookup ' + pr.status + ' ' + await pr.text());
    const profile = (await pr.json())[0];
    if (!profile) return res.status(409).json({ error: 'Please save your profile first.' });

    // already welcomed?
    const mr = await fetch(`${URL_}/rest/v1/member_private?user_id=eq.${encodeURIComponent(user.id)}&select=welcome_sent_at&limit=1`, { headers: H });
    if (!mr.ok) throw new Error('private lookup ' + mr.status + ' ' + await mr.text());
    const priv = (await mr.json())[0];
    if (priv && priv.welcome_sent_at) return res.status(200).json({ ok: true, email, emailed: true, already: true });

    // 3) welcome email, once
    let emailed = false;
    const key = process.env.RESEND_API_KEY;
    if (key) {
      const mail = welcomeEmail({ name: profile.name, role: profile.role, username: profile.username, isPublic: profile.is_public, siteUrl: process.env.SITE_URL });
      const s = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: process.env.FROM_EMAIL || 'Hólix <hello@holix.com.ng>', to: [email], subject: mail.subject, html: mail.html, text: mail.text })
      });
      if (s.ok) {
        emailed = true;
        await fetch(`${URL_}/rest/v1/member_private?on_conflict=user_id`, {
          method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ user_id: user.id, welcome_sent_at: new Date().toISOString() })
        });
      } else console.error('resend', s.status, await s.text());
    } else console.error('RESEND_API_KEY missing');
    return res.status(200).json({ ok: true, email, emailed, already: false });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
