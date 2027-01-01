/* Hólix media helpers (runs in the browser, nothing is sent anywhere until the member uploads).
   - resizeImage: square-crops a profile photo and shrinks it to a small JPEG.
   - shrinkVideo: re-records a highlight clip into a small WebM (or MP4 on browsers that only do MP4).
   - urls: public links for files stored in Supabase Storage. */
(function () {
  var CFG = window.HOLIX || {};
  var MAX_UPLOAD = (CFG.maxVideoMB || 20) * 1024 * 1024;   // hard limit, same as the storage bucket
  var MAX_SECONDS = CFG.maxVideoSeconds || 60;             // longest highlight
  var TARGET_BYTES = (CFG.targetVideoMB || 5) * 1024 * 1024; // what we aim for after shrinking

  function base() { return (CFG.supabaseUrl || '').replace(/\/$/, '') + '/storage/v1/object/public/'; }
  function videoUrl(path) { return path ? base() + 'videos/' + path.split('/').map(encodeURIComponent).join('/') : ''; }
  function avatarOk(u) { return /^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(u || '') || (u || '').indexOf(base() + 'avatars/') === 0; }

  /* ---------- profile photo ---------- */
  function resizeImage(file, size) {
    size = size || 512;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('Please choose a picture (JPG or PNG).'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight, s = Math.min(w, h);
          var c = document.createElement('canvas'); c.width = c.height = Math.min(size, s);
          c.getContext('2d').drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, c.width, c.height);
          c.toBlob(function (b) { URL.revokeObjectURL(url); b ? resolve(b) : reject(new Error('Could not read that picture.')); }, 'image/jpeg', 0.86);
        } catch (e) { URL.revokeObjectURL(url); reject(new Error('Could not read that picture.')); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read that picture. Try a JPG or PNG.')); };
      img.src = url;
    });
  }

  /* ---------- highlight video ---------- */
  function pickType() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    var list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function extOf(t) { return /mp4/.test(t) ? 'mp4' : 'webm'; }
  function mb(n) { return (n / 1048576).toFixed(1) + ' MB'; }

  // Result: { blob, type, ext, duration, converted, note }
  function shrinkVideo(file, opts) {
    opts = opts || {};
    var onProgress = opts.onProgress || function () {};
    return new Promise(function (resolve, reject) {
      if (!file || !/^video\//.test(file.type || '') && !/\.(mp4|mov|webm|m4v|3gp)$/i.test(file.name || '')) return reject(new Error('Please choose a video file.'));
      if (file.size > MAX_UPLOAD) return reject(new Error('That video is ' + mb(file.size) + '. The limit is ' + (MAX_UPLOAD / 1048576) + ' MB. Please pick a shorter clip.'));

      var url = URL.createObjectURL(file), v = document.createElement('video');
      v.muted = false; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = url;
      var done = false, aborted = false, rec = null, actx = null, raf = 0, watchdog = 0, chunks = [], lastT = -1, lastMove = Date.now();

      function cleanup() {
        done = true; cancelAnimationFrame(raf); clearInterval(watchdog);
        try { v.pause(); } catch (e) {} v.removeAttribute('src'); try { v.load(); } catch (e) {}
        URL.revokeObjectURL(url);
        try { if (actx && actx.state !== 'closed') actx.close(); } catch (e) {}
      }
      // Anything goes wrong: keep the original if it already fits, otherwise explain.
      function fallback(why) {
        if (done) return; cleanup();
        if (file.size <= MAX_UPLOAD) resolve({ blob: file, type: file.type || 'video/mp4', ext: /webm/.test(file.type) ? 'webm' : 'mp4', duration: v._dur || null, converted: false, note: why });
        else reject(new Error('Could not shrink this video on your phone. Please pick a smaller one.'));
      }

      v.onerror = function () { if (!done) { cleanup(); reject(new Error('This phone could not open that video. Try another one.')); } };
      v.onloadedmetadata = function () {
        var dur = v.duration, vw = v.videoWidth, vh = v.videoHeight;
        if (!isFinite(dur) || dur <= 0 || !vw || !vh) return fallback('no-metadata');
        v._dur = dur;
        if (dur > MAX_SECONDS + 0.5) { cleanup(); return reject(new Error('Highlights can be up to ' + MAX_SECONDS + ' seconds. Yours is ' + Math.round(dur) + ' seconds. Please trim it a little.')); }
        var type = pickType();
        if (!type || !HTMLCanvasElement.prototype.captureStream) return fallback('no-recorder');
        var AC = window.AudioContext || window.webkitAudioContext;
        // scale so the short side is at most 720 px, even numbers
        var sc = Math.min(1, 720 / Math.min(vw, vh)), cw = Math.max(2, Math.round(vw * sc / 2) * 2), ch = Math.max(2, Math.round(vh * sc / 2) * 2);
        var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
        var g = cv.getContext('2d', { alpha: false });
        var stream;
        try { stream = cv.captureStream(30); } catch (e) { return fallback('no-capture'); }
        try {
          if (AC) {
            actx = new AC();
            if (actx.resume) actx.resume();
            var src = actx.createMediaElementSource(v), dest = actx.createMediaStreamDestination();
            src.connect(dest);                      // sound goes to the recorder only, so the member hears nothing while it works
            dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
          }
        } catch (e) { /* no sound track: clip is still recorded */ }

        var audioBps = 64000, vbps = Math.round(Math.max(700000, Math.min(2200000, TARGET_BYTES * 8 / dur - audioBps)));
        try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: vbps, audioBitsPerSecond: audioBps }); }
        catch (e) { try { rec = new MediaRecorder(stream, { mimeType: type }); } catch (e2) { return fallback('recorder-failed'); } }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onerror = function () { fallback('recorder-error'); };
        rec.onstop = function () {
          if (done || aborted) return;
          var out = new Blob(chunks, { type: type.split(';')[0] });
          cleanup();
          if (!out.size) return fallback('empty-output');
          // never make it worse: if the result is not smaller and the original already fits, keep the original
          if (out.size >= file.size && file.size <= MAX_UPLOAD) return resolve({ blob: file, type: file.type || 'video/mp4', ext: /webm/.test(file.type) ? 'webm' : 'mp4', duration: dur, converted: false, note: 'already-small' });
          if (out.size > MAX_UPLOAD) return reject(new Error('Could not make this video small enough. Please pick a shorter clip.'));
          resolve({ blob: out, type: out.type, ext: extOf(type), duration: dur, converted: true, from: file.size });
        };

        function draw() {
          if (done) return;
          if (v.readyState >= 2) { try { g.drawImage(v, 0, 0, cw, ch); } catch (e) {} }
          onProgress(Math.min(0.99, v.currentTime / dur));
          if (v.currentTime !== lastT) { lastT = v.currentTime; lastMove = Date.now(); }
          raf = requestAnimationFrame(draw);
        }
        v.onended = function () { onProgress(1); setTimeout(function () { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { fallback('stop-failed'); } }, 250); };
        // if the picture freezes for 12 s (screen locked, tab hidden) stop and tell the member
        watchdog = setInterval(function () {
          if (done) return;
          if (Date.now() - lastMove > 12000) { aborted = true; try { rec.stop(); } catch (e) {} fallback('stalled'); }
        }, 2000);

        g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
        rec.start(500);
        var p = v.play();
        if (p && p.then) p.then(function () { draw(); }, function () { aborted = true; try { rec.stop(); } catch (e) {} fallback('play-blocked'); });
        else draw();
      };
    });
  }

  window.HolixMedia = { resizeImage: resizeImage, shrinkVideo: shrinkVideo, videoUrl: videoUrl, avatarOk: avatarOk, mb: mb, MAX_SECONDS: MAX_SECONDS, MAX_UPLOAD: MAX_UPLOAD };
})();
