/**
 * Ridgeway Hub backend (Google Apps Script web app).
 * Deploy as: Execute as Me, Who has access: Anyone.
 * Script properties (Project Settings):
 *   HUB_CODE      the code Matt and Josh type once on each phone. Never put it in the public repo.
 *   DATA_FILE_ID  set automatically (the "Ridgeway Hub - data.json" file in Drive)
 *   FOLDER_ID     set automatically (the "Ridgeway Hub Files" folder in Drive)
 */
var DATA_NAME = 'Ridgeway Hub - data.json';
var FOLDER_NAME = 'Ridgeway Hub Files';
var COLS = ['jobs', 'items', 'floors'];
var MAX_UPLOAD = 25 * 1024 * 1024;

function props_() { return PropertiesService.getScriptProperties(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function norm_(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }

function checkCode_(c) {
  var cache = CacheService.getScriptCache();
  if (cache.get('lock')) return 'locked';
  var want = norm_(props_().getProperty('HUB_CODE'));
  if (want && norm_(c) === want) return 'ok';
  var n = Number(cache.get('bad') || 0) + 1;
  cache.put('bad', String(n), 900);
  if (n >= 8) cache.put('lock', '1', 900);
  return 'code';
}
function dataFile_() {
  var p = props_(), id = p.getProperty('DATA_FILE_ID');
  if (id) { try { return DriveApp.getFileById(id); } catch (e) {} }
  var it = DriveApp.getFilesByName(DATA_NAME);
  var f = it.hasNext() ? it.next() : DriveApp.createFile(DATA_NAME, JSON.stringify({ jobs: {}, items: {}, floors: {} }), 'application/json');
  p.setProperty('DATA_FILE_ID', f.getId());
  return f;
}
function folder_() {
  var p = props_(), id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  var f = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}
function readData_() {
  var d;
  try { d = JSON.parse(dataFile_().getBlob().getDataAsString()); } catch (e) { d = {}; }
  COLS.forEach(function (k) { if (!d[k] || typeof d[k] !== 'object') d[k] = {}; });
  return d;
}
function rev_() { return Number(props_().getProperty('REV') || 0); }
function merge_(t, s) {
  Object.keys(s).forEach(function (k) {
    var v = s[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (!t[k] || typeof t[k] !== 'object' || Array.isArray(t[k])) t[k] = {};
      merge_(t[k], v);
    } else t[k] = v;
  });
  return t;
}
/** Only files inside the hub folder can be read or removed through the hub. */
function hubFile_(id) {
  var f = DriveApp.getFileById(String(id)), fid = folder_().getId(), ps = f.getParents();
  while (ps.hasNext()) { if (ps.next().getId() === fid) return f; }
  return null;
}

function doGet() { return json_({ ok: true, app: 'Ridgeway Hub' }); }

function doPost(e) {
  var b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return json_({ error: 'bad' }); }
  var c = checkCode_(b.code);
  if (c !== 'ok') return json_({ error: c });
  var a = b.action;
  try {
    if (a === 'rev') return json_({ rev: rev_() });
    if (a === 'load') return json_({ rev: rev_(), data: readData_() });
    if (a === 'file') {
      var f = hubFile_(b.id);
      if (!f) return json_({ error: 'nofile' });
      return json_({ type: f.getMimeType(), b64: Utilities.base64Encode(f.getBlob().getBytes()) });
    }
    if (a === 'upload') {
      var bytes = Utilities.base64Decode(String(b.b64 || ''));
      if (!bytes.length) return json_({ error: 'empty' });
      if (bytes.length > MAX_UPLOAD) return json_({ error: 'too_large' });
      var name = String(b.name || 'file').replace(/[\\\/:*?"<>|]/g, '-').slice(0, 120);
      var nf = folder_().createFile(Utilities.newBlob(bytes, String(b.type || 'application/octet-stream'), name));
      return json_({ id: nf.getId(), size: nf.getSize(), type: nf.getMimeType() });
    }
    if (a === 'delfile') {
      var df = hubFile_(b.id);
      if (df) df.setTrashed(true); /* goes to Drive trash, recoverable for 30 days */
      return json_({ ok: true });
    }
    if (a === 'write') {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        var d = readData_();
        (b.ops || []).forEach(function (o) {
          var p = String(o.path || '').split('/');
          if (p.length !== 2 || COLS.indexOf(p[0]) < 0 || !p[1]) return;
          if (o.op === 'delete') delete d[p[0]][p[1]];
          else if (o.op === 'set' && o.data && typeof o.data === 'object') d[p[0]][p[1]] = o.data;
          else if (o.op === 'merge' && o.data && typeof o.data === 'object') d[p[0]][p[1]] = merge_(d[p[0]][p[1]] || {}, o.data);
        });
        dataFile_().setContent(JSON.stringify(d));
        var r = rev_() + 1;
        props_().setProperty('REV', String(r));
        return json_({ rev: r });
      } finally { lock.releaseLock(); }
    }
    return json_({ error: 'unknown' });
  } catch (err) {
    return json_({ error: 'server', detail: String(err && err.message || err) });
  }
}
