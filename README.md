# Hólix Sports Ecosystem: website, Google sign-in waitlist, welcome email

How it works: visitor picks who they are, taps **Continue with Google** (Supabase Auth) -> the site calls `/api/join` -> the function verifies the Google sign-in, saves the person in Supabase, and sends the branded welcome email through Resend (once per person).

## Setup (do in this order)

### 1. Supabase (database + sign-in)
1. Create a project at supabase.com.
2. SQL Editor -> paste all of `supabase.sql` -> Run.
3. Project Settings -> API: copy the **Project URL**, the **anon public key**, and the **service_role key** (secret, never put it in a web page).

### 2. Google sign-in
1. console.cloud.google.com -> create a project -> APIs & Services -> OAuth consent screen (External; app name Hólix; support email yours; add `holix.com.ng` as authorised domain).
2. Credentials -> Create credentials -> OAuth client ID -> Web application.
   Authorised redirect URI: `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback` (Supabase shows this exact URL on its Google provider page).
3. Copy the Client ID and Client Secret.
4. Supabase -> Authentication -> Providers -> Google -> enable, paste both, save.
5. Supabase -> Authentication -> URL Configuration: Site URL `https://holix.com.ng`; add Redirect URLs `https://holix.com.ng/**` and `https://www.holix.com.ng/**` (add your Vercel preview URL too while testing).
6. Google consent screen: press "Publish app" so anyone can sign in (only the email and name are requested).

### 3. Resend (email)
1. resend.com -> Domains -> Add `holix.com.ng` -> add the DNS records it shows (SPF, DKIM, and optionally DMARC) at the place you manage the domain. Wait for "Verified".
2. API Keys -> create a key (sending access).
3. The email sends from `Hólix <hello@holix.com.ng>`. Change it with the FROM_EMAIL variable if you prefer another address.

### 4. Vercel (hosting)
1. Put this folder in a GitHub repo, then Vercel -> Add New -> Project -> import it (no build command).
2. Settings -> Environment Variables (all environments):
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_ANON_KEY` = anon public key
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role key
   - `RESEND_API_KEY` = Resend key
   - `SITE_URL` = `https://holix.com.ng`
   - `FROM_EMAIL` (optional) = `Hólix <hello@holix.com.ng>`
3. Settings -> Domains -> add `holix.com.ng` and `www.holix.com.ng`; set the DNS records Vercel shows at your domain registrar.
4. Edit `config.js` in the repo: paste `supabaseUrl` and `supabaseAnonKey` (the anon key is public by design). Commit. Vercel redeploys.

### 5. Test
Open the site, choose a role, Continue with Google. You should land back on the site with "You're on the list" and receive the email. Check the row in Supabase -> Table Editor -> waitlist (Export to CSV any time).

## Notes
- The welcome email is sent once per person. If Resend fails, the row is still saved and the email is retried the next time they sign in.
- The email design is in `api/_email.js`; open `email-preview.html` in a browser to see it.
- Social icons: paste profile links into `config.js` to switch them on.
- Loader: `media/loader.mp4`. Brand film: `media/film.mp4`.
