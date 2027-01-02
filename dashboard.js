/* Hólix member dashboard: sign-in check, first-time profile setup, edit, public link, delete. */
(function () {
  var CFG = window.HOLIX || {}, $ = function (s) { return document.querySelector(s); };
  var GOOGLE_AV = /^https:\/\/lh[0-9]+\.googleusercontent\.com\//;
  var USER_RE = /^[a-z0-9_]{3,30}$/;
  var sb = null;
  try { if (window.supabase && CFG.supabaseUrl && CFG.supabaseAnonKey) sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } }); } catch (e) {}
  var S = { session: null, user: null, profile: null, phone: '', editing: false, userTouched: false, videos: [], limit: 1, advert: null, premAsked: false, busy: false, credits: 0, swap: false, open: false, prices: { upload: null, replace: 1000, advert: CFG.advertPrice || 2000 } };
  var M = window.HolixMedia || {};
  function soft(p) { return Promise.resolve(p).then(function (r) { return r && !r.error ? r : { data: null }; }, function () { return { data: null }; }); }
  $('#yr').textContent = new Date().getFullYear();

  function show(id) { ['loading', 'nosess', 'onboard', 'dash'].forEach(function (k) { $('#' + k).hidden = (k !== id); }); $('#signout').hidden = !S.session; window.scrollTo(0, 0); }
  var tt;
  function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove('on'); }, 4200); }
  // short technical reason, shown after the friendly message so problems can be fixed quickly
  function why(e) { if (!e) return ''; var m = String(e.message || e.error || e).replace(/\s+/g, ' ').slice(0, 140); return ' [' + (e.code || e.statusCode || '') + (e.code || e.statusCode ? ': ' : '') + m + ']'; }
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
      var qs = new URLSearchParams(location.search); S.payRef = qs.get('reference') || qs.get('trxref') || '';
      try { history.replaceState({}, '', '/dashboard'); } catch (e) {}
      load();
    }).catch(function () { show('nosess'); });
  }
  function load() {
    var uid = S.user.id;
    fetch('/api/pay').then(function (r) { return r.json(); }).then(function (j) { S.open = !!j.open; if (j.prices) { S.prices = j.prices; } if (S.profile) { renderVideo(); renderAdvert(); } }).catch(function () {});
    Promise.all([
      sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
      sb.from('member_private').select('phone').eq('user_id', uid).maybeSingle(),
      soft(sb.from('videos').select('id,path,title,size_bytes,duration_s,like_count,created_at').eq('user_id', uid).order('created_at', { ascending: false })),
      soft(sb.from('member_plan').select('video_limit,upload_credits').eq('user_id', uid).maybeSingle()),
      soft(sb.from('adverts').select('id,status,starts_at,ends_at').eq('user_id', uid).in('status', ['awaiting_payment', 'active']).maybeSingle()),
      soft(sb.from('premium_requests').select('user_id').eq('user_id', uid).maybeSingle())
    ]).then(function (r) {
      if (r[0].error) throw r[0].error;
      S.profile = r[0].data || null; S.phone = (r[1].data && r[1].data.phone) || '';
      S.videos = r[2].data || []; S.limit = (r[3].data && r[3].data.video_limit) || 1; S.credits = (r[3].data && r[3].data.upload_credits) || 0;
      S.advert = r[4].data || null; S.premAsked = !!r[5].data;
      if (S.profile) { renderDash(); afterPayment(); } else openForm(false);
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
    $('#prefix').textContent = location.host + '/u/'; $('#userwarn').hidden = !S.editing;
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
        throw new Error('Could not save. Please try again.' + why(r.error));
      }
      S.profile = r.data;
      var phone = val('#f_phone') || null;
      var jobs = [];
      if (phone || S.phone) jobs.push(sb.from('member_private').upsert({ user_id: uid, phone: phone }, { onConflict: 'user_id' }));
      return Promise.all(jobs).then(function (rs) {
        var pe = rs.filter(function (x) { return x && x.error; })[0];
        if (pe) toast('Profile saved. We could not save your number.' + why(pe.error));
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


  /* ---------- profile photo ---------- */
  function folderClean(bucket, keep) {
    return sb.storage.from(bucket).list(S.user.id, { limit: 100 }).then(function (r) {
      var del = ((r && r.data) || []).map(function (f) { return S.user.id + '/' + f.name; }).filter(function (n) { return n !== keep; });
      return del.length ? sb.storage.from(bucket).remove(del) : null;
    }).catch(function () {});
  }
  $('#photobtn').addEventListener('click', function () { $('#photofile').click(); });
  $('#photofile').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = ''; if (!f) return;
    var btn = $('#photobtn'); btn.disabled = true; btn.textContent = 'Uploading…';
    var uid = S.user.id, path = uid + '/avatar-' + Date.now() + '.jpg';
    M.resizeImage(f, 512).then(function (blob) {
      return sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    }).then(function (r) {
      if (r.error) throw new Error('Could not upload the photo.' + why(r.error));
      var url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      return sb.from('profiles').update({ avatar_url: url }).eq('id', uid).select().single();
    }).then(function (r) {
      if (r.error) throw new Error('Could not save the photo.' + why(r.error));
      S.profile = r.data; folderClean('avatars', S.user.id + '/' + path.split('/')[1]); renderDash(); toast('Photo updated.');
    }).catch(function (e) { toast(e && e.message ? e.message : 'Could not upload the photo.'); })
      .then(function () { btn.disabled = false; btn.textContent = 'Change photo'; });
  });
  $('#photodel').addEventListener('click', function () {
    sb.from('profiles').update({ avatar_url: googleAvatar() }).eq('id', S.user.id).select().single().then(function (r) {
      if (r.error) return toast('Could not remove the photo.');
      S.profile = r.data; folderClean('avatars', null); renderDash(); toast('Photo removed.');
    });
  });

  /* ---------- highlight video ---------- */
  function vsay(t, c) { var m = $('#vmsg'); m.textContent = t || ''; m.className = 'msg ' + (c || ''); }
  function naira(n) { return '₦' + Number(n).toLocaleString('en-NG'); }
  function renderVideo() {
    var has = S.videos.length > 0, full = S.videos.length >= S.limit, unlocked = S.credits > 0;
    $('#vlock').hidden = has || unlocked || S.busy;
    $('#vnone').hidden = has || !unlocked || S.busy; $('#vbusy').hidden = !S.busy;
    $('#vhave').hidden = !has || S.busy; $('#vprem').hidden = !has || S.busy;
    $('#premask').disabled = S.premAsked; $('#premask').textContent = S.premAsked ? "You're on the list" : 'Notify me';
    var up = S.prices.upload;
    $('#unlock').textContent = S.open && up ? 'Unlock video upload · ' + naira(up) : 'Unlock video upload';
    $('#lockmsg').textContent = S.open && up ? 'One payment, paid securely with Paystack. Your video stays as long as your account exists.' : 'Payments open very soon. Need it sooner? Send us a message in Help below and we will unlock you.';
    $('#vchange').textContent = unlocked ? 'Replace video' : 'Change video · ' + naira(S.prices.replace || 1000);
    if (has) {
      var v = S.videos[0], pl = $('#vplayer'), u = M.videoUrl(v.path);
      if (pl.getAttribute('data-src') !== u) { pl.setAttribute('data-src', u); pl.src = u; }
      $('#vinfo').textContent = [v.size_bytes ? M.mb(v.size_bytes) : '', (v.like_count || 0) + ' like' + (v.like_count === 1 ? '' : 's')].filter(Boolean).join(' · ');
      $('#vwatch').href = '/watch?v=' + encodeURIComponent(v.id);
    }
  }
  function refreshVideos() {
    var uid = S.user.id;
    return Promise.all([
      soft(sb.from('videos').select('id,path,title,size_bytes,duration_s,like_count,created_at').eq('user_id', uid).order('created_at', { ascending: false })),
      soft(sb.from('member_plan').select('video_limit,upload_credits').eq('user_id', uid).maybeSingle())
    ]).then(function (r) { S.videos = r[0].data || []; S.limit = (r[1].data && r[1].data.video_limit) || 1; S.credits = (r[1].data && r[1].data.upload_credits) || 0; renderVideo(); });
  }
  // start a Paystack checkout (the price is decided by the server)
  function pay(purpose, onClosed) {
    return fetch('/api/pay', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.session.access_token }, body: JSON.stringify({ purpose: purpose }) })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (x) {
        if (x.status === 200 && x.j.url) { location.href = x.j.url; return; }
        if (x.status === 503) return onClosed && onClosed();
        toast(x.j && x.j.error ? x.j.error : 'Could not start the payment.');
      }).catch(function () { toast('Could not reach the payment service. Please try again.'); });
  }
  function afterPayment() {
    if (!S.payRef) return;
    var ref = S.payRef; S.payRef = '';
    toast('Checking your payment…');
    fetch('/api/pay-verify?ref=' + encodeURIComponent(ref), { headers: { Authorization: 'Bearer ' + S.session.access_token } })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (j.status === 'paid') {
          toast(j.purpose === 'advert' ? 'Payment received. Your advert is live.' : 'Payment received. You can upload your video now.');
          return Promise.all([refreshVideos(), sb.from('adverts').select('id,status,starts_at,ends_at').eq('user_id', S.user.id).in('status', ['awaiting_payment', 'active']).maybeSingle().then(function (r) { S.advert = r.data || null; renderAdvert(); })]);
        }
        toast(j.status === 'failed' ? 'The payment did not go through. You were not charged.' : 'We have not received that payment yet. It will unlock automatically when it arrives.');
      }).catch(function () { toast('Could not check the payment. Please refresh in a minute.'); });
  }
  $('#unlock').addEventListener('click', function () {
    if (!S.open || !S.prices.upload) return toast('Payments open very soon. Send us a message in Help below and we will unlock you.');
    this.disabled = true; var b = this; pay('upload', function () { toast('Payments open very soon.'); }).then(function () { b.disabled = false; });
  });
  $('#vchange').addEventListener('click', function () {
    if (S.credits > 0) { S.swap = true; vsay(''); return $('#vfile').click(); }
    if (!S.open) return toast('Payments open very soon. Send us a message in Help below to change your video.');
    pay('replace');
  });
  $('#vpick').addEventListener('click', function () { vsay(''); $('#vfile').click(); });
  $('#vfile').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = ''; if (!f || S.busy) return;
    S.busy = true; vsay(''); $('#vbar').style.width = '2%'; $('#vstat').textContent = 'Shrinking your video… 0%'; renderVideo();
    var uid = S.user.id, orig = f.size, path;
    M.shrinkVideo(f, { onProgress: function (p) { $('#vbar').style.width = Math.max(2, Math.round(p * 90)) + '%'; $('#vstat').textContent = 'Shrinking your video… ' + Math.round(p * 100) + '%'; } }).then(function (res) {
      $('#vbar').style.width = '94%'; $('#vstat').textContent = 'Uploading ' + M.mb(res.blob.size) + '…';
      path = uid + '/' + Date.now() + '.' + res.ext;
      var dur = res.duration ? Math.round(res.duration * 10) / 10 : null, old = S.swap && S.videos[0] ? S.videos[0] : null;
      return sb.storage.from('videos').upload(path, res.blob, { contentType: res.type, cacheControl: '31536000' }).then(function (u) {
        if (u.error) throw new Error(/row-level|policy|403|Unauthorized/i.test(u.error.message || '') ? 'Video upload is for paying members. Unlock it first.' : 'Upload failed. Check your connection and try again.' + why(u.error));
        return old ? sb.rpc('swap_video', { p_old: old.id, p_path: path, p_size: res.blob.size, p_dur: dur }) : sb.from('videos').insert({ user_id: uid, path: path, size_bytes: res.blob.size, duration_s: dur }).select().single();
      }).then(function (r) {
        if (r.error) {
          sb.storage.from('videos').remove([path]);
          if (/UPLOAD_LOCKED/.test(r.error.message || '')) throw new Error('Video upload is for paying members. Unlock it first.');
          if (/VIDEO_LIMIT/.test(r.error.message || '')) throw new Error('You already have a highlight video. Use Change video instead.');
          throw new Error('Could not save your video.' + why(r.error));
        }
        if (old) sb.storage.from('videos').remove([old.path]);
        S.swap = false;
        vsay(res.converted ? 'Done. Your video went from ' + M.mb(orig) + ' to ' + M.mb(res.blob.size) + '.' : 'Done. Your video is saved (' + M.mb(res.blob.size) + ').');
      });
    }).catch(function (e) { vsay(e && e.message ? e.message : 'Could not upload the video.', 'err'); })
      .then(function () { S.busy = false; S.swap = false; return refreshVideos(); });
  });
  $('#vdel').addEventListener('click', function () {
    var v = S.videos[0]; if (!v || !confirm('Delete your highlight video? To upload another one you will need to pay again.')) return;
    sb.from('videos').delete().eq('id', v.id).then(function (r) {
      if (r.error) return toast('Could not delete the video.');
      sb.storage.from('videos').remove([v.path]); S.videos = S.videos.filter(function (x) { return x.id !== v.id; });
      $('#vplayer').removeAttribute('src'); $('#vplayer').removeAttribute('data-src'); vsay(''); renderVideo(); toast('Video deleted.');
    });
  });
  $('#premask').addEventListener('click', function () {
    sb.from('premium_requests').insert({ user_id: S.user.id }).then(function (r) {
      if (r.error && r.error.code !== '23505') return toast('Could not save that. Please try again.');
      S.premAsked = true; renderVideo(); toast("Done. We'll tell you when Premium opens.");
    });
  });

  /* ---------- advert (request only, no payment yet) ---------- */
  function asay(t, c) { var m = $('#amsg'); m.textContent = t || ''; m.className = 'msg ' + (c || ''); }
  function renderAdvert() {
    var a = S.advert, live = a && a.status === 'active' && a.ends_at && new Date(a.ends_at) > new Date(), price = naira(S.prices.advert || 2000);
    $('#aprice').textContent = price;
    $('#advbtn').textContent = S.open ? 'Advertise me · ' + price : 'Reserve my advert';
    $('#anote').textContent = S.open ? 'You will pay securely with Paystack. Your advert goes live as soon as the payment is confirmed.' : 'Payments open very soon. Tapping this reserves your place and costs nothing. We will tell you when to pay.';
    $('#aask').hidden = !!a && (live || a.status === 'awaiting_payment'); $('#await').hidden = !(a && a.status === 'awaiting_payment'); $('#alive').hidden = !live;
    $('#advpay').hidden = !S.open; $('#awnote').textContent = S.open ? 'Your place is reserved. Pay now to go live.' : 'Your place is reserved. Nothing has been charged.';
    if (live) $('#alivenote').textContent = 'Your advert runs until ' + new Date(a.ends_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '.';
  }
  function reserveAdvert(b) {
    sb.from('adverts').insert({ user_id: S.user.id }).select('id,status,starts_at,ends_at').single().then(function (r) {
      b.disabled = false;
      if (r.error && r.error.code !== '23505') return asay('Could not save your request. Please try again.', 'err');
      S.advert = r.data || { status: 'awaiting_payment' }; renderAdvert(); toast('Request received. We will contact you.');
    });
  }
  $('#advbtn').addEventListener('click', function () {
    var b = this; b.disabled = true; asay('');
    if (S.open) pay('advert', function () { reserveAdvert(b); }).then(function () { b.disabled = false; });
    else reserveAdvert(b);
  });
  $('#advpay').addEventListener('click', function () { var b = this; b.disabled = true; pay('advert').then(function () { b.disabled = false; }); });
  $('#advcancel').addEventListener('click', function () {
    if (!confirm('Cancel your advert request?')) return;
    sb.from('adverts').delete().eq('user_id', S.user.id).eq('status', 'awaiting_payment').then(function (r) {
      if (r.error) return asay('Could not cancel. Please try again.', 'err');
      S.advert = null; renderAdvert(); toast('Request cancelled.');
    });
  });

  /* ---------- customer care ---------- */
  function ssay(t, c) { var m = $('#smsg'); m.textContent = t || ''; m.className = 'msg ' + (c || ''); }
  $('#s_msg').addEventListener('input', function () { $('#scnt').textContent = this.value.length + '/2000'; });
  $('#sf').addEventListener('submit', function (e) {
    e.preventDefault(); ssay('');
    var msg = val('#s_msg'); if (msg.length < 3) return ssay('Please write your message.', 'err');
    var b = $('#ssend'); b.disabled = true;
    sb.from('support_tickets').insert({ user_id: S.user.id, kind: $('#s_kind').value, subject: val('#s_sub') || null, message: msg }).then(function (r) {
      b.disabled = false;
      if (r.error) return ssay('Could not send. Please try again.', 'err');
      $('#s_msg').value = ''; $('#s_sub').value = ''; $('#scnt').textContent = '0/2000'; ssay('Message sent. We will reply by email.'); loadTickets();
    });
  });
  function loadTickets() {
    soft(sb.from('support_tickets').select('id,kind,subject,status,created_at').eq('user_id', S.user.id).order('created_at', { ascending: false }).limit(5)).then(function (r) {
      var box = $('#tickets'); box.innerHTML = ''; var rows = r.data || [];
      if (rows.length) { var h = document.createElement('p'); h.className = 'note'; h.style.marginTop = '18px'; h.textContent = 'Your recent messages'; box.appendChild(h); }
      rows.forEach(function (t) {
        var d = document.createElement('div'); d.className = 'tk';
        var a = document.createElement('b'); a.textContent = t.subject || ({ help: 'Help', payment: 'Advert or payment', feedback: 'Feedback', report: 'Report' }[t.kind] || 'Message');
        var c = document.createElement('span'); c.textContent = new Date(t.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' + ({ open: 'Received', answered: 'Answered', closed: 'Closed' }[t.status] || t.status);
        d.appendChild(a); d.appendChild(c); box.appendChild(d);
      });
    });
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
    var custom = p.avatar_url && p.avatar_url.indexOf('/storage/v1/object/public/avatars/') > -1;
    $('#photodel').hidden = !custom;
    $('#maxmb').textContent = Math.round((M.MAX_UPLOAD || 20971520) / 1048576); $('#maxsec').textContent = M.MAX_SECONDS || 60;
    $('#aprice').textContent = '₦' + Number(CFG.advertPrice || 2000).toLocaleString('en-NG'); $('#adays').textContent = CFG.advertDays || 30;
    renderVideo(); renderAdvert(); loadTickets();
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
    folderClean('avatars', null); folderClean('videos', null);
    Promise.all([sb.from('member_private').delete().eq('user_id', uid), sb.from('profiles').delete().eq('id', uid)]).then(function (rs) {
      if (rs.some(function (x) { return x.error; })) return toast('Could not delete. Please try again.');
      sb.auth.signOut().then(function () { location.href = '/'; });
    });
  });

  init();
})();
