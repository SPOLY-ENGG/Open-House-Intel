/**
 * Saves Open House Intel entries into the Google Sheet this script belongs to.
 *
 * Set up, or update to this version:
 *   1. In your private Google Sheet: Extensions > Apps Script > replace everything with this file.
 *   2. Type your own staff code below. Do it here only, never in the GitHub copy.
 *   3. Pick `setUp` in the toolbar, press Run and allow access. This finds the photo folder beside the Sheet.
 *   4. First time: Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone,
 *      then put its URL (ends in /exec) into `writeUrl` in data-form.js.
 *      Later: Deploy > Manage deployments > edit > New version > Deploy (keeps the same URL).
 * Each category gets its own tab, created on its first entry.
 */
var STAFF_CODE = '';  // people who may read all results
var PHOTO_FOLDER = 'Acad Schools Intel Gathering at Polytechnic Open Houses 2027 (File responses)';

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
var MAX_PHOTOS = 10, MAX_PHOTO_CHARS = 3000000; // per entry; size of one photo as sent
var NUMERIC = { infoShown: 1, infoSpoken: 1, groupSize: 1, crowd: 1, interest: 1 };

function doGet() { return reply({ ok: true, message: 'Open House Intel is running.' }); }

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents), code = String(b.code || '');
    if (!STAFF_CODE && b.action === 'list') return reply({ ok: false, error: 'The staff code is not set in the script.' });
    if (b.action === 'list') return code === STAFF_CODE ? list() : reply({ ok: false, error: 'Wrong staff code.' });
    if (b.action === 'submit') return submit(b.entry);
    if (b.action === 'photo') return addPhoto(b);
    if (b.action === 'getPhoto') return STAFF_CODE && code === STAFF_CODE ? getPhoto(b.id) : reply({ ok: false, error: 'Wrong staff code.' });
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

// Run this once from the editor: it asks for Drive access and finds the photo folder.
function setUp() {
  if (!SpreadsheetApp.getActiveSpreadsheet()) throw new Error('Wrong project. Open the Google Sheet, then Extensions > Apps Script.');
  Logger.log('Photos go to: ' + folder().getName());
}

// The photo folder sits beside the Sheet in Drive. It is made there if it is missing.
function folder() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('PHOTO_FOLDER');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* deleted: look again */ } }
  var up = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
  var home = up.hasNext() ? up.next() : DriveApp.getRootFolder(), found = home.getFoldersByName(PHOTO_FOLDER);
  var dir = found.hasNext() ? found.next() : home.createFolder(PHOTO_FOLDER);
  props.setProperty('PHOTO_FOLDER', dir.getId());
  return dir;
}

// Saves one JPEG for an entry that is already in the sheet, and puts its link in the Photos column.
function addPhoto(b) {
  if (!Object.prototype.hasOwnProperty.call(TABS, b.cat) || !/^[\w-]{8,60}$/.test(String(b.id)) || typeof b.data !== 'string') return reply({ ok: false, error: 'Photo is not valid.' });
  if (b.data.length > MAX_PHOTO_CHARS) return reply({ ok: false, error: 'Photo is too large.' });
  var bytes = Utilities.base64Decode(b.data);
  if ((bytes[0] & 255) !== 255 || (bytes[1] & 255) !== 216) return reply({ ok: false, error: 'Photo is not a JPEG.' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABS[b.cat]), idCol = BASE.length + FIELDS[b.cat].length + 1, row = 0;
    if (sh && sh.getLastRow() > 1) sh.getRange(2, idCol, sh.getLastRow() - 1, 1).getValues().forEach(function (r, i) { if (String(r[0]) === String(b.entryId)) row = i + 2; });
    if (!row) return reply({ ok: false, error: 'Entry not found for this photo.' });
    var cell = sh.getRange(row, idCol + 1), links = String(cell.getValue()).split('\n').filter(String);
    var base = sh.getRange(row, 1, 1, BASE.length).getDisplayValues()[0], dir = folder();
    var name = base[3] + ' ' + TABS[b.cat] + ' ' + base[0].slice(0, 10) + ' ' + b.id + '.jpg';
    var same = dir.getFilesByName(name), file; // already saved, but the phone missed the reply
    if (same.hasNext()) file = same.next();
    else {
      if (links.length >= MAX_PHOTOS) return reply({ ok: false, error: 'This entry already has ' + MAX_PHOTOS + ' photos.' });
      file = dir.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
    }
    var link = 'https://drive.google.com/file/d/' + file.getId() + '/view';
    if (links.indexOf(link) < 0) cell.setValue(links.concat(link).join('\n'));
    sh.getRange(1, idCol + 1).setValue('Photos').setFontWeight('bold');
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return reply({ ok: true });
}

// Hands one photo to the Results page. Only files in the photo folder can be read.
function getPhoto(id) {
  var file = DriveApp.getFileById(String(id)), up = file.getParents(), dir = folder().getId(), inside = false;
  while (up.hasNext()) if (up.next().getId() === dir) inside = true;
  if (!inside) return reply({ ok: false, error: 'Photo not found.' });
  return reply({ ok: true, data: Utilities.base64Encode(file.getBlob().getBytes()) });
}

function list() {
  var out = [], book = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (c) {
    var sh = book.getSheetByName(TABS[c]);
    if (!sh || sh.getLastRow() < 2) return;
    var f = FIELDS[c], n = BASE.length;
    sh.getRange(2, 1, sh.getLastRow() - 1, n + f.length + 2).getDisplayValues().forEach(function (r) {
      if (!r[n + f.length]) return;
      var a = {};
      f.forEach(function (q, i) { a[q[0]] = r[n + i].trim(); });
      out.push({ id: r[n + f.length], at: r[0], atText: r[0], name: r[1], role: r[2], poly: r[3], cat: c, answers: a, photos: (String(r[n + f.length + 1]).match(/\/d\/[\w-]+/g) || []).map(function (u) { return u.slice(3); }) });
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
