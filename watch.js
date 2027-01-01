/* Hólix watch feed: vertical, one highlight per screen. Muted until the viewer taps Sound. */
(function () {
  var CFG = window.HOLIX || {}, $ = function (s) { return document.querySelector(s); };
  var sb = null;
  try { if (window.supabase && CFG.supabaseUrl && CFG.supabaseAnonKey) sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true } }); } catch (e) {}
  var feed = $('#feed'), sound = false, user = null, liked = {}, slides = [], active = -1, tt;
  var COLS = 'id,user_id,path,like_count,created_at,profiles(username,name,avatar_url,role,sport,location)';
  function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove('on'); }, 3000); }
  function mk(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function vurl(p) { return CFG.supabaseUrl + '/storage/v1/object/public/videos/' + p.split('/').map(encodeURIComponent).join('/'); }
  function safeAv(u) { return /^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(u || '') || (u || '').indexOf(CFG.supabaseUrl + '/storage/v1/object/public/avatars/') === 0; }
  function empty() { $('#loading').hidden = true; $('#none').hidden = false; $('#mute').hidden = true; }
  if (!sb) return empty();

  var want = new URLSearchParams(location.search).get('v');
  if (want && !/^[0-9a-f-]{36}$/i.test(want)) want = null;

  Promise.all([
    sb.auth.getSession(),
    sb.from('adverts').select('user_id').eq('status', 'active').gt('ends_at', new Date().toISOString()),
    sb.from('videos').select(COLS).order('like_count', { ascending: false }).order('created_at', { ascending: false }).limit(30),
    want ? sb.from('videos').select(COLS).eq('id', want).maybeSingle() : Promise.resolve({ data: null })
  ]).then(function (r) {
    var ses = r[0].data && r[0].data.session; user = ses ? ses.user : null;
    if (user) { $('#dashlink').textContent = 'Dashboard'; }
    var feat = {}; ((r[1] && r[1].data) || []).forEach(function (x) { feat[x.user_id] = 1; });
    var rows = ((r[2] && r[2].data) || []).filter(function (v) { return v.profiles; });
    rows.sort(function (a, b) { return (feat[b.user_id] ? 1 : 0) - (feat[a.user_id] ? 1 : 0); });
    var first = r[3] && r[3].data && r[3].data.profiles ? r[3].data : null;
    if (first) rows = [first].concat(rows.filter(function (v) { return v.id !== first.id; }));
    rows.forEach(function (v) { v._feat = !!feat[v.user_id]; });
    if (!rows.length) return empty();
    var p = user ? sb.from('video_likes').select('video_id').then(function (x) { ((x && x.data) || []).forEach(function (l) { liked[l.video_id] = 1; }); }, function () {}) : Promise.resolve();
    return p.then(function () { build(rows); });
  }).catch(empty);

  function build(rows) {
    $('#loading').hidden = true; feed.hidden = false;
    rows.forEach(function (v, i) { var s = slide(v); feed.appendChild(s.el); slides.push(s); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting && e.intersectionRatio >= 0.6) activate(+e.target.getAttribute('data-i')); });
    }, { root: feed, threshold: [0.6] });
    slides.forEach(function (s) { io.observe(s.el); });
    activate(0);
  }

  function slide(v) {
    var i = slides.length, p = v.profiles, el = mk('section', 'slide'); el.setAttribute('data-i', i);
    var vid = mk('video'); vid.loop = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.muted = true; vid.preload = 'none'; vid.setAttribute('data-src', vurl(v.path));
    el.appendChild(vid); el.appendChild(mk('div', 'shade')); el.appendChild(mk('div', 'pause'));
    var tap = mk('button', 'tap'); tap.type = 'button'; tap.setAttribute('aria-label', 'Play or pause');
    tap.addEventListener('click', function () { if (vid.paused) { vid.play().catch(function () {}); el.classList.remove('paused'); } else { vid.pause(); el.classList.add('paused'); } });
    el.appendChild(tap);

    var info = mk('div', 'info'), who = mk('div', 'who');
    if (p.avatar_url && safeAv(p.avatar_url)) { var im = mk('img'); im.src = p.avatar_url; im.alt = ''; im.referrerPolicy = 'no-referrer'; who.appendChild(im); }
    else who.appendChild(mk('div', 'ph', (p.name || p.username || 'H').trim().charAt(0).toUpperCase()));
    var nm = mk('div'), b = mk('b', '', p.name || p.username); if (v._feat) b.appendChild(mk('span', 'fb', 'Featured'));
    nm.appendChild(b); nm.appendChild(mk('small', '', [p.role, p.sport].filter(Boolean).join(' · '))); who.appendChild(nm); info.appendChild(who);
    var a = mk('a', 'view', 'View profile'); a.href = '/u/' + encodeURIComponent(p.username); info.appendChild(a);
    el.appendChild(info);

    var side = mk('div', 'side');
    var lk = mk('div'), lb = mk('button', liked[v.id] ? 'on' : '', '\u2665'); lb.type = 'button'; lb.setAttribute('aria-label', 'Like');
    var lc = mk('small', '', String(v.like_count || 0)); lk.appendChild(lb); lk.appendChild(lc);
    lb.addEventListener('click', function () {
      if (!user) { toast('Sign in to like videos.'); return setTimeout(function () { location.href = '/#join'; }, 900); }
      var on = !liked[v.id]; liked[v.id] = on ? 1 : 0; v.like_count = Math.max(0, (v.like_count || 0) + (on ? 1 : -1));
      lb.className = on ? 'on' : ''; lc.textContent = String(v.like_count);
      var q = on ? sb.from('video_likes').insert({ video_id: v.id, user_id: user.id }) : sb.from('video_likes').delete().eq('video_id', v.id).eq('user_id', user.id);
      q.then(function (r) { if (r.error && r.error.code !== '23505') { liked[v.id] = on ? 0 : 1; v.like_count += on ? -1 : 1; lb.className = on ? '' : 'on'; lc.textContent = String(v.like_count); toast('Could not save your like.'); } });
    });
    var sh = mk('div'), sb2 = mk('button', '', '\u2197'); sb2.type = 'button'; sb2.setAttribute('aria-label', 'Share'); sh.appendChild(sb2); sh.appendChild(mk('small', '', 'Share'));
    sb2.addEventListener('click', function () {
      var u = location.origin + '/watch?v=' + v.id;
      if (navigator.share) navigator.share({ title: (p.name || 'Hólix') + ' on Hólix', url: u }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast('Link copied.'); }, function () { toast(u); });
      else toast(u);
    });
    var rp = mk('div'), rb = mk('button', '', '\u2691'); rb.type = 'button'; rb.setAttribute('aria-label', 'Report'); rp.appendChild(rb); rp.appendChild(mk('small', '', 'Report'));
    rb.addEventListener('click', function () {
      if (!user) { toast('Sign in to report a video.'); return setTimeout(function () { location.href = '/#join'; }, 900); }
      var why = prompt('What is wrong with this video? (Tell us in a few words)'); if (!why || why.trim().length < 3) return;
      sb.from('support_tickets').insert({ user_id: user.id, kind: 'report', subject: 'Reported video', message: why.trim().slice(0, 1900) + '\n\nVideo: ' + v.id, video_id: v.id }).then(function (r) { toast(r.error ? 'Could not send the report.' : 'Thanks. We will review this video.'); });
    });
    side.appendChild(lk); side.appendChild(sh); side.appendChild(rp); el.appendChild(side);
    return { el: el, vid: vid };
  }

  function load(s, on) {
    var src = s.vid.getAttribute('data-src');
    if (on && !s.vid.getAttribute('src')) s.vid.src = src;
    if (!on && s.vid.getAttribute('src')) { s.vid.pause(); s.vid.removeAttribute('src'); s.vid.load(); }
  }
  function activate(i) {
    if (i === active || !slides[i]) return; active = i;
    slides.forEach(function (s, k) {
      var near = Math.abs(k - i) <= 1; load(s, near);
      if (k !== i) { s.vid.pause(); s.el.classList.remove('paused'); }
    });
    var s = slides[i]; s.vid.muted = !sound; s.el.classList.remove('paused');
    var pr = s.vid.play(); if (pr && pr.catch) pr.catch(function () { s.vid.muted = true; setMute(false); s.vid.play().catch(function () {}); });
  }
  function setMute(on) { sound = on; $('#mute').textContent = on ? 'Sound on' : 'Sound off'; slides.forEach(function (s) { s.vid.muted = !on; }); }
  $('#mute').addEventListener('click', function () { setMute(!sound); if (slides[active]) slides[active].vid.play().catch(function () {}); });
})();
