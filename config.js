// Site settings. Edit this file only.
window.HOLIX = {
  preview: false,                 // true = demo mode (form does not save). Keep false for the real site.
  api: 'api/join',
  // false = the site always animates, even when a phone has "Reduce motion" / "Remove animations" turned on.
  // true = visitors with that setting on get a calm, static site.
  respectReducedMotion: false,
  // Supabase: Project Settings -> API. The anon (public) key is safe to put here. NEVER paste the service_role key here.
  supabaseUrl: 'https://dwcyjlcpjsskjmskhvya.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR3Y3lqbGNwanNza2ptc2todnlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg2MjQyMjgsImV4cCI6MjExNDIwMDIyOH0.8UgHVomcI8Mynkwm2nl6imA-vVI17GDTQwvvM1ja_Z8',
  // Dashboard limits and advert. Change here, no other file needed.
  maxVideoMB: 20, maxVideoSeconds: 60, targetVideoMB: 5,
  advertPrice: 2000, advertDays: 30,
  // Paste each full profile link between the quotes to switch that icon on. Empty = icon is shown but not clickable.
  socials: { instagram: '', x: '', tiktok: '', youtube: '', linkedin: '' }
};
