/* Public member profile at /u/<username>. Reads only the public columns; email and WhatsApp number are never on this page. */
(function () {
  var CFG = window.HOLIX || {}, $ = function (s) { return document.querySelector(s); };
  var GOOGLE_AV = /^https:\/\/lh[0-9]+\.googleusercontent\.com\//;
  $('#yr').textContent = new Date().getFullYear();
  function show(id) { ['loading', 'nf', 'prof'].forEach(function (k) { $('#' + k).hidden = (k !== id); }); }
  var parts = location.pathname.split('/').filter(Boolean), u = '';
  try { u = decodeURIComponent(parts[1] || '').toLowerCase(); } catch (e) {}
  var sb = null;
  try { if (window.supabase && CFG.supabaseUrl && CFG.supabaseAnonKey) sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true } }); } catch (e) {}
  if (!sb || !/^[a-z0-9_]{3,30}$/.test(u)) return show('nf');

  sb.from('profiles').select('id,username,name,avatar_url,role,sport,location,bio').eq('username', u).maybeSingle().then(function (r) {
    var p = r.data;
    if (r.error || !p) return show('nf');
    document.title = (p.name || p.username) + ' on Hólix';
    var w = $('#avwrap'), el;
    if (p.avatar_url && (GOOGLE_AV.test(p.avatar_url) || p.avatar_url.indexOf(CFG.supabaseUrl + '/storage/v1/object/public/avatars/') === 0)) { el = document.createElement('img'); el.className = 'av'; el.src = p.avatar_url; el.alt = ''; el.referrerPolicy = 'no-referrer'; }
    else { el = document.createElement('div'); el.className = 'av ph'; el.textContent = (p.name || 'H').trim().charAt(0).toUpperCase() || 'H'; }
    w.appendChild(el);
    $('#pname').textContent = p.name || p.username;
    if (p.role) { var c = document.createElement('span'); c.className = 'chip'; c.textContent = p.role; $('#chips').appendChild(c); }
    $('#pmeta').textContent = [p.sport, p.location].filter(Boolean).join(' · ');
    var b = $('#pbio'); if (p.bio) b.textContent = p.bio; else b.hidden = true;
    show('prof');
    // highlight video + Featured badge (both optional: the page works without them)
    sb.from('videos').select('id,path').eq('user_id', p.id).order('created_at', { ascending: false }).limit(1).then(function (x) {
      var v = x.data && x.data[0]; if (!v) return;
      $('#vplayer').src = CFG.supabaseUrl + '/storage/v1/object/public/videos/' + v.path.split('/').map(encodeURIComponent).join('/');
      $('#vwatch').href = '/watch?v=' + encodeURIComponent(v.id); $('#vcard').hidden = false;
    }, function () {});
    sb.from('adverts').select('id').eq('user_id', p.id).eq('status', 'active').gt('ends_at', new Date().toISOString()).limit(1).then(function (x) {
      if (x.data && x.data.length) { var c = document.createElement('span'); c.className = 'chip'; c.textContent = 'Featured'; $('#chips').appendChild(c); }
    }, function () {});
    // if the owner is looking, point the buttons at their dashboard
    sb.auth.getSession().then(function (s) {
      var ses = s.data && s.data.session;
      if (ses && ses.user && ses.user.id === p.id) {
        $('#cta').textContent = 'Open your dashboard'; $('#cta').setAttribute('href', '/dashboard');
        $('#joinbtn').textContent = 'Dashboard'; $('#joinbtn').setAttribute('href', '/dashboard');
      }
    });
  }, function () { show('nf'); });
})();
