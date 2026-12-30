// Site settings. Edit this file only.
window.HOLIX = {
  preview: false,                 // true = demo mode (form does not save). Keep false for the real site.
  api: 'api/join',
  // false = the site always animates, even when a phone has "Reduce motion" / "Remove animations" turned on.
  // true = visitors with that setting on get a calm, static site.
  respectReducedMotion: false,
  // Supabase: Project Settings -> API. The anon (public) key is safe to put here. NEVER paste the service_role key here.
  supabaseUrl: '',
  supabaseAnonKey: '',
  // Paste each full profile link between the quotes to switch that icon on. Empty = icon is shown but not clickable.
  socials: { instagram: '', x: '', tiktok: '', youtube: '', linkedin: '' }
};
