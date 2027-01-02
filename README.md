# Hólix Sports Ecosystem: website, member profiles, dashboards, welcome email

How it works: a visitor taps **Continue with Google** (Supabase Auth) and lands on `/dashboard`. First time, they set up a profile (name, their own link, role, sport, location, private WhatsApp number, bio). The dashboard then shows their profile, their public link `/u/their-name`, and lets them edit, hide or delete it. After the first save, the site calls `/api/join`, which verifies the Google sign-in and sends the branded welcome email once through Resend.

Pages: `index.html` (home), `dashboard.html`, `profile.html` (served at `/u/<name>`), `privacy.html`, `terms.html`.
Privacy: everyone can read a profile's name, photo, role, sport, location and bio (unless the member hides it). Email and WhatsApp number are never on a public page; the WhatsApp number sits in a separate table only its owner can read.

## Setup (do in this order)

### 1. Supabase (database + sign-in)
1. Create a project at supabase.com.
2. SQL Editor -> paste all of `supabase.sql` -> Run (safe to run again).
3. Project Settings -> API: copy the **Project URL**, the **anon public key**, and the **service_role key** (secret, never put it in a web page).

### 2. Google sign-in
1. console.cloud.google.com -> create a project -> OAuth consent screen (External; app name Hólix; add your domains as authorised domains; home page, privacy `/privacy` and terms `/terms` links). Scopes: openid, email, profile. Press "Publish app".
2. Credentials -> Create OAuth client ID -> Web application. Authorised redirect URI: `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`.
3. Supabase -> Authentication -> Providers -> Google -> enable, paste the Client ID and Secret, save.
4. Supabase -> Authentication -> URL Configuration: Site URL = your live address (for example `https://holix.com.ng`); Redirect URLs: `https://holix.com.ng/**`, `https://www.holix.com.ng/**` and your Vercel address with `/**`.

### 3. Resend (email)
1. resend.com -> Domains -> Add `holix.com.ng` -> add the DNS records it shows. Wait for "Verified".
2. API Keys -> create a key (sending access).
3. The email sends from `Hólix <hello@holix.com.ng>`. Change it with the FROM_EMAIL variable if you prefer another address.

### 4. Vercel (hosting)
1. Import this GitHub repo in Vercel (no build command). `vercel.json` already routes `/u/<name>` to the profile page.
2. Settings -> Environment Variables (all environments):
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_ANON_KEY` = anon public key
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role key (secret)
   - `RESEND_API_KEY` = Resend key (secret)
   - `SITE_URL` = your live address, for example `https://holix.com.ng` (used for links inside the email)
   - `FROM_EMAIL` (optional) = `Hólix <hello@holix.com.ng>`
3. Settings -> Domains -> add `holix.com.ng` and `www.holix.com.ng`; set the DNS records Vercel shows at your registrar.
4. In `config.js` paste `supabaseUrl` and `supabaseAnonKey` (the anon key is public by design). Commit. Vercel redeploys. Redeploy after changing any environment variable.

### 5. Test
Open the site, press Continue with Google, finish your profile. You should land on your dashboard, get the welcome email, and be able to open your public link `/u/your-name` in a private window.

## Notes
- The welcome email is sent once per person. If Resend fails, the profile is still saved and the email is retried the next time they save.
- Email design: `api/_email.js`; open `email-preview.html` in a browser to see it.
- Social icons: paste profile links into `config.js` to switch them on.
- `respectReducedMotion` in `config.js`: false = animations always play, even when a phone has Reduce motion on.
- The old `waitlist` table from the first version is no longer used.


## Payments (Paystack)
Uploads and adverts are paid. Set these in Vercel, Settings, Environment Variables (then redeploy):
- `PAYSTACK_SECRET_KEY` (secret, from Paystack Dashboard, Settings, API Keys & Webhooks. Never put it in the repo or chat)
- `SUPABASE_SERVICE_ROLE_KEY` (secret)
- `PRICE_UPLOAD_NGN` (whole naira, required; payments stay closed until it is set)
- `PRICE_REPLACE_NGN` (default 1000) and `PRICE_ADVERT_NGN` (default 2000)
- `SITE_URL` (https://holix-seven.vercel.app now, https://holix.com.ng later)

In Paystack, set the webhook URL to `https://<your site>/api/paystack-webhook` and set the business name to "Hólix Sports Ecosystem" (that is the name members see at checkout).
Until payments are open, unlock a member by hand: `select public.grant_upload('their_username');` in the Supabase SQL Editor.
