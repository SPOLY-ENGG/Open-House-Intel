/**
 * Saves Open House Intel entries into the Google Sheet this script belongs to.
 *
 * Set up once:
 *   1. Create a Google Sheet and keep it private. Extensions > Apps Script > paste this file.
 *   2. Type your own two codes below. Do it here only, never in the GitHub copy.
 *   3. Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone > Deploy.
 *   4. Put the web app URL (ends in /exec) into `writeUrl` in data-form.js.
 * Each category gets its own tab, created on its first entry.
 */
var TEAM_CODE = '';   // everyone who submits
var STAFF_CODE = '';  // people who may read all results

var TABS = { booth: 'Booth', tour: 'Tour', talk: 'Talk', unique: 'Unique', diff: 'Differentiator' };
var POLYS = ['NP', 'NYP', 'RP', 'TP'];
var BASE = ['Time', 'Name', 'Role', 'Poly'];
var FIELDS = {
  booth: [['subject', 'Diploma / school'], ['infoShown', 'Info shown (1-5)'], ['infoSpoken', 'Info after speaking (1-5)'], ['understand', 'Helped understand course'], ['infoTypes', 'Info shared'], ['infoDetails', 'Details of info shared'], ['experience', 'Booth experience']],
  tour: [['subject', 'Tour / school'], ['frequency', 'Tour frequency'], ['groupSize', 'Group size'], ['activities', 'Tour activities'], ['interest', 'Interest / engagement (1-5)']],
  talk: [['subject', 'Talk / workshop'], ['infoDetails', 'Info shared'], ['crowd', 'Crowd size (estimate)'], ['interest', 'Interest / engagement (1-5)']],
  unique: [['subject', 'Activity'], ['activities', 'Took part in'], ['infoDetails', 'Info shared'], ['interest', 'Interest / engagement (1-5)']],
  diff: [['subject', 'Diploma / school'], ['spokeTo', 'Asked'], ['difference', 'Different from other polys / SP'], ['usp', 'Unique selling points']]
};
var NUMERIC = { infoShown: 1, infoSpoken: 1, groupSize: 1, crowd: 1, interest: 1 };

function doGet() { return reply({ ok: true, message: 'Open House Intel is running.' }); }

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents), code = String(b.code || '');
    if (!TEAM_CODE || !STAFF_CODE) return reply({ ok: false, error: 'Codes are not set in the script.' });
    if (b.action === 'list') return code === STAFF_CODE ? list() : reply({ ok: false, error: 'Wrong staff code.' });
    if (code !== TEAM_CODE && code !== STAFF_CODE) return reply({ ok: false, error: 'Wrong team code.' });
    if (b.action === 'check') return reply({ ok: true });
    if (b.action === 'submit') return submit(b.entry);
    return reply({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

// Adds the entry, or replaces the row when the same entry is sent again or edited.
function submit(x) {
  var at = new Date(x && x.at);
  if (!x || !Object.prototype.hasOwnProperty.call(TABS, x.cat) || POLYS.indexOf(x.poly) < 0 || !/^[\w-]{8,60}$/.test(String(x.id)) || isNaN(at)) return reply({ ok: false, error: 'Entry is not valid.' });
  var a = x.answers || {}, fields = FIELDS[x.cat];
  var row = [Utilities.formatDate(at, 'Asia/Singapore', 'yyyy-MM-dd HH:mm'), clean(x.name), clean(x.role), x.poly]
    .concat(fields.map(function (f) { return NUMERIC[f[0]] ? number(a[f[0]]) : clean(a[f[0]]); }), [String(x.id)]);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = tab(x.cat), last = sh.getLastRow(), at1 = last + 1;
    if (last > 1) {
      var ids = sh.getRange(2, row.length, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(x.id)) { at1 = i + 2; break; }
    }
    if (at1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 200);
    var range = sh.getRange(at1, 1, 1, row.length);
    range.setNumberFormats([formats(x.cat)]); // plain text, so "1/2" or "0900" is not turned into a date or number
    range.setValues([row]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return reply({ ok: true });
}

function list() {
  var out = [], book = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (c) {
    var sh = book.getSheetByName(TABS[c]);
    if (!sh || sh.getLastRow() < 2) return;
    var f = FIELDS[c], n = BASE.length;
    sh.getRange(2, 1, sh.getLastRow() - 1, n + f.length + 1).getDisplayValues().forEach(function (r) {
      if (!r[n + f.length]) return;
      var a = {};
      f.forEach(function (q, i) { a[q[0]] = r[n + i].trim(); });
      out.push({ id: r[n + f.length], at: r[0], atText: r[0], name: r[1], role: r[2], poly: r[3], cat: c, answers: a });
    });
  });
  return reply({ ok: true, entries: out });
}

function tab(c) {
  var book = SpreadsheetApp.getActiveSpreadsheet(), sh = book.getSheetByName(TABS[c]);
  if (sh) return sh;
  sh = book.insertSheet(TABS[c]);
  var heads = BASE.concat(FIELDS[c].map(function (f) { return f[1]; }), ['Entry ID']);
  sh.getRange(1, 1, 1, heads.length).setValues([heads]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}
function formats(c) { return ['@', '@', '@', '@'].concat(FIELDS[c].map(function (f) { return NUMERIC[f[0]] ? '0' : '@'; }), ['@']); }
function number(v) { var n = Number(v); return v === '' || v === undefined || v === null || !isFinite(n) || n < 0 ? '' : Math.round(n); }
// A leading space stops text that starts with "=" from running as a formula.
function clean(v) {
  var s = (Array.isArray(v) ? v.join(', ') : String(v === undefined || v === null ? '' : v)).trim().slice(0, 3000);
  return s.charAt(0) === '=' ? ' ' + s : s;
}
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
