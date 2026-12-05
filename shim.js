/* Ridgeway Hub: connects the page to its Google Apps Script backend.
   The hub code is typed on each phone once and kept on that phone. It is never stored in this repo. */
(function () {
  "use strict";
  var API = window.HUB_API || "";
  window.HUB_ANYTYPE = true;
  function lsGet(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var code = lsGet("rh-code"), who = lsGet("rh-who");
  var state = { jobs: {}, items: {}, floors: {} }, rev = -1, subs = [], pending = 0, chain = Promise.resolve();
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(t, s) {
    Object.keys(s).forEach(function (k) {
      var v = s[k];
      if (v && typeof v === "object" && !Array.isArray(v)) { if (!t[k] || typeof t[k] !== "object" || Array.isArray(t[k])) t[k] = {}; merge(t[k], v); } else t[k] = v;
    });
    return t;
  }
  function err(c, m) { var e = new Error(m || c); e.code = c; return e; }
  function call(body) {
    if (!API) return Promise.reject(err("unavailable", "The hub backend is not connected yet."));
    body.code = code;
    return fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" })
      .then(function (r) { return r.json(); }, function () { throw err("unavailable"); })
      .then(function (j) {
        if (j && j.error) throw err(j.error === "code" || j.error === "locked" ? "badcode" : "unavailable", j.error);
        return j;
      });
  }
  function emit(col) {
    subs.forEach(function (s) {
      if (col && s.col !== col) return;
      var m = state[s.col] || {};
      var docs = Object.keys(m).sort().map(function (id) { var d = m[id]; return { id: id, exists: true, data: function () { return d; } }; });
      try { s.cb({ docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: pending > 0 } }); } catch (e) { setTimeout(function () { throw e; }); }
    });
  }
  function load() {
    return call({ action: "load" }).then(function (j) {
      var d = j.data || {};
      state = { jobs: d.jobs || {}, items: d.items || {}, floors: d.floors || {} };
      rev = j.rev; emit();
    });
  }
  function write(op) {
    pending++;
    var p = chain.then(function () { return call({ action: "write", ops: [op] }); }).then(function (j) {
      if (j.rev === rev + 1) rev = j.rev; /* otherwise someone else wrote too, the next poll reloads */
    });
    chain = p.catch(function () {});
    return p.then(function () { pending--; }, function (e) {
      pending--; load().catch(function () {});
      throw err(e.code === "badcode" ? "revoked" : "unavailable", e.message);
    });
  }
  function poll() {
    if (document.hidden || pending || rev < 0) return;
    call({ action: "rev" }).then(function (j) { if (j.rev !== rev && !pending) return load(); }).catch(function () {});
  }
  var db = {
    doc: function (path) {
      var p = String(path).split("/"), col = p[0], id = p[1];
      if (p.length !== 2 || !state[col]) throw new TypeError("Bad path " + path);
      return {
        id: id, path: path,
        set: function (d) { state[col][id] = clone(d); emit(col); return write({ op: "set", path: path, data: d }); },
        update: function (d) {
          if (!state[col][id]) return Promise.reject(err("unavailable", "That entry no longer exists."));
          state[col][id] = merge(clone(state[col][id]), clone(d)); emit(col); return write({ op: "merge", path: path, data: d });
        },
        delete: function () { delete state[col][id]; emit(col); return write({ op: "delete", path: path }); }
      };
    },
    collection: function (col) {
      return { onSnapshot: function (cb) { var s = { col: col, cb: cb }; subs.push(s); if (rev >= 0) emit(col); return function () { subs = subs.filter(function (x) { return x !== s; }); }; } };
    }
  };
  /* ---- files ---- */
  var PIX = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  var urls = {}, asking = {}, queue = [], active = 0, rerenderT = 0;
  function pump() {
    while (active < 3 && queue.length) {
      (function (id) {
        active++;
        call({ action: "file", id: id }).then(function (j) {
          var bin = atob(j.b64), n = bin.length, u8 = new Uint8Array(n);
          for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
          urls[id] = URL.createObjectURL(new Blob([u8], { type: j.type || "application/octet-stream" }));
          clearTimeout(rerenderT); rerenderT = setTimeout(function () { if (window.HUB_RERENDER) window.HUB_RERENDER(); }, 250);
        }, function () {}).then(function () { active--; pump(); });
      })(queue.shift());
    }
  }
  window.HUB_BLOB = function (id) {
    if (urls[id]) return urls[id];
    if (id && !asking[id]) { asking[id] = 1; queue.push(id); pump(); }
    return PIX;
  };
  window.HUB_LINK = function (id) { return "https://drive.google.com/file/d/" + encodeURIComponent(id) + "/view"; };
  var assets = {
    upload: function (blob, opt) {
      opt = opt || {};
      return new Promise(function (res, rej) {
        var fr = new FileReader();
        fr.onerror = function () { rej(err("upstream_error")); };
        fr.onload = function () {
          var b64 = String(fr.result).split(",")[1] || "";
          call({ action: "upload", name: opt.name || blob.name || "file", type: opt.type || blob.type || "application/octet-stream", b64: b64 }).then(function (j) {
            urls[j.id] = URL.createObjectURL(blob);
            res({ id: j.id, url: urls[j.id], sizeBytes: j.size || blob.size, contentType: j.type || opt.type });
          }, function (e) { rej(err(e.message === "too_large" ? "too_large" : "store_unavailable")); });
        };
        fr.readAsDataURL(blob);
      });
    },
    delete: function (id) { return call({ action: "delfile", id: id }).then(function () { return { deleted: true }; }); }
  };
  var user = {
    id: function () { return Promise.resolve(who); },
    can: function () { return Promise.resolve(true); },
    profiles: function (ids) { var o = {}; (ids || []).forEach(function (i) { o[i] = { name: i }; }); return Promise.resolve(o); }
  };
  /* ---- sign-in gate: hub code, then who is using this phone ---- */
  function gate() {
    return new Promise(function (done) {
      var el = document.createElement("div");
      el.style.cssText = "position:fixed;inset:0;z-index:60;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:20px";
      document.body.appendChild(el);
      function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
      function box(inner) { el.innerHTML = '<form class="sheet" style="border-radius:18px;max-width:420px" novalidate>' + inner + "</form>"; return el.querySelector("form"); }
      function askWho() {
        if (who) { el.remove(); return done(); }
        var f = box('<h2>Who is using this phone?</h2><div class="row"><button class="btn" type="button" data-n="Matt">Matt</button><button class="btn" type="button" data-n="Josh">Josh</button></div><label class="fld" for="g-who">Someone else<input id="g-who" type="text" autocomplete="off"></label><div class="foot"><span class="sp"></span><button class="btn acc" type="submit">Continue</button></div>');
        function pick(n) { n = String(n || "").trim().replace(/[^A-Za-z0-9 .'-]/g, "").slice(0, 30); if (!n) return; who = n; lsSet("rh-who", n); el.remove(); done(); }
        f.addEventListener("click", function (e) { var b = e.target.closest("[data-n]"); if (b) pick(b.dataset.n); });
        f.addEventListener("submit", function (e) { e.preventDefault(); pick(f.querySelector("#g-who").value); });
      }
      function askCode(msg) {
        var f = box('<h2>Ridgeway Hub</h2><label class="fld" for="g-code">Enter the hub code<input id="g-code" type="password" autocomplete="off"></label><div class="err"' + (msg ? "" : " hidden") + ">" + esc(msg || "") + '</div><div class="foot"><span class="sp"></span><button class="btn acc" type="submit">Open the hub</button></div>');
        f.addEventListener("submit", function (e) { e.preventDefault(); code = f.querySelector("#g-code").value.trim(); if (code) tryLoad(); });
      }
      function tryLoad() {
        box('<h2>Ridgeway Hub</h2><div class="fld">Opening the hub…</div>');
        load().then(function () { lsSet("rh-code", code); askWho(); }, function (e) {
          if (e.code === "badcode") { code = ""; lsSet("rh-code", ""); askCode(e.message === "locked" ? "Too many wrong tries. Wait 15 minutes and try again." : "That code didn't work. Check it and try again."); }
          else if (!API) box('<h2>Ridgeway Hub</h2><div class="fld">The hub is not connected to its storage yet. Setup is still being finished.</div>');
          else { box('<h2>Ridgeway Hub</h2><div class="err">Can\'t reach the hub. Check your signal.</div><div class="foot"><span class="sp"></span><button class="btn acc" type="submit">Try again</button></div>').addEventListener("submit", function (ev) { ev.preventDefault(); tryLoad(); }); }
        });
      }
      /* a link like …/ridgeway-hub/#code-XXXX saves the code on first open, then clears it from the address */
      var m = /^#code-([A-Za-z0-9-]+)$/.exec(location.hash || "");
      if (m) { code = m[1]; try { history.replaceState(null, "", location.pathname); } catch (e) { location.hash = ""; } }
      if (code) tryLoad(); else askCode("");
    });
  }
  var ready = new Promise(function (res) {
    function go() { gate().then(function () { setInterval(poll, 15000); document.addEventListener("visibilitychange", poll); res(); }); }
    if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
  });
  window.claude = { use: function (name) { return ready.then(function () { return name === "db" ? db : name === "assets" ? assets : name === "user" ? user : null; }); } };
})();
