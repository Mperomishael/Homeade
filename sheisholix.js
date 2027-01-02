/* Hólix admin. Every call goes through database functions that check "is this person an admin?" themselves. */
(function () {
  var CFG = window.HOLIX || {}, $ = function (s) { return document.querySelector(s); };
  var sb = null, tab = 'overview', tt, counts = {};
  try { if (window.supabase && CFG.supabaseUrl && CFG.supabaseAnonKey) sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } }); } catch (e) {}
  function show(id) { ['loading', 'login', 'denied', 'app'].forEach(function (x) { $('#' + x).hidden = x !== id; }); }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove('on'); }, 3500); }
  function mk(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function ngn(n) { return '₦' + Number(n || 0).toLocaleString('en-NG'); }
  function day(d) { return d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  function rpc(fn, args) { return sb.rpc(fn, args || {}).then(function (r) { if (r.error) { toast('Error: ' + (r.error.message || 'failed')); throw r.error; } return r.data; }); }
  function btn(label, cls, fn) { var b = mk('button', 'btn s ' + (cls || ''), label); b.type = 'button'; b.addEventListener('click', function () { b.disabled = true; Promise.resolve(fn()).then(function () { b.disabled = false; }, function () { b.disabled = false; }); }); return b; }
  function vurl(p) { return CFG.supabaseUrl + '/storage/v1/object/public/videos/' + p.split('/').map(encodeURIComponent).join('/'); }

  function init() {
    if (!sb) { show('denied'); return; }
    sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      try { history.replaceState({}, '', '/sheisholix'); } catch (e) {}
      if (!s) return show('login');
      $('#signout').hidden = false;
      sb.rpc('is_admin').then(function (x) { if (x.data === true) { show('app'); build(); render(); } else show('denied'); });
    }).catch(function () { show('login'); });
  }
  $('#gbtn').addEventListener('click', function () {
    sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/sheisholix', queryParams: { prompt: 'select_account' } } });
  });
  $('#signout').addEventListener('click', function () { sb.auth.signOut().then(function () { location.href = '/'; }); });

  var TABS = [['overview', 'Overview'], ['help', 'Help messages'], ['members', 'Members'], ['adverts', 'Adverts'], ['videos', 'Videos'], ['payments', 'Payments']];
  function build() {
    var t = $('#tabs'); t.innerHTML = '';
    TABS.forEach(function (x) {
      var b = mk('button', tab === x[0] ? 'on' : '', x[1]); b.type = 'button'; b.setAttribute('data-t', x[0]);
      var n = x[0] === 'help' ? counts.tickets_open : x[0] === 'adverts' ? counts.adverts_waiting : 0;
      if (n) b.appendChild(mk('span', 'n', String(n)));
      b.addEventListener('click', function () { tab = x[0]; build(); render(); }); t.appendChild(b);
    });
  }
  function render() {
    var v = $('#view'); v.innerHTML = ''; var card = mk('div', 'card'); v.appendChild(card);
    ({ overview: overview, help: help, members: members, adverts: adverts, videos: videos, payments: payments })[tab](card);
  }
  function empty(card, t) { card.appendChild(mk('p', 'note', t)); }

  function overview(card) {
    card.appendChild(mk('h2', '', 'Overview'));
    rpc('admin_stats').then(function (s) {
      if (!s) return; counts = s; build();
      var g = mk('div', 'stats');
      [['Members', s.members], ['Public profiles', s.public_members], ['Videos', s.videos], ['Video storage', s.video_mb + ' MB'], ['Adverts live', s.adverts_active], ['Adverts waiting', s.adverts_waiting], ['Open help messages', s.tickets_open], ['Open video reports', s.reports_open], ['Paid so far', ngn(s.paid_ngn)], ['Premium waiting list', s.premium_waiting]].forEach(function (x) {
        var d = mk('div', 'stat'); d.appendChild(mk('b', '', String(x[1]))); d.appendChild(mk('span', '', x[0])); g.appendChild(d);
      });
      card.appendChild(g);
      card.appendChild(mk('p', 'note', 'Free Supabase storage is about 1 GB in total. Watch "Video storage".'));
    });
  }

  function help(card) {
    card.appendChild(mk('h2', '', 'Help messages and reports'));
    rpc('admin_tickets').then(function (rows) {
      if (!rows || !rows.length) return empty(card, 'No messages yet.');
      rows.forEach(function (t) {
        var it = mk('div', 'item');
        it.appendChild(mk('h3', '', (t.kind === 'report' ? 'Video report: ' : '') + (t.subject || t.kind)));
        it.appendChild(mk('p', '', (t.username ? '@' + t.username + ' · ' : '') + (t.email || '') + ' · ' + day(t.created_at) + ' · ' + t.status.toUpperCase()));
        it.appendChild(mk('p', 'msgtxt', t.message));
        var a = mk('div', 'acts');
        if (t.email) { var m = mk('a', 'btn s w', 'Reply by email'); m.href = 'mailto:' + t.email + '?subject=' + encodeURIComponent('Re: ' + (t.subject || 'your message to Hólix')); a.appendChild(m); }
        if (t.video_id) a.appendChild(btn('Delete reported video', 'ghost', function () { return delVideo(t.video_id).then(function () { return rpc('admin_set_ticket', { p_id: t.id, p_status: 'closed' }); }).then(render); }));
        if (t.status !== 'answered') a.appendChild(btn('Mark answered', 'ghost', function () { return rpc('admin_set_ticket', { p_id: t.id, p_status: 'answered' }).then(function () { refreshCounts(); render(); }); }));
        if (t.status !== 'closed') a.appendChild(btn('Close', 'ghost', function () { return rpc('admin_set_ticket', { p_id: t.id, p_status: 'closed' }).then(function () { refreshCounts(); render(); }); }));
        it.appendChild(a); card.appendChild(it);
      });
    });
  }
  function refreshCounts() { sb.rpc('admin_stats').then(function (r) { if (r.data) { counts = r.data; build(); } }); }

  function members(card) {
    card.appendChild(mk('h2', '', 'Members'));
    var f = mk('form', 'search'), i = mk('input'); i.type = 'search'; i.placeholder = 'Search name, username or email'; i.maxLength = 60;
    var go = mk('button', 'btn s', 'Search'); go.type = 'submit'; f.appendChild(i); f.appendChild(go); card.appendChild(f);
    var list = mk('div'); card.appendChild(list);
    function load() {
      list.innerHTML = '';
      rpc('admin_members', { p_q: i.value.trim(), p_limit: 60 }).then(function (rows) {
        if (!rows || !rows.length) return list.appendChild(mk('p', 'note', 'No members found.'));
        rows.forEach(function (m) {
          var it = mk('div', 'item');
          it.appendChild(mk('h3', '', (m.name || m.username) + '  @' + m.username));
          it.appendChild(mk('p', '', m.email + ' · ' + [m.role, m.sport].filter(Boolean).join(' · ') + ' · joined ' + day(m.created_at)));
          it.appendChild(mk('p', '', 'Upload credits: ' + m.credits + ' · Videos: ' + m.videos + '/' + m.video_limit + ' · ' + (m.is_public ? 'Public' : 'Hidden') + (m.advert ? ' · Advert: ' + m.advert : '')));
          var a = mk('div', 'acts');
          var v = mk('a', 'btn s w', 'View profile'); v.href = '/u/' + encodeURIComponent(m.username); v.target = '_blank'; v.rel = 'noopener'; a.appendChild(v);
          a.appendChild(btn('Unlock upload (+1)', '', function () { return rpc('admin_grant_upload', { p_user: m.id, p_credits: 1 }).then(function () { toast('Upload unlocked for @' + m.username); load(); }); }));
          a.appendChild(btn('Start advert 30 days', 'ghost', function () { if (!confirm('Start a 30 day advert for @' + m.username + '?')) return Promise.resolve(); return rpc('admin_activate_advert', { p_user: m.id, p_days: 30, p_ref: 'admin' }).then(function () { toast('Advert started'); load(); refreshCounts(); }); }));
          a.appendChild(btn(m.video_limit > 1 ? 'Premium: on' : 'Give Premium (10 videos)', 'ghost', function () { return rpc('admin_set_video_limit', { p_user: m.id, p_limit: m.video_limit > 1 ? 1 : 10 }).then(function () { load(); }); }));
          a.appendChild(btn(m.is_public ? 'Hide profile' : 'Show profile', 'ghost', function () { return rpc('admin_set_public', { p_user: m.id, p_public: !m.is_public }).then(function () { load(); }); }));
          it.appendChild(a); list.appendChild(it);
        });
      });
    }
    f.addEventListener('submit', function (e) { e.preventDefault(); load(); }); load();
  }

  function adverts(card) {
    card.appendChild(mk('h2', '', 'Adverts'));
    rpc('admin_adverts').then(function (rows) {
      if (!rows || !rows.length) return empty(card, 'No adverts yet.');
      rows.forEach(function (x) {
        var it = mk('div', 'item');
        it.appendChild(mk('h3', '', (x.name || x.username) + '  @' + x.username));
        it.appendChild(mk('p', '', x.email + ' · ' + x.status.replace('_', ' ').toUpperCase() + ' · asked ' + day(x.created_at) + (x.ends_at ? ' · ends ' + day(x.ends_at) : '') + (x.paid_ref ? ' · ref ' + x.paid_ref : '')));
        var a = mk('div', 'acts');
        if (x.status === 'awaiting_payment') a.appendChild(btn('Mark paid and start 30 days', '', function () { if (!confirm('Start the advert for @' + x.username + '? Do this only after you received the money.')) return Promise.resolve(); return rpc('admin_activate_advert', { p_user: x.user_id, p_days: 30, p_ref: 'admin' }).then(function () { refreshCounts(); render(); }); }));
        if (x.status === 'active') a.appendChild(btn('Add 30 days', '', function () { return rpc('admin_activate_advert', { p_user: x.user_id, p_days: 30, p_ref: 'admin' }).then(render); }));
        if (x.status === 'awaiting_payment' || x.status === 'active') a.appendChild(btn(x.status === 'active' ? 'End now' : 'Cancel request', 'ghost', function () { return rpc('admin_end_advert', { p_id: x.id }).then(function () { refreshCounts(); render(); }); }));
        it.appendChild(a); card.appendChild(it);
      });
    });
  }

  function delVideo(id) {
    if (!confirm('Delete this video for good?')) return Promise.reject(new Error('cancelled'));
    return rpc('admin_delete_video', { p_id: id }).then(function (path) { if (path) sb.storage.from('videos').remove([path]); toast('Video deleted'); });
  }
  function videos(card) {
    card.appendChild(mk('h2', '', 'Videos (newest first)'));
    rpc('admin_videos', { p_limit: 60 }).then(function (rows) {
      if (!rows || !rows.length) return empty(card, 'No videos yet.');
      rows.forEach(function (x) {
        var it = mk('div', 'item');
        it.appendChild(mk('h3', '', (x.name || x.username) + '  @' + x.username));
        it.appendChild(mk('p', '', day(x.created_at) + ' · ' + (x.size_bytes ? (x.size_bytes / 1048576).toFixed(1) + ' MB' : '') + ' · ' + x.like_count + ' likes'));
        var a = mk('div', 'acts'), shown = false;
        a.appendChild(btn('Watch', 'w', function () { if (shown) return Promise.resolve(); shown = true; var p = mk('video'); p.controls = true; p.playsInline = true; p.preload = 'metadata'; p.src = vurl(x.path); it.appendChild(p); return Promise.resolve(); }));
        a.appendChild(btn('Delete', 'ghost', function () { return delVideo(x.id).then(render, function () {}); }));
        it.insertBefore(a, null); card.appendChild(it);
      });
    });
  }

  function payments(card) {
    card.appendChild(mk('h2', '', 'Payments'));
    rpc('admin_payments', { p_limit: 80 }).then(function (rows) {
      if (!rows || !rows.length) return empty(card, 'No payments yet.');
      rows.forEach(function (x) {
        var it = mk('div', 'item');
        it.appendChild(mk('h3', '', ngn(x.amount_ngn) + ' · ' + x.purpose + ' · ' + x.status.toUpperCase()));
        it.appendChild(mk('p', '', (x.username ? '@' + x.username + ' · ' : '') + (x.email || '') + ' · ' + day(x.paid_at || x.created_at)));
        it.appendChild(mk('p', '', x.reference));
        card.appendChild(it);
      });
    });
  }
  init();
})();
