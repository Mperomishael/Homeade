// GET /u/<username> (rewritten here by vercel.json). Serves the normal profile page, but with this member's name,
// role and photo in the link-preview tags, so a shared profile link shows a proper card on WhatsApp, Facebook, X, LinkedIn, etc.
// (Those apps do not run JavaScript, so the tags must be in the HTML we send.)
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const setMeta = (html, attr, key, val) => html.replace(new RegExp('(<meta ' + attr + '="' + key + '" content=")[^"]*(")'), '$1' + esc(val) + '$2');

module.exports = async (req, res) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'holix-seven.vercel.app';
  const origin = (process.env.SITE_URL || 'https://' + host).replace(/\/$/, '');
  const username = String((req.query && req.query.username) || '').toLowerCase();
  let html;
  try {
    const r = await fetch('https://' + host + '/profile');
    if (!r.ok) throw new Error('page ' + r.status);
    html = await r.text();
  } catch (e) { return res.status(302).setHeader('Location', '/').end(); }

  try {
    const SB = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), KEY = process.env.SUPABASE_ANON_KEY;
    if (SB && KEY && /^[a-z0-9_]{3,30}$/.test(username)) {
      const r = await fetch(`${SB}/rest/v1/profiles?username=eq.${encodeURIComponent(username)}&select=name,username,avatar_url,role,sport,location,bio&limit=1`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
      const p = r.ok ? (await r.json())[0] : null;
      if (p) {
        const who = p.name || p.username;
        const title = who + ' on Hólix Sports Ecosystem';
        const bits = [p.role, p.sport, p.location].filter(Boolean).join(' · ');
        const desc = (p.bio ? p.bio.replace(/\s+/g, ' ').slice(0, 160) : (bits || 'Every Talent Deserves a Stage.'));
        const url = origin + '/u/' + encodeURIComponent(p.username);
        const goodAv = p.avatar_url && (/^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(p.avatar_url) || p.avatar_url.indexOf(SB + '/storage/v1/object/public/avatars/') === 0);
        html = html.replace(/<title>[^<]*<\/title>/, '<title>' + esc(title) + '</title>');
        html = setMeta(html, 'property', 'og:title', title); html = setMeta(html, 'name', 'twitter:title', title);
        html = setMeta(html, 'property', 'og:description', desc); html = setMeta(html, 'name', 'twitter:description', desc);
        html = setMeta(html, 'property', 'og:url', url); html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, '$1' + esc(url) + '$2');
        html = html.replace('<meta property="og:type" content="website">', '<meta property="og:type" content="profile">');
        if (goodAv) {   // the member's own photo (square card); members without a photo keep the Hólix logo card
          for (const [a, k] of [['property', 'og:image'], ['property', 'og:image:secure_url'], ['name', 'twitter:image']]) html = setMeta(html, a, k, p.avatar_url);
          html = html.replace(/<meta property="og:image:(type|width|height|alt)"[^>]*>\n?/g, '').replace('content="summary_large_image"', 'content="summary"');
        }
      }
    }
  } catch (e) { /* fall back to the generic Hólix card */ }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  return res.status(200).send(html);
};
