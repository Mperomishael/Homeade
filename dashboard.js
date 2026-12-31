/* Hólix member dashboard: sign-in check, first-time profile setup, edit, public link, delete. */
(function () {
  var CFG = window.HOLIX || {}, $ = function (s) { return document.querySelector(s); };
  var GOOGLE_AV = /^https:\/\/lh[0-9]+\.googleusercontent\.com\//;
  var USER_RE = /^[a-z0-9_]{3,30}$/;
  var sb = null;
  try { if (window.supabase && CFG.supabaseUrl && CFG.supabaseAnonKey) sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } }); } catch (e) {}
  var S = { session: null, user: null, profile: null, phone: '', editing: false, userTouched: false };
  $('#yr').textContent = new Date().getFullYear();

  function show(id) { ['loading', 'nosess', 'onboard', 'dash'].forEach(function (k) { $('#' + k).hidden = (k !== id); }); $('#signout').hidden = !S.session; window.scrollTo(0, 0); }
  var tt;
  function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove('on'); }, 4200); }
  function say(t, c) { var m = $('#fmsg'); m.textContent = t || ''; m.className = 'msg ' + (c || ''); }
  function meta() { return (S.user && S.user.user_metadata) || {}; }
  function googleAvatar() { var a = meta().avatar_url || meta().picture || ''; return GOOGLE_AV.test(a) ? a : null; }
  function slug(n) {
    var s = String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
    if (s.length < 3) s = (s + '_holix').slice(0, 24);
    return s;
  }
  function avatarEl(url, name) {
    var el;
    if (url) { el = document.createElement('img'); el.className = 'av'; el.src = url; el.alt = ''; el.referrerPolicy = 'no-referrer'; }
    else { el = document.createElement('div'); el.className = 'av ph'; el.textContent = (name || 'H').trim().charAt(0).toUpperCase() || 'H'; }
    return el;
  }
  function publicUrl(u) { return location.origin + '/u/' + u; }

  /* ---------- load ---------- */
  function init() {
    if (!sb) { $('#nosessmsg').textContent = "Sign-in isn't set up yet. Please try again soon."; show('nosess'); return; }
    sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (!s) return show('nosess');
      S.session = s; S.user = s.user;
      try { history.replaceState({}, '', '/dashboard'); } catch (e) {}
      load();
    }).catch(function () { show('nosess'); });
  }
  function load() {
    var uid = S.user.id;
    Promise.all([
      sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
      sb.from('member_private').select('phone').eq('user_id', uid).maybeSingle()
    ]).then(function (r) {
      if (r[0].error) throw r[0].error;
      S.profile = r[0].data || null; S.phone = (r[1].data && r[1].data.phone) || '';
      if (S.profile) renderDash(); else openForm(false);
    }).catch(function () { $('#nosessmsg').textContent = 'We could not load your profile. Please refresh and try again.'; show('nosess'); });
  }

  /* ---------- form ---------- */
  function openForm(edit) {
    S.editing = edit; S.userTouched = edit; say('');
    var p = S.profile || {}, md = meta(), pend = {};
    try { pend = JSON.parse(localStorage.getItem('holix_pending') || '{}'); } catch (e) {}
    var name = p.name || md.full_name || md.name || '';
    $('#f_name').value = name;
    $('#f_user').value = p.username || slug(name);
    $('#f_role').value = p.role || pend.role || '';
    $('#f_sport').value = p.sport || '';
    $('#f_loc').value = p.location || '';
    $('#f_phone').value = S.phone || '';
    $('#f_bio').value = p.bio || '';
    $('#f_pub').checked = p.is_public !== false;
    $('#cnt').textContent = $('#f_bio').value.length + '/300';
    $('#formtitle').innerHTML = edit ? 'Edit <em>your profile.</em>' : "Let's set up <em>your profile.</em>";
    $('#formsub').textContent = edit ? 'Change anything you like and save.' : 'One minute. This is what people see when they open your Hólix link.';
    $('#save').textContent = edit ? 'Save changes' : 'Create my profile';
    $('#cancel').hidden = !edit;
    show('onboard');
  }
  $('#f_user').addEventListener('input', function () { S.userTouched = true; this.value = this.value.toLowerCase().replace(/[^a-z0-9_]/g, ''); });
  $('#f_bio').addEventListener('input', function () { $('#cnt').textContent = this.value.length + '/300'; });
  $('#cancel').addEventListener('click', function () { renderDash(); });

  function val(id) { return $(id).value.trim(); }
  $('#pf').addEventListener('submit', function (e) {
    e.preventDefault(); say('');
    var name = val('#f_name'), user = val('#f_user').toLowerCase(), role = $('#f_role').value;
    if (!name) return say('Please enter your name.', 'err');
    if (!USER_RE.test(user)) return say('Your link must be 3 to 30 letters, numbers or underscores.', 'err');
    if (!role) return say('Please choose who you are.', 'err');
    var row = { name: name, username: user, role: role, sport: val('#f_sport') || null, location: val('#f_loc') || null, bio: val('#f_bio') || null, is_public: $('#f_pub').checked };
    var btn = $('#save'); btn.disabled = true;
    save(row, S.editing, false).then(function () { btn.disabled = false; }, function (err) {
      btn.disabled = false; say(err && err.message ? err.message : 'Could not save. Please try again.', 'err');
    });
  });

  function save(row, edit, retried) {
    var uid = S.user.id, req;
    if (edit) req = sb.from('profiles').update(row).eq('id', uid).select().single();
    else { row.id = uid; row.avatar_url = googleAvatar(); req = sb.from('profiles').insert(row).select().single(); }
    return req.then(function (r) {
      if (r.error) {
        if (r.error.code === '23505') {
          if (!edit && !retried && !S.userTouched) { row.username = (row.username.slice(0, 26) + '_' + Math.floor(100 + Math.random() * 900)); return save(row, edit, true); }
          throw new Error('That link is already taken. Please choose another.');
        }
        throw new Error('Could not save. Please try again.');
      }
      S.profile = r.data;
      var phone = val('#f_phone') || null;
      var jobs = [];
      if (phone || S.phone) jobs.push(sb.from('member_private').upsert({ user_id: uid, phone: phone }, { onConflict: 'user_id' }));
      return Promise.all(jobs).then(function (rs) {
        if (rs.some(function (x) { return x && x.error; })) toast('Profile saved. We could not save your number, please try again.');
        S.phone = phone || '';
        var first = !edit;
        renderDash();
        if (first) { try { localStorage.removeItem('holix_pending'); } catch (e) {} welcome(); } else toast('Saved.');
      });
    });
  }

  function welcome() {
    var url = new URL(CFG.api || 'api/join', location.origin + '/');
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.session.access_token }, body: '{}' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok && x.j.emailed) toast('Welcome to Hólix! A welcome email is on its way to ' + (x.j.email || S.user.email) + '.');
        else toast('Welcome to Hólix! Your profile is live.');
      }).catch(function () { toast('Welcome to Hólix! Your profile is live.'); });
  }

  /* ---------- dashboard ---------- */
  function renderDash() {
    var p = S.profile, first = (p.name || '').split(' ')[0];
    $('#hey').innerHTML = ''; $('#hey').appendChild(document.createTextNode('Hey, ')); var em = document.createElement('em'); em.textContent = (first || 'there') + '.'; $('#hey').appendChild(em);
    var w = $('#avwrap'); w.innerHTML = ''; w.appendChild(avatarEl(p.avatar_url, p.name));
    $('#pname').textContent = p.name || '';
    var chips = $('#chips'); chips.innerHTML = '';
    function chip(t, o) { var c = document.createElement('span'); c.className = 'chip' + (o ? ' o' : ''); c.textContent = t; chips.appendChild(c); }
    if (p.role) chip(p.role); chip(p.is_public ? 'Public' : 'Private', true);
    $('#pmeta').textContent = [p.sport, p.location].filter(Boolean).join(' · ');
    var bio = $('#pbio'); bio.textContent = p.bio || 'Add a short bio so people know who you are.'; bio.className = 'bio' + (p.bio ? '' : ' empty');
    var u = publicUrl(p.username);
    $('#purl').textContent = u.replace(/^https?:\/\//, '');
    $('#view').href = u; $('#view').hidden = !p.is_public;
    $('#vnote').textContent = p.is_public ? 'Anyone with this link can see your name, photo, role, sport, location and bio. Your email and WhatsApp number stay private.' : 'Your profile is private. Only you can see it until you switch it to public in Edit profile.';
    show('dash');
  }
  $('#edit').addEventListener('click', function () { openForm(true); });
  $('#copy').addEventListener('click', function () {
    var u = publicUrl(S.profile.username);
    function ok() { toast('Link copied.'); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(ok, function () { fallback(u); });
    else fallback(u);
    function fallback(t) { var a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast(t); } a.remove(); }
  });
  $('#signout').addEventListener('click', function () { sb.auth.signOut().then(function () { location.href = '/'; }); });
  $('#del').addEventListener('click', function () {
    if (!confirm('Delete your Hólix profile? This removes your public page and details. You can join again any time.')) return;
    var uid = S.user.id;
    Promise.all([sb.from('member_private').delete().eq('user_id', uid), sb.from('profiles').delete().eq('id', uid)]).then(function (rs) {
      if (rs.some(function (x) { return x.error; })) return toast('Could not delete. Please try again.');
      sb.auth.signOut().then(function () { location.href = '/'; });
    });
  });

  init();
})();
