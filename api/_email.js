// Branded welcome email (table layout + inline styles so it renders in Gmail, Outlook and phone apps).
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function welcomeEmail({ name, role, siteUrl }) {
  const site = String(siteUrl || 'https://holix.com.ng').replace(/\/$/, '');
  const first = esc((name || '').trim().split(/\s+/)[0] || 'there');
  const roleLine = role ? `<p style="margin:0 0 6px;font:500 14px/1.5 Arial,Helvetica,sans-serif;color:#9aa0c8;">You joined as: <strong style="color:#ffffff;">${esc(role)}</strong></p>` : '';
  const subject = `Welcome to Hólix, ${(name || '').trim().split(/\s+/)[0] || 'friend'}. You're on the list.`;
  const step = (n, t) => `<tr><td width="34" valign="top" style="padding:0 0 14px;"><div style="width:26px;height:26px;border-radius:13px;background:#37e873;color:#07230f;font:700 13px/26px Arial,Helvetica,sans-serif;text-align:center;">${n}</div></td><td valign="top" style="padding:2px 0 14px;font:500 15px/1.5 Arial,Helvetica,sans-serif;color:#dfe3fa;">${t}</td></tr>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#0b0d22;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">You're officially on the Hólix waitlist. Every talent deserves a stage.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0d22;"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#1c2049;border-radius:26px;overflow:hidden;">
  <tr><td align="center" style="background:#07081a;padding:30px 20px 24px;"><a href="${site}"><img src="${site}/img/logo.png" width="200" alt="Hólix Sports Ecosystem" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></a></td></tr>
  <tr><td style="padding:40px 36px 8px;">
    <p style="margin:0 0 14px;font:700 12px/1 Arial,Helvetica,sans-serif;letter-spacing:3px;text-transform:uppercase;color:#37e873;">Waitlist confirmed</p>
    <h1 style="margin:0 0 18px;font:700 42px/1.02 Arial,Helvetica,sans-serif;letter-spacing:-1.5px;color:#ffffff;">Welcome to Hólix, ${first}.</h1>
    <p style="margin:0 0 18px;font:500 17px/1.6 Arial,Helvetica,sans-serif;color:#dfe3fa;">You're officially on the list. Hólix is a multi-sport ecosystem dedicated to discovering, developing and connecting sporting talent across Nigeria, and you're now part of it from day one.</p>
    ${roleLine}
  </td></tr>
  <tr><td style="padding:18px 36px 6px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#262b5e;border-radius:18px;"><tr><td style="padding:24px 24px 10px;">
      <p style="margin:0 0 16px;font:700 20px/1.1 Arial,Helvetica,sans-serif;letter-spacing:-.5px;color:#ffffff;">What happens next</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${step(1, 'We email you here as soon as Hólix opens its doors.')}
        ${step(2, 'Follow <strong style="color:#37e873;">@sheisholix</strong> on Instagram, X, TikTok, YouTube and LinkedIn to see the journey first.')}
        ${step(3, 'Know someone with talent, or someone who helps talent grow? Send them to <a href="${site}" style="color:#37e873;text-decoration:underline;">holix.com.ng</a> to join too.')}
      </table>
    </td></tr></table>
  </td></tr>
  <tr><td align="center" style="padding:26px 36px 12px;"><a href="${site}" style="display:inline-block;background:#37e873;color:#07230f;font:700 16px/1 Arial,Helvetica,sans-serif;text-decoration:none;padding:17px 34px;border-radius:999px;">Visit holix.com.ng</a></td></tr>
  <tr><td align="center" style="padding:26px 36px 8px;"><p style="margin:0;font:700 22px/1.1 Arial,Helvetica,sans-serif;letter-spacing:-.6px;color:#37e873;">Every Talent Deserves a Stage.</p></td></tr>
  <tr><td align="center" style="padding:14px 36px 34px;"><p style="margin:0;font:400 12px/1.6 Arial,Helvetica,sans-serif;color:#8a90bd;">You received this email because you joined the Hólix waitlist with this address.<br>Hólix Sports Ecosystem &middot; Nigeria &middot; <a href="${site}" style="color:#8a90bd;">holix.com.ng</a></p></td></tr>
</table></td></tr></table></body></html>`;
  const text = `Welcome to Hólix, ${(name || '').trim().split(/\s+/)[0] || 'there'}.\n\nYou're officially on the waitlist. Hólix is a multi-sport ecosystem dedicated to discovering, developing and connecting sporting talent across Nigeria.\n${role ? `\nYou joined as: ${role}\n` : ''}\nWhat happens next:\n1. We email you here as soon as Hólix opens its doors.\n2. Follow @sheisholix on Instagram, X, TikTok, YouTube and LinkedIn.\n3. Know someone with talent? Send them to ${site}\n\nEvery Talent Deserves a Stage.\nHólix Sports Ecosystem`;
  return { subject, html, text };
}
module.exports = { welcomeEmail };
