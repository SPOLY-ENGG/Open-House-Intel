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

  // ---- Sending: entries are kept on the device first, then sent until the sheet confirms them.
  var sending = false, lastError = '';
  function pending() { return get(K.entries, []).filter(function (e) { return !e.sent; }); }
  function flush() {
    if (TRIAL || sending) return;
    var me = get(K.me), e = pending()[0];
    if (!me || !e) { lastError = ''; note(); return; }
    sending = true; note();
    var again = false;
    api({ action: 'submit', entry: e }).then(function (r) {
      if (!r.ok) { lastError = r.error || 'Not saved.'; return; }
      lastError = ''; again = true;
      var all = get(K.entries, []);
      all.forEach(function (x) { if (x.id === e.id && x.rev === e.rev) x.sent = true; });
      set(K.entries, all);
      if (location.hash === '#mine') mine();
    }, function () { lastError = 'No connection.'; }).finally(function () {
      sending = false; note();
      if (again) flush();
    });
  }
  var flashTimer;
  function note(msg) {
    var n = pending().length;
    if (msg) { clearTimeout(flashTimer); flashTimer = setTimeout(function () { flashTimer = 0; note(); }, 3500); }
    else if (flashTimer && !lastError) return;
    banner.className = 'banner' + (msg ? ' good' : lastError && n ? ' bad' : '');
    banner.textContent = msg || (TRIAL ? 'Trial: entries stay on this device.'
      : n && lastError ? lastError + ' ' + n + ' waiting on this device.'
      : n ? 'Sending ' + n + '…' : '');
    banner.hidden = !banner.textContent;
  }

  // ---- Pages
  function home() {
    var me = get(K.me);
    if (!me) return setup();
    var poly = get(K.poly, ''), dk = K.draft + 'all', a = get(dk, {});
    app.innerHTML = '<p class="who">' + esc(me.name) + ' · ' + esc(me.role) + ' <button class="link" id="chg">Change</button></p>' +
      '<h1>Which poly are you at?</h1><div class="polys section" id="polys">' + D.polys.map(function (p) {
        return '<button class="poly" data-p="' + p.id + '" aria-pressed="' + (p.id === poly) + '"><b>' + p.id + '</b><span>' + p.name + '</span></button>';
      }).join('') + '</div><p class="err" id="noPoly" role="alert" hidden>Pick a poly first.</p>' +
      '<div class="jump">' + D.cats.map(function (c) { return '<button class="t' + c.tint + '" data-j="' + c.id + '"><i aria-hidden="true">' + c.icon + '</i>' + c.short + '</button>'; }).join('') + '</div>' +
      '<form id="f" novalidate>' + D.cats.map(function (c) {
        return '<section id="s-' + c.id + '"><div class="formhead t' + c.tint + '"><h2>' + c.icon + ' ' + c.label + '</h2></div>' + fields(c, a[c.id] || {}) + '</section>';
      }).join('') + '<datalist id="courses"></datalist><div class="savebar"><button class="btn wide">Save</button></div></form>';
    var f = document.getElementById('f');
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
      D.cats.forEach(function (c) { var x = read(f, c); if (c.fields.some(function (q) { return x[q.k].length; })) done.push([c, x]); });
      if (!done.length) { need(f, D.cats[0], 'Answer at least one category.'); return; }
      var miss = done.find(function (d) { return !d[1].subject; });
      if (miss) { need(f, miss[0], 'Fill this in too.'); return; }
      if (!f.checkValidity()) { f.reportValidity(); return; }
      var now = new Date().toISOString();
      store(get(K.entries, []).concat(done.map(function (d) {
        return { id: uid(), rev: now, at: now, name: me.name, role: me.role, poly: poly, cat: d[0].id, answers: d[1], sent: false };
      })));
      del(dk); home(); window.scrollTo(0, 0);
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
  function fields(c, a) { return c.fields.map(function (f) { return field(f, a[f.k], c.id + '-' + f.k); }).join(''); }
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
    courses(old.poly);
    f.oninput = function (ev) { ev.target.setCustomValidity(''); set(dk, read(f, c)); };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var ans = read(f, c);
      if (!ans.subject) { need(f, c, 'Fill this in too.'); return; }
      if (!f.checkValidity()) { f.reportValidity(); return; }
      store(get(K.entries, []).map(function (x) { return x.id === old.id ? Object.assign({}, x, { rev: new Date().toISOString(), answers: ans, sent: false }) : x; }));
      del(dk); location.hash = '#mine'; note('Saved ✓'); flush();
    };
  }

  function card(e, extra) {
    var c = cat(e.cat);
    return '<details class="entry"><summary><b>' + esc(e.poly) + ' · ' + esc(e.answers.subject) + '</b> ' + (extra ? extra.tag : '') +
      '<small>' + c.icon + ' ' + c.label + ' · ' + (extra ? '' : esc(e.name) + ' · ') + esc(e.atText || when(e.at)) + '</small></summary><dl>' +
      c.fields.slice(1).map(function (f) { var v = show(e.answers[f.k]); return v ? '<dt>' + esc(f.q) + '</dt><dd>' + esc(v) + (f.type === 'rate' ? ' / 5' : '') + '</dd>' : ''; }).join('') +
      '</dl>' + (extra ? '<div class="acts"><a class="pill" href="#edit-' + esc(e.id) + '">Edit</a></div>' : '') + '</details>';
  }
  function mine() {
    var all = get(K.entries, []).slice().reverse();
    app.innerHTML = '<div class="row section"><h1>My entries</h1>' + (!TRIAL && pending().length ? '<button class="btn alt" id="again">Send now</button>' : '') + '</div>' +
      (all.length ? all.map(function (e) { return card(e, { tag: TRIAL ? '' : e.sent ? '<span class="tag">Sent</span>' : '<span class="tag wait">Waiting</span>' }); }).join('') : '<p>No entries yet.</p>');
    var b = document.getElementById('again'); if (b) b.onclick = flush;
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
    function draw() { var r = rows(); document.getElementById('list').innerHTML = r.length ? r.map(function (e) { return card(e); }).join('') : '<p>No entries.</p>'; }
    fp.onchange = fc.onchange = draw; draw();
    var rl = document.getElementById('rl'); if (rl) rl.onclick = load;
    var dl = document.getElementById('csv'); if (dl) dl.onclick = function () { csv(rows()); };
  }
  function csv(rows) {
    var heads = [], seen = {};
    D.cats.forEach(function (c) { c.fields.forEach(function (f) { if (!seen[f.k]) { seen[f.k] = 1; heads.push([f.k, f.k === 'subject' ? 'Diploma / school / title' : f.q]); } }); });
    function cell(v) { v = String(show(v) === undefined ? '' : show(v)); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
    var out = [['Time', 'Name', 'Role', 'Poly', 'Category'].concat(heads.map(function (h) { return h[1]; })).map(cell).join(',')].concat(rows.map(function (e) {
      return [e.atText || when(e.at), e.name, e.role, e.poly, cat(e.cat).label].concat(heads.map(function (h) { return e.answers[h[0]]; })).map(cell).join(',');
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
  window.addEventListener('online', flush);
  setInterval(function () { if (pending().length) flush(); }, 60000);
  note(); route(); flush();
})();
