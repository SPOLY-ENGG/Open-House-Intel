(function () {
  'use strict';
  var D = window.INTEL, TRIAL = !D.writeUrl;
  var app = document.getElementById('app'), banner = document.getElementById('banner');
  var K = { me: 'intel.me.v1', poly: 'intel.poly.v1', entries: 'intel.entries.v1', draft: 'intel.draft.v2.' };

  // Storage falls back to memory when the browser blocks localStorage.
  var mem = {};
  function get(k, d) { try { var v = localStorage.getItem(k); return v === null ? (k in mem ? mem[k] : d) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : d; } }
  function set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* blocked */ } }

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function cat(id) { return D.cats.find(function (c) { return c.id === id; }); }
  function uid() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
  function when(iso) { return new Date(iso).toLocaleString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function show(v) { return Array.isArray(v) ? v.join(', ') : v; }

  function api(body) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 25000);
    return fetch(D.writeUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: ctl.signal })
      .then(function (r) { return r.json(); })
      .finally(function () { clearTimeout(t); });
  }

  // ---- Photos: shrunk to JPEG and kept in IndexedDB (localStorage is too small) until Google Drive has them.
  var MAX_PHOTOS = 10, MAX_MB = 100, ram = {}, dbp;
  function db() {
    return dbp || (dbp = new Promise(function (ok, no) {
      var r = indexedDB.open('intel', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('photos'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    }));
  }
  function idb(mode, fn) {
    return db().then(function (d) { return new Promise(function (ok, no) {
      var t = d.transaction('photos', mode), r = fn(t.objectStore('photos'));
      t.oncomplete = function () { ok(r.result); }; t.onerror = t.onabort = function () { no(t.error); };
    }); });
  }
  function putPhoto(id, data) { ram[id] = data; return idb('readwrite', function (o) { return o.put(data, id); }).catch(function () { /* memory only */ }); }
  function getPhoto(id) { return ram[id] ? Promise.resolve(ram[id]) : idb('readonly', function (o) { return o.get(id); }).catch(function () { return undefined; }); }
  function dropPhoto(id) { delete ram[id]; return idb('readwrite', function (o) { return o.delete(id); }).catch(function () { /* blocked */ }); }
  function tidyPhotos() {
    var keep = {}, d = get(K.draft + 'photos', {});
    Object.keys(d).forEach(function (c) { d[c].forEach(function (p) { keep[p.id] = 1; }); });
    get(K.entries, []).forEach(function (e) { (e.photos || []).forEach(function (p) { if (!p.sent) keep[p.id] = 1; }); });
    idb('readonly', function (o) { return o.getAllKeys(); }).then(function (ks) { ks.forEach(function (k) { if (!keep[k]) dropPhoto(k); }); }).catch(function () { /* blocked */ });
  }
  function shrink(file) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        var out = c.toDataURL('image/jpeg', 0.75); c.width = c.height = 0; // frees memory on phones
        if (out.length > 1000) ok(out); else no(new Error('unreadable'));
      };
      im.onerror = function () { URL.revokeObjectURL(u); no(new Error('unreadable')); };
      im.src = u;
    });
  }
  // Photo picker inside a form. `list` is changed in place; `changed` runs after each change.
  function picker(box, list, changed) {
    var form = box.closest('form'), btn = form.querySelector('button.btn');
    function draw(msg) {
      box.innerHTML = list.map(function (p, i) { return p.sent ? '<span class="tag">Photo ' + (i + 1) + ' sent</span>' : '<span class="ph"><img alt="Photo ' + (i + 1) + '" data-id="' + esc(p.id) + '"><button type="button" data-x="' + esc(p.id) + '" aria-label="Remove photo ' + (i + 1) + '">✕</button></span>'; }).join('') +
        (list.length < MAX_PHOTOS ? '<label class="addph">📷 Add photo<input type="file" accept="image/*" multiple></label>' : '') + (msg ? '<p class="err" role="alert">' + msg + '</p>' : '');
      thumbs(box);
      box.querySelectorAll('[data-x]').forEach(function (b) {
        b.onclick = function () { var i = list.findIndex(function (p) { return p.id === b.dataset.x; }); dropPhoto(b.dataset.x); list.splice(i, 1); changed(list); draw(); };
      });
      var inp = box.querySelector('input');
      if (inp) inp.onchange = function () {
        var files = [].slice.call(inp.files), room = MAX_PHOTOS - list.length, bad = 0, big = 0;
        inp.parentNode.firstChild.textContent = 'Adding…';
        inp.disabled = true; form.dataset.busy = +(form.dataset.busy || 0) + 1; btn.disabled = true;
        files.slice(0, room).reduce(function (chain, f) {
          if (f.size > MAX_MB * 1048576) { big++; return chain; }
          return chain.then(function () { return shrink(f); }).then(function (data) {
            var id = uid(); return putPhoto(id, data).then(function () { list.push({ id: id, sent: false }); });
          }).catch(function () { bad++; });
        }, Promise.resolve()).then(function () {
          form.dataset.busy -= 1; btn.disabled = +form.dataset.busy > 0;
          changed(list); draw(big ? 'Photos can be up to ' + MAX_MB + ' MB each.' : bad ? 'That photo could not be read. Try a JPG or a screenshot.' : files.length > room ? 'Up to ' + MAX_PHOTOS + ' photos each.' : '');
        });
      };
    }
    draw();
  }
  function thumbs(root) {
    root.querySelectorAll('img[data-id]').forEach(function (im) { getPhoto(im.dataset.id).then(function (d) { if (d) im.src = d; }); });
  }

  // ---- Sending: entries are kept on the device first, then sent until the sheet confirms them.
  var sending = false, lastError = '';
  function pending() { return get(K.entries, []).filter(function (e) { return !e.sent; }); }
  function waitingPhotos() {
    var out = [];
    get(K.entries, []).forEach(function (e) { (e.photos || []).forEach(function (p) { if (!p.sent) out.push({ entry: e, id: p.id }); }); });
    return out;
  }
  function update(id, fn) { var all = get(K.entries, []); all.forEach(function (x) { if (x.id === id) fn(x); }); set(K.entries, all); }
  var holdPhotos = false; // set when the script refuses a photo, so it is not re-sent every minute
  function flush(force) {
    if (TRIAL || sending) return;
    if (force === true) holdPhotos = false;
    if (!get(K.me)) return;
    var e = pending()[0], p = !e && !holdPhotos && waitingPhotos()[0];
    if (!e && !p) { if (!holdPhotos) lastError = ''; note(); return; }
    sending = true; note();
    var again = false, job;
    if (e) job = api({ action: 'submit', entry: e }).then(function (r) {
      if (!r.ok) { lastError = r.error || 'Not saved.'; return; }
      again = true;
      update(e.id, function (x) { if (x.rev === e.rev) x.sent = true; });
    });
    else job = getPhoto(p.id).then(function (data) {
      if (!data) { again = true; update(p.entry.id, function (x) { x.photos = x.photos.filter(function (q) { return q.id !== p.id; }); }); return; }
      return api({ action: 'photo', id: p.id, entryId: p.entry.id, cat: p.entry.cat, data: data.split(',')[1] }).then(function (r) {
        if (!r.ok) { holdPhotos = true; lastError = r.error === 'Unknown action.' ? 'Photos need the script update.' : r.error || 'Photo not saved.'; return; }
        again = true;
        update(p.entry.id, function (x) { x.photos.forEach(function (q) { if (q.id === p.id) q.sent = true; }); });
        dropPhoto(p.id);
      });
    });
    job.catch(function () { lastError = 'No connection.'; }).finally(function () {
      sending = false;
      if (again) lastError = '';
      note();
      if (location.hash === '#mine') mine();
      if (again) flush();
    });
  }
  var flashTimer;
  function note(msg) {
    var n = pending().length, m = waitingPhotos().length, all = n + m;
    var what = [n ? n + (n > 1 ? ' entries' : ' entry') : '', m ? m + (m > 1 ? ' photos' : ' photo') : ''].filter(Boolean).join(', ');
    if (msg) { clearTimeout(flashTimer); flashTimer = setTimeout(function () { flashTimer = 0; note(); }, 3500); }
    else if (flashTimer && !lastError) return;
    banner.className = 'banner' + (msg ? ' good' : lastError && all ? ' bad' : '');
    banner.textContent = msg || (TRIAL ? 'Trial: entries stay on this device.'
      : all && lastError ? lastError + ' ' + what + ' waiting on this device.'
      : all ? 'Sending ' + what + '…' : '');
    banner.hidden = !banner.textContent;
  }

  // ---- Pages
  function home() {
    var me = get(K.me);
    if (!me) return setup();
    var poly = get(K.poly, ''), dk = K.draft + 'all', a = get(dk, {}), pk = K.draft + 'photos', pics = get(pk, {});
    app.innerHTML = '<p class="who">' + esc(me.name) + ' · ' + esc(me.role) + ' <button class="link" id="chg">Change</button></p>' +
      '<h1>Which poly are you at?</h1><div class="polys section" id="polys">' + D.polys.map(function (p) {
        return '<button class="poly" data-p="' + p.id + '" aria-pressed="' + (p.id === poly) + '"><b>' + p.id + '</b><span>' + p.name + '</span></button>';
      }).join('') + '</div><p class="err" id="noPoly" role="alert" hidden>Pick a poly first.</p>' +
      '<div class="jump">' + D.cats.map(function (c) { return '<button class="t' + c.tint + '" data-j="' + c.id + '"><i aria-hidden="true">' + c.icon + '</i>' + c.short + '</button>'; }).join('') + '</div>' +
      '<form id="f" novalidate>' + D.cats.map(function (c) {
        return '<section id="s-' + c.id + '"><div class="formhead t' + c.tint + '"><h2>' + c.icon + ' ' + c.label + '</h2></div>' + fields(c, a[c.id] || {}) + '</section>';
      }).join('') + '<datalist id="courses"></datalist><div class="savebar"><button class="btn wide">Save</button></div></form>';
    var f = document.getElementById('f');
    D.cats.forEach(function (c) { pics[c.id] = pics[c.id] || []; picker(document.getElementById('ph-' + c.id), pics[c.id], function () { set(pk, pics); }); });
    courses(poly);
    app.querySelectorAll('.poly').forEach(function (b) {
      b.onclick = function () {
        poly = b.dataset.p; set(K.poly, poly); courses(poly);
        document.getElementById('noPoly').hidden = true;
        app.querySelectorAll('.poly').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      };
    });
    app.querySelectorAll('[data-j]').forEach(function (b) { b.onclick = function () { document.getElementById('s-' + b.dataset.j).scrollIntoView(); }; });
    document.getElementById('chg').onclick = setup;
    f.oninput = function (ev) {
      if (ev.target.setCustomValidity) ev.target.setCustomValidity('');
      var d = {}; D.cats.forEach(function (c) { d[c.id] = read(f, c); }); set(dk, d);
    };
    // Each category with an answer becomes its own entry; untouched ones are skipped.
    f.onsubmit = function (ev) {
      ev.preventDefault();
      if (!poly) { document.getElementById('noPoly').hidden = false; document.getElementById('polys').scrollIntoView({ block: 'center' }); return; }
      var done = [];
      D.cats.forEach(function (c) { var x = read(f, c); if (c.fields.some(function (q) { return x[q.k].length; }) || pics[c.id].length) done.push([c, x]); });
      if (!done.length) { need(f, D.cats[0], 'Answer at least one category.'); return; }
      var miss = done.find(function (d) { return !d[1].subject; });
      if (miss) { need(f, miss[0], 'Fill this in too.'); return; }
      if (!f.checkValidity()) { f.reportValidity(); return; }
      var now = new Date().toISOString();
      store(get(K.entries, []).concat(done.map(function (d) {
        return { id: uid(), rev: now, at: now, name: me.name, role: me.role, poly: poly, cat: d[0].id, answers: d[1], photos: pics[d[0].id], sent: false };
      })));
      del(dk); del(pk); home(); window.scrollTo(0, 0);
      note('Saved: ' + done.map(function (d) { return d[0].short; }).join(', ') + ' ✓'); flush();
    };
  }
  function need(f, c, msg) {
    var x = f.elements[c.id + '-subject'];
    x.setCustomValidity(msg); x.scrollIntoView({ block: 'center' }); x.reportValidity();
  }
  function courses(poly) {
    document.getElementById('courses').innerHTML = (D.courses[poly] || []).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
  }
  function store(all) {
    if (!set(K.entries, all) && TRIAL) note('This browser blocks storage. Entries are lost when you close the page.');
    lastError = '';
  }

  function setup() {
    var me = get(K.me, {});
    app.innerHTML = '<h1>Who are you?</h1><form id="f" class="section">' +
      '<fieldset><label class="lab" for="nm">Name</label><input type="text" id="nm" required maxlength="80" autocomplete="name" value="' + esc(me.name) + '"></fieldset>' +
      '<fieldset><legend>I am</legend><div class="opts">' + ['Staff', 'Student'].map(function (r) { return opt('radio', 'role', r, me.role === r, true); }).join('') + '</div></fieldset>' +
      '<button class="btn wide">Start</button></form>';
    var f = document.getElementById('f');
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var name = f.querySelector('#nm').value.trim();
      if (!name) return;
      set(K.me, { name: name, role: f.querySelector('[name=role]:checked').value });
      if (location.hash && location.hash !== '#home') location.hash = '#home'; else home();
      flush();
    };
  }

  function opt(type, name, v, on, req) {
    return '<label class="opt"><input type="' + type + '" name="' + name + '" value="' + esc(v) + '"' + (on ? ' checked' : '') + (req ? ' required' : '') + '><span>' + esc(v) + '</span></label>';
  }
  function fields(c, a) { return c.fields.map(function (f) { return field(f, a[f.k], c.id + '-' + f.k); }).join('') + '<fieldset><legend>Photos</legend><div class="photos" id="ph-' + c.id + '"></div></fieldset>'; }
  function field(f, v, n) {
    var lab = '<label class="lab" for="' + n + '">' + esc(f.q) + '</label>', at = ' id="' + n + '" name="' + n + '"';
    if (f.type === 'rate') return '<fieldset><legend>' + esc(f.q) + '</legend><div class="opts rate">' + [1, 2, 3, 4, 5].map(function (i) { return opt('radio', n, i, String(v) === String(i)); }).join('') + '</div><div class="ends"><span>' + f.ends[0] + '</span><span>' + f.ends[1] + '</span></div></fieldset>';
    if (f.type === 'one' || f.type === 'many') return '<fieldset><legend>' + esc(f.q) + '</legend><div class="opts">' + f.opts.map(function (o) { return opt(f.type === 'one' ? 'radio' : 'checkbox', n, o, [].concat(v || []).indexOf(o) >= 0); }).join('') + '</div></fieldset>';
    if (f.type === 'long') return '<fieldset>' + lab + '<textarea' + at + ' maxlength="3000">' + esc(v) + '</textarea></fieldset>';
    if (f.type === 'number') return '<fieldset>' + lab + '<input type="number" inputmode="numeric" min="0" max="99999" step="1"' + at + ' value="' + esc(v) + '"></fieldset>';
    return '<fieldset>' + lab + '<input type="text" maxlength="200"' + at + (f.hint ? ' placeholder="' + esc(f.hint) + '"' : '') + ' value="' + esc(v) + '"' + (f.type === 'course' ? ' list="courses" autocomplete="off"' : '') + '></fieldset>';
  }
  function read(form, c) {
    var a = {};
    c.fields.forEach(function (f) {
      var n = c.id + '-' + f.k, on = form.querySelectorAll('[name="' + n + '"]:checked');
      if (f.type === 'many') a[f.k] = [].map.call(on, function (x) { return x.value; });
      else if (f.type === 'rate' || f.type === 'one') a[f.k] = on[0] ? on[0].value : '';
      else a[f.k] = form.elements[n].value.trim();
    });
    return a;
  }
  function edit(old) {
    var c = cat(old.cat), dk = K.draft + old.id;
    app.innerHTML = '<a href="#mine">← Back</a><div class="formhead t' + c.tint + '"><p>' + esc(old.poly) + '</p><h1>' + c.icon + ' ' + c.label + '</h1></div>' +
      '<form id="f" novalidate>' + fields(c, get(dk, old.answers)) + '<datalist id="courses"></datalist><button class="btn wide">Save</button></form>';
    var f = document.getElementById('f');
    var pics = (old.photos || []).slice();
    picker(document.getElementById('ph-' + c.id), pics, function () {});
    courses(old.poly);
    f.oninput = function (ev) { ev.target.setCustomValidity(''); set(dk, read(f, c)); };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var ans = read(f, c);
      if (!ans.subject) { need(f, c, 'Fill this in too.'); return; }
      if (!f.checkValidity()) { f.reportValidity(); return; }
      store(get(K.entries, []).map(function (x) { return x.id === old.id ? Object.assign({}, x, { rev: new Date().toISOString(), answers: ans, photos: pics, sent: false }) : x; }));
      del(dk); location.hash = '#mine'; note('Saved ✓'); flush();
    };
  }

  function card(e, extra) {
    var c = cat(e.cat);
    return '<details class="entry"><summary><b>' + esc(e.poly) + ' · ' + esc(e.answers.subject) + '</b> ' + (extra ? extra.tag : '') +
      '<small>' + c.icon + ' ' + c.label + ' · ' + (extra ? '' : esc(e.name) + ' · ') + esc(e.atText || when(e.at)) + '</small></summary><dl>' +
      c.fields.slice(1).map(function (f) { var v = show(e.answers[f.k]); return v ? '<dt>' + esc(f.q) + '</dt><dd>' + esc(v) + (f.type === 'rate' ? ' / 5' : '') + '</dd>' : ''; }).join('') +
      '</dl>' + pictures(e) + (extra ? '<div class="acts"><a class="pill" href="#edit-' + esc(e.id) + '">Edit</a></div>' : '') + '</details>';
  }
  function pictures(e) {
    if (!(e.photos || []).length) return '';
    return '<div class="photos acts">' + e.photos.map(function (p, i) {
      return typeof p === 'string' ? '<button class="btn alt" data-view="' + esc(p) + '">📷 Photo ' + (i + 1) + '</button>'
        : p.sent ? '<span class="tag">Photo ' + (i + 1) + ' sent</span>' : '<span class="ph"><img alt="Photo ' + (i + 1) + '" data-id="' + esc(p.id) + '"></span>';
    }).join('') + '</div>';
  }
  // Results photos stay private in Google Drive: the script hands them over for the staff code.
  app.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-view]'); if (!b) return;
    b.disabled = true; b.textContent = 'Loading…';
    function fail(m) { b.disabled = false; b.textContent = m + ' Try again'; }
    api({ action: 'getPhoto', code: staffCode, id: b.dataset.view }).then(function (r) {
      if (!r.ok) return fail(r.error);
      var im = new Image(); im.className = 'full'; im.alt = 'Photo'; im.src = 'data:image/jpeg;base64,' + r.data; b.replaceWith(im);
    }, function () { fail('No connection.'); });
  });
  function mine() {
    var all = get(K.entries, []).slice().reverse();
    app.innerHTML = '<div class="row section"><h1>My entries</h1>' + (!TRIAL && pending().length + waitingPhotos().length ? '<button class="btn alt" id="again">Send now</button>' : '') + '</div>' +
      (all.length ? all.map(function (e) { return card(e, { tag: TRIAL ? '' : e.sent && !(e.photos || []).some(function (p) { return !p.sent; }) ? '<span class="tag">Sent</span>' : e.sent ? '<span class="tag wait">Photo waiting</span>' : '<span class="tag wait">Waiting</span>' }); }).join('') : '<p>No entries yet.</p>');
    var b = document.getElementById('again'); if (b) b.onclick = function () { flush(true); };
    thumbs(app);
  }

  // Results: staff code is kept in memory only, so it is asked for again after a reload.
  var staffCode = '';
  function results() {
    if (TRIAL) return board(get(K.entries, []));
    if (staffCode) return load();
    app.innerHTML = '<h1 class="section">Results</h1><form id="f"><fieldset><label class="lab" for="sc">Staff code</label><input type="password" id="sc" required autocomplete="off"></fieldset><p class="err" role="alert" hidden></p><button class="btn wide">Open</button></form>';
    document.getElementById('f').onsubmit = function (ev) { ev.preventDefault(); staffCode = document.getElementById('sc').value.trim(); load(); };
  }
  function load() {
    var b = app.querySelector('.btn'); if (b) b.disabled = true; else app.innerHTML = '<p>Loading…</p>';
    function fail(m) { staffCode = ''; results(); var e = app.querySelector('.err'); e.textContent = m; e.hidden = false; }
    api({ action: 'list', code: staffCode }).then(function (r) {
      if (location.hash !== '#results') return;
      if (r.ok) board(r.entries); else fail(r.error);
    }, function () { if (location.hash === '#results') fail('No connection.'); });
  }
  function board(all) {
    all = all.filter(function (e) { return cat(e.cat); }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    function count(p, c) { return all.filter(function (e) { return (!p || e.poly === p) && (!c || e.cat === c); }).length; }
    app.innerHTML = '<div class="row section"><h1>Results</h1><span>' + (TRIAL ? '' : '<button class="btn alt" id="rl">Refresh</button> ') + (TRIAL ? '' : '<button class="btn alt" id="csv">Download CSV</button>') + '</span></div>' +
      '<div class="scroll"><table><thead><tr><th scope="col">Entries</th>' + D.polys.map(function (p) { return '<th scope="col">' + p.id + '</th>'; }).join('') + '<th scope="col">All</th></tr></thead><tbody>' +
      D.cats.map(function (c) { return '<tr><th scope="row">' + c.icon + ' ' + c.label + '</th>' + D.polys.map(function (p) { return '<td>' + count(p.id, c.id) + '</td>'; }).join('') + '<td><b>' + count('', c.id) + '</b></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="filters"><select id="fp" aria-label="Poly"><option value="">All polys</option>' + D.polys.map(function (p) { return '<option>' + p.id + '</option>'; }).join('') + '</select>' +
      '<select id="fc" aria-label="Category"><option value="">All categories</option>' + D.cats.map(function (c) { return '<option value="' + c.id + '">' + c.label + '</option>'; }).join('') + '</select></div><div id="list"></div>';
    var fp = document.getElementById('fp'), fc = document.getElementById('fc');
    function rows() { return all.filter(function (e) { return (!fp.value || e.poly === fp.value) && (!fc.value || e.cat === fc.value); }); }
    function draw() { var r = rows(); document.getElementById('list').innerHTML = r.length ? r.map(function (e) { return card(e); }).join('') : '<p>No entries.</p>'; thumbs(app); }
    fp.onchange = fc.onchange = draw; draw();
    var rl = document.getElementById('rl'); if (rl) rl.onclick = load;
    var dl = document.getElementById('csv'); if (dl) dl.onclick = function () { csv(rows()); };
  }
  function csv(rows) {
    var heads = [], seen = {};
    D.cats.forEach(function (c) { c.fields.forEach(function (f) { if (!seen[f.k]) { seen[f.k] = 1; heads.push([f.k, f.k === 'subject' ? 'Diploma / school / title' : f.q]); } }); });
    function cell(v) { v = String(show(v) === undefined ? '' : show(v)); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    var out = [['Time', 'Name', 'Role', 'Poly', 'Category'].concat(heads.map(function (h) { return h[1]; }), ['Photos']).map(cell).join(',')].concat(rows.map(function (e) {
      return [e.atText || when(e.at), e.name, e.role, e.poly, cat(e.cat).label].concat(heads.map(function (h) { return e.answers[h[0]]; }), [(e.photos || []).map(function (p) { return typeof p === 'string' ? 'https://drive.google.com/file/d/' + p + '/view' : ''; }).join(' ')]).map(cell).join(',');
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + out.join('\r\n')], { type: 'text/csv' }));
    a.download = 'open-house-intel.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  function route() {
    var h = location.hash.slice(1), p = h.split('-')[0], arg = h.slice(p.length + 1);
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('on', a.dataset.nav === p || (p === 'edit' && a.dataset.nav === 'mine')); });
    if (p === 'edit') { var e = get(K.entries, []).find(function (x) { return x.id === arg; }); if (e) edit(e); else location.hash = '#mine'; }
    else if (p === 'mine') mine();
    else if (p === 'results') results();
    else home();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('online', function () { flush(true); });
  setInterval(function () { if (pending().length + waitingPhotos().length) flush(); }, 60000);
  tidyPhotos(); note(); route(); flush();
})();
