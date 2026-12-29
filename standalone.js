/* Runs before app.js. Provides the language switch and, in the browser itself, the storage and
   voice input that app.js asks for. Replace this file to plug in a server or another speech engine. */
(function () {
  "use strict";
  var saved = null;
  try { saved = localStorage.getItem("md-lang"); } catch (e) {}
  var LANG = saved === "ar" || saved === "en" ? saved : /^ar/i.test(navigator.language || "") ? "ar" : "en";
  window.LANG = LANG;
  window.T = function (s) { return LANG === "en" && window.EN[s] !== undefined ? window.EN[s] : s; };

  /* translate the static page (app.js translates its own strings with T) */
  document.documentElement.lang = LANG;
  document.documentElement.dir = LANG === "ar" ? "rtl" : "ltr";
  if (LANG === "en") {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), node;
    while ((node = walker.nextNode())) {
      var key = node.nodeValue.trim();
      if (key && window.EN[key] !== undefined) node.nodeValue = node.nodeValue.replace(key, window.EN[key]);
    }
    document.querySelectorAll("[placeholder],[aria-label],[title],[alt]").forEach(function (el) {
      ["placeholder", "aria-label", "title", "alt"].forEach(function (a) {
        var v = el.getAttribute(a);
        if (v && window.EN[v] !== undefined) el.setAttribute(a, window.EN[v]);
      });
    });
  }
  document.title = window.T("سيستم المونتاج");
  var switcher = document.getElementById("b-lang");
  switcher.textContent = LANG === "ar" ? "English" : "العربية";
  switcher.addEventListener("click", function () {
    try { localStorage.setItem("md-lang", LANG === "ar" ? "en" : "ar"); } catch (e) {}
    location.reload();
  });

  /* storage: IndexedDB, with memory as a fallback */
  var idb = null, mem = { docs: {}, blobs: {} }, urls = {}, sizes = {}, listeners = {}, rows = {};
  function open() {
    return new Promise(function (resolve) {
      var req;
      try { req = indexedDB.open("montage-desk", 1); } catch (e) { return resolve(); }
      req.onupgradeneeded = function () { req.result.createObjectStore("docs"); req.result.createObjectStore("blobs"); };
      req.onsuccess = function () { idb = req.result; resolve(); };
      req.onerror = function () { resolve(); };
    });
  }
  function run(store, mode, fn) {
    return new Promise(function (resolve, reject) {
      var tx = idb.transaction(store, mode), req = fn(tx.objectStore(store));
      tx.oncomplete = function () { resolve(req && req.result); };
      tx.onerror = tx.onabort = function () { reject(tx.error); };
    });
  }
  function put(store, key, value) { if (idb) return run(store, "readwrite", function (s) { return s.put(value, key); }); mem[store][key] = value; return Promise.resolve(); }
  function remove(store, key) { if (idb) return run(store, "readwrite", function (s) { return s.delete(key); }); delete mem[store][key]; return Promise.resolve(); }
  function each(store, fn) {
    if (!idb) return Promise.resolve();
    return run(store, "readonly", function (s) {
      var req = s.openCursor();
      req.onsuccess = function () { var c = req.result; if (c) { fn(c.key, c.value); c.continue(); } };
      return req;
    });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  var ready = open().then(function () {
    return each("docs", function (key, value) { var i = key.indexOf("/"), name = key.slice(0, i); (rows[name] = rows[name] || {})[key.slice(i + 1)] = value; });
  }).then(function () {
    return each("blobs", function (id, blob) { urls[id] = URL.createObjectURL(blob); sizes[id] = blob.size; });
  }).then(seed).then(showGuide);
  window.blobUrl = function (id) { return urls[id] || ""; };

  /* first open: a ready example, so the viewer sees notes, a voice note and a fix before adding anything */
  function seed() {
    var data = window.MD_SAMPLES, off = false;
    try { off = !!localStorage.getItem("md-nosample"); } catch (e) {}
    if (!data || off || (rows.meta && rows.meta.seeded)) return;
    function blob(base64, type) {
      var raw = atob(base64), bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return new Blob([bytes], { type: type });
    }
    function saveBlob(id, b) { return put("blobs", id, b).then(function () { urls[id] = URL.createObjectURL(b); sizes[id] = b.size; }); }
    function row(name, id, value) { return put("docs", name + "/" + id, value).then(function () { (rows[name] = rows[name] || {})[id] = value; }); }
    var now = Date.now();
    var script = "# Opening\n0:00 Narrator: Welcome to my summer trip. | أهلا بيكم في رحلة الصيف.\n0:03 Narrator: First we reach the beach. | أول حاجة نوصل البحر.\n0:06 Narrator: Then we watch the sunset. | وبعدين نتفرج على الغروب.";
    function version(n, id, b) {
      return row("versions", "sample-v" + n, { episode: "sample", asset: id, fileName: "sample-v" + n + ".webm", fileSize: b.size, scriptText: script, scriptFile: "", created: now + n,
        i18n: { en: { episodeName: "Sample video", label: "Version " + n }, ar: { episodeName: "فيديو تجريبي", label: "نسخة " + n } } });
    }
    function note(id, extra, en, ar) {
      var base = { episode: "sample", version: "sample-v1", kind: "moment", t2: null, scene: "s1", line: null, pri: "must", shapes: [], status: "open", reply: "", audio: null, created: now, updated: now, i18n: { en: en, ar: ar } };
      return row("notes", "sample-n" + id, Object.assign(base, extra));
    }
    var b1 = blob(data.v1, "video/webm"), b2 = blob(data.v2, "video/webm");
    return saveBlob("sample-b1", b1).then(function () { return saveBlob("sample-b2", b2); }).then(function () { return saveBlob("sample-a1", blob(data.note, "audio/webm")); })
      .then(function () { return version(1, "sample-b1", b1); }).then(function () { return version(2, "sample-b2", b2); })
      .then(function () {
        return note(1, { kind: "frame", t: 1, cat: "نص وترجمة", status: "done", shapes: [{ k: "rect", x: 230, y: 545, w: 820, h: 125 }], shotBefore: data.before, shot: data.after, fixedIn: "sample-v2" },
          { text: "Move the title to the top", before: "The title was at the bottom, behind the label", after: "The title is at the top" },
          { text: "انقل العنوان لفوق", before: "العنوان كان تحت ورا العلامة", after: "العنوان بقى فوق" });
      })
      .then(function () { return note(2, { kind: "range", t: 3, t2: 6, cat: "توقيت" }, { text: "Cut this pause" }, { text: "قص الوقفة دي" }); })
      .then(function () {
        return note(3, { t: 7, cat: "صورة وخلفية", status: "done", audio: "sample-a1", shotBefore: data.before3, shot: data.after3, fixedIn: "sample-v2" },
          { text: "Voice note: make the yellow square bigger", before: "The square was small", after: "The square is bigger" },
          { text: "تسجيل صوتي: كبّر المربع الأصفر", before: "المربع كان صغير", after: "المربع بقى أكبر" });
      })
      .then(function () { return row("meta", "seeded", { at: now }); })
      .catch(function () {});
  }

  /* a short guide while the sample is there */
  var guide = null;
  function showGuide() {
    var hidden = false;
    try { hidden = !!localStorage.getItem("md-guide-hidden"); } catch (e) {}
    var has = Object.keys(rows.versions || {}).some(function (id) { return id.indexOf("sample-") === 0; });
    if (!has || hidden) { if (guide) guide.hidden = true; return; }
    if (guide) { guide.hidden = false; return; }
    var ar = LANG === "ar";
    guide = document.createElement("div");
    guide.id = "guide";
    guide.style.cssText = "margin:0 16px 10px;padding:8px 12px;border:1px solid #ffd25e;border-radius:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px";
    var text = document.createElement("span");
    text.style.flex = "1 1 420px";
    text.textContent = ar
      ? "ده مثال بنسختين. النوت الأحمر لسه، والأخضر خلص. التالتة تسجيل صوتي. دوس «✎ اكتب اللي اتغير» علشان تعدّل، و«قبل / بعد» علشان تقارن، و«+ فيديو جديد» علشان تضيف بتاعك."
      : "This is a sample with two versions. Red notes are open, green are fixed. The third one is a voice note. Press “✎ Write what changed” to edit a fix, “Before / after” to compare, and “+ New video” to add yours.";
    function button(label, fn) { var b = document.createElement("button"); b.type = "button"; b.textContent = label; b.addEventListener("click", function () { fn(b); }); return b; }
    guide.appendChild(text);
    guide.appendChild(button(ar ? "امسح المثال" : "Delete sample", function (b) {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = ar ? "متأكد؟ دوس تاني" : "Sure? Tap again"; return; }
      b.disabled = true;
      removeSample().then(function () { location.reload(); });
    }));
    guide.appendChild(button(ar ? "اخفي الشرح" : "Hide guide", function () {
      try { localStorage.setItem("md-guide-hidden", "1"); } catch (e) {}
      guide.hidden = true;
    }));
    var main = document.querySelector("main");
    main.parentNode.insertBefore(guide, main);
  }
  function removeSample() {
    var jobs = [];
    Object.keys(rows.versions || {}).forEach(function (id) {
      if (id.indexOf("sample-") === 0) jobs.push(remove("docs", "versions/" + id));
    });
    Object.keys(rows.notes || {}).forEach(function (id) {
      var n = rows.notes[id];
      if (n.episode !== "sample") return;
      jobs.push(remove("docs", "notes/" + id));
      if (n.audio) jobs.push(remove("blobs", n.audio));
    });
    Object.keys(rows.approvals || {}).forEach(function (id) { if (id.indexOf("sample_") === 0) jobs.push(remove("docs", "approvals/" + id)); });
    jobs.push(remove("docs", "projects/sample"), remove("blobs", "sample-b1"), remove("blobs", "sample-b2"));
    return Promise.all(jobs);
  }

  function snapshot(name) {
    var all = rows[name] || {};
    return { metadata: { fromCache: false }, docs: Object.keys(all).map(function (id) { return { id: id, data: function () {
      var o = Object.assign({}, all[id]);
      if (o.i18n) Object.assign(o, o.i18n[LANG]); /* sample rows carry both languages */
      return o;
    } }; }) };
  }
  function emit(name) { (listeners[name] || []).forEach(function (cb) { cb(snapshot(name)); }); if (name === "versions") showGuide(); }
  var db = {
    collection: function (name) {
      return {
        doc: function (id) {
          var key = id || uid();
          return {
            id: key,
            set: function (body) { var copy = JSON.parse(JSON.stringify(body)); return put("docs", name + "/" + key, copy).then(function () { (rows[name] = rows[name] || {})[key] = copy; emit(name); }); },
            delete: function () { return remove("docs", name + "/" + key).then(function () { if (rows[name]) delete rows[name][key]; emit(name); }); }
          };
        },
        onSnapshot: function (cb) { (listeners[name] = listeners[name] || []).push(cb); setTimeout(function () { cb(snapshot(name)); }, 0); }
      };
    }
  };
  var assets = {
    upload: function (file) {
      var id = uid();
      return put("blobs", id, file).then(function () { urls[id] = URL.createObjectURL(file); sizes[id] = file.size; return { id: id }; });
    },
    delete: function (id) { return remove("blobs", id).then(function () { URL.revokeObjectURL(urls[id]); delete urls[id]; delete sizes[id]; }); },
    list: function () {
      var estimate = navigator.storage && navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve(null);
      return estimate.then(function (e) {
        var list = Object.keys(sizes).map(function (id) { return { id: id, sizeBytes: sizes[id] }; });
        var bytes = list.reduce(function (n, x) { return n + x.sizeBytes; }, 0);
        return { assets: list, usage: e ? { bytes: bytes, maxBytes: e.quota } : null };
      });
    }
  };

  /* voice notes: the audio is always recorded; the browser's speech recognition adds text where it can */
  function dictation() {
    var media = navigator.mediaDevices, Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!media || !media.getUserMedia || !window.MediaRecorder) return null;
    var session = null, partial = [], final = [], state = [], audio = [], streams = [];
    function send(list, value) { return list.map(function (fn) { return fn(value); }); }
    function idle(s, reason) { if (session === s) session = null; send(state, { state: "idle", reason: reason }); }
    function listen(s, options) {
      if (!Engine) { s.noText = true; return Promise.resolve(); }
      return new Promise(function (resolve) {
        function fail() { s.noText = true; resolve(); }
        var engine;
        try { engine = s.engine = new Engine(); } catch (e) { return fail(); }
        engine.lang = options && options.language === "en" ? "en-US" : "ar-EG";
        engine.continuous = true; engine.interimResults = true;
        engine.onresult = function (e) {
          var interim = "";
          for (var i = e.resultIndex; i < e.results.length; i++) {
            if (s.discard) return;
            if (e.results[i].isFinal) { s.heardText = true; send(final, { text: e.results[i][0].transcript }); }
            else interim += e.results[i][0].transcript;
          }
          send(partial, { text: interim });
        };
        engine.onerror = function (e) { if (e.error !== "no-speech" && e.error !== "aborted") s.noText = true; };
        engine.onend = function () {
          if (!s.stopped && !s.noText) { try { engine.start(); return; } catch (e) {} }
          resolve();
        };
        try { engine.start(); } catch (e) { fail(); }
      });
    }
    return {
      onPartial: function (fn) { partial.push(fn); }, onFinal: function (fn) { final.push(fn); },
      onState: function (fn) { state.push(fn); }, onAudio: function (fn) { audio.push(fn); }, onStream: function (fn) { streams.push(fn); },
      active: function () { return !!session; },
      start: function (options) {
        if (session) return Promise.resolve();
        var s = session = { stopped: false };
        send(state, { state: "starting" });
        return media.getUserMedia({ audio: true }).then(function (stream) {
          function release() { stream.getTracks().forEach(function (track) { track.stop(); }); }
          if (s.stopped) { release(); idle(s, ""); return; }
          var chunks = [], recorder = s.recorder = new MediaRecorder(stream);
          recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
          s.recorded = new Promise(function (resolve) {
            recorder.onstop = function () { release(); resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : null); };
          });
          recorder.start();
          s.heard = listen(s, options);
          send(state, { state: "listening" });
          send(streams, stream);
        }, function (error) {
          var denied = error && error.name === "NotAllowedError";
          idle(s, denied ? "not_granted" : "upstream_error");
          return Promise.reject({ code: denied ? "not_granted" : "no_microphone" });
        });
      },
      stop: function () {
        var s = session;
        if (!s) return Promise.resolve();
        if (s.stopping) return s.stopping;
        s.stopped = true;
        if (!s.recorder) return Promise.resolve();
        send(state, { state: "finishing" });
        try { if (s.engine) s.engine.stop(); } catch (e) {}
        s.recorder.stop();
        var wait = new Promise(function (resolve) { setTimeout(resolve, 2500); });
        s.stopping = Promise.all([s.recorded, Promise.race([s.heard, wait])]).then(function (r) {
          return r[0] && !s.discard ? Promise.all(send(audio, { blob: r[0] })) : null;
        }).then(function () { idle(s, s.heardText || s.discard ? "" : "no_text"); }, function () { idle(s, "upstream_error"); });
        return s.stopping;
      },
      cancel: function () { if (session) session.discard = true; return this.stop(); }
    };
  }

  window.claude = {
    use: function (name) {
      return ready.then(function () { return name === "db" ? db : name === "assets" ? assets : name === "dictation" ? dictation() : null; });
    }
  };
})();
