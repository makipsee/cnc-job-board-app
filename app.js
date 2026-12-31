(function () {
  "use strict";
  var LS = "cnc-job-board-v1";
  var state = { machines: [], settings: { employee: "", step: "", toolId: "", toolPw: "", shopCode: "" } };
  var P = window.TravelerParser;
  var SHOP_MACHINES = ["5-14","5-15","5-16","5-17","5-18","5-19","5-20","5-21","5-24","5-25","5-29","5-30",
    "5-31","5-32","5-33","5-34","5-35","5-36","5-37","5-38","5-39","5-40","5-41"];
  function shopList(keep) {
    var jobs = {};
    (keep || []).forEach(function (m) { if (m.job) jobs[m.name] = m.job; });
    return SHOP_MACHINES.map(function (n) { return { id: "m-" + n, name: n, job: jobs[n] || null }; });
  }

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function load() {
    try {
      var r = localStorage.getItem(LS);
      if (!r) { state.machines = shopList(); save(); return; }
      var s = JSON.parse(r);
      state.machines = Array.isArray(s.machines) ? s.machines : [];
      state.materials = Array.isArray(s.materials) ? s.materials : [];
      state.names = s.names || {};
      state.crib = s.crib || {};
      state.counted = s.counted || {};
      state.settings = Object.assign(state.settings, s.settings || {});
    } catch (e) {}
    state.machines.sort(natural);
  }
  var saveFailed = false;
  function save() {
    try { localStorage.setItem(LS, JSON.stringify(state)); saveFailed = false; }
    catch (e) { saveFailed = true; }
  }
  function uid() { return "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function natural(a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }); }

  /* ---------- machines ---------- */
  function addMachines(names) {
    var have = {};
    state.machines.forEach(function (m) { have[m.name.toLowerCase()] = 1; });
    names.forEach(function (n) {
      n = n.trim();
      if (!n || have[n.toLowerCase()]) return;
      have[n.toLowerCase()] = 1;
      state.machines.push({ id: uid(), name: n, job: null });
    });
    state.machines.sort(natural);
    save(); renderAll();
  }

  function renderMachines() {
    var host = $("machines"); host.textContent = "";
    var n = state.machines.length, inStage = function (s) { return state.machines.filter(function (m) { return stageOf(m.job) === s; }).length; }, ready = inStage("ready"), setups = inStage("setup"), waits = inStage("wait"), approved = inStage("approved"), running = state.machines.filter(function (m) { return m.job && !m.job.finished; }).length - ready - setups - waits - approved, finished = state.machines.filter(function (m) { return m.job && m.job.finished; }).length;
    $("count").textContent = n ? (ready ? ready + " ready for setup · " : "") + (setups ? setups + " in setup · " : "") + (waits ? waits + " waiting · " : "") + (approved ? approved + " approved · " : "") + running + " running · " + finished + " finished · " + (n - ready - setups - waits - approved - running - finished) + " idle" : "";
    if (!n) {
      var box = el("div", "empty");
      box.appendChild(el("h2", null, "Add your machines"));
      box.appendChild(el("p", null, "Each machine becomes a tile you can tap when a job arrives."));
      var row = el("div", "row");
      var b1 = el("button", "btn primary", "Add the shop machines (" + SHOP_MACHINES.length + ")"); b1.type = "button";
      b1.onclick = function () { state.machines = shopList(); save(); renderAll(); };
      var b2 = el("button", "btn", "Type my own names"); b2.type = "button"; b2.onclick = openEditor;
      row.appendChild(b1); row.appendChild(b2); box.appendChild(row); host.appendChild(box);
      return;
    }
    var ops = operatorCounts(); if (ops) host.appendChild(ops);
    var g = el("div", "grid");
    state.machines.forEach(function (m) {
      var fin = !!(m.job && m.job.finished);
      var scanned = !!(m.job && m.job.scannedIn && !m.job.scannedOut);
      var stage = stageOf(m.job);
      var card = el("div", "card" + (m.job ? " hasjob" : "") + (fin ? " done" : "") + (stage ? " " + stage : "") + (scanned ? " scanned" : ""));
      var t = el("button", "tile" + (m.job ? (fin ? " done" : stage ? " " + stage : " run") : "")); t.type = "button";
      t.appendChild(el("span", "name", m.name));
      if (m.job) {
        t.appendChild(el("span", "st", (fin ? "Finished \u2713" : STAGE_TEXT[stage] || "Running") + (scanned ? (m.job.scannedInBy ? "" : " · Scanned in") : (m.job.scannedOut ? " · Scanned out" : ""))));
        if (scanned && m.job.scannedInBy) t.appendChild(el("span", "q who", "Scanned in by " + byName(m.job.scannedInBy)));
        t.appendChild(el("span", "wo", "W/O " + m.job.wo));
        t.appendChild(el("span", "q", "Order " + m.job.orderQty + " · Mfg " + m.job.manfQty));
        if (m.job.loc) t.appendChild(el("span", "q", "Mat: " + m.job.loc));
        if (m.job.material || m.job.heat) t.appendChild(el("span", "q", [m.job.material, m.job.heat ? "Heat " + m.job.heat : ""].filter(Boolean).join(" · ")));
        if (m.job.cycleTime) t.appendChild(el("span", "q cyc", "Cycle " + m.job.cycleTime));
        if (fin && m.job.finishedBy) t.appendChild(el("span", "q", "Finished by " + byName(m.job.finishedBy)));
      } else {
        t.appendChild(el("span", "st", "Idle"));
        t.appendChild(el("span", "q", "Tap to add a job"));
      }
      t.onclick = function () { openMachine(m.id); };
      card.appendChild(t);
      if (m.job) card.appendChild(finishBox(m, "fin-" + m.id, "fin"));
      g.appendChild(card);
    });
    host.appendChild(g);
  }

  /* ---------- shared board (Firebase) ---------- */
  var SB = window.SharedBoard, firstLive = true;
  // Jobs store "Emp W116". The name for that number comes from the shared employee list, which is
  // kept in Firebase and never in these files, because this site and its code are public.
  var PEOPLE = "_employees"; // its entry sits next to the machines on the shared board
  function empKey(num) { return String(num || "").trim().toUpperCase(); }
  function byName(by) {
    var hit = /^Emp (.+)$/.exec(by || "");
    return (hit && (state.names || {})[empKey(hit[1])]) || by;
  }
  // How many machines each ticked person is running: scanned in by them and showing as Running.
  // Who is ticked (Barcodes tab, Employee names) is shared; its value is when, which sets the order.
  function operatorCounts() {
    var names = state.names || {}, counted = state.counted || {}, tally = {}, other = 0;
    var nums = Object.keys(counted).filter(function (n) { return counted[n] && names[n]; })
      .sort(function (a, b) { return counted[a] - counted[b]; });
    if (!nums.length) return null;
    nums.forEach(function (n) { tally[n] = 0; });
    state.machines.forEach(function (m) {
      var j = m.job;
      if (!j || j.finished || !j.scannedIn || j.scannedOut || stageOf(j)) return;
      var hit = /^Emp (.+)$/.exec(j.scannedInBy || ""), n = hit && empKey(hit[1]);
      if (n && n in tally) tally[n]++; else other++;
    });
    var box = el("div", "ops"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Machines running per operator");
    function add(label, k, cls) {
      var o = el("div", "op" + (cls || "") + (k ? "" : " zero"));
      o.appendChild(el("b", null, String(k))); o.appendChild(el("span", null, label)); box.appendChild(o);
    }
    nums.forEach(function (n) { add(names[n], tally[n]); });
    if (other) add("Someone else, or no name saved", other, " other");
    return box;
  }
  function whoAmI() { return state.settings.employee ? "Emp " + state.settings.employee : "CNC setups"; }
  function pushJob(m) { if (SB) SB.setJob(m.name, m.job).catch(function () {}); }
  function finishBox(m, id, cls) {
    var lab = el("label", cls || "chk"), box = document.createElement("input");
    box.type = "checkbox"; box.id = id; box.checked = !!m.job.finished;
    lab.appendChild(box);
    var txt = "Finished";
    if (m.job.finished && cls !== "fin") {
      var bits = [];
      if (m.job.finishedBy) bits.push(byName(m.job.finishedBy));
      if (m.job.finishedAt) bits.push(new Date(m.job.finishedAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }));
      if (bits.length) txt += " (" + bits.join(", ") + ")";
    }
    lab.appendChild(el("span", null, txt));
    box.onchange = function () {
      var on = box.checked;
      m.job.finished = on; m.job.finishedBy = on ? whoAmI() : ""; m.job.finishedAt = on ? new Date().toISOString() : "";
      save(); renderAll();
      if (SB) SB.setFinished(m.name, on, m.job.finishedBy).catch(function () { pushJob(m); });
    };
    return lab;
  }
  /* Steps of a setup, kept in job.stage and shared with every phone:
       "ready"    from saving a new work order, in either app
       "setup"    from Start setup
       "wait"     from Setup done: waiting for the first piece to be approved
       "approved" from Approve to run
       ""         running, once the operator scans the job in (also jobs saved before "ready" existed)
     A scan in before approval does not skip it. If the operator has already scanned in since the setup
     started, approving goes straight to running. job.setupWasIn is true while the only scan in is one from
     before the setup; the operator app sets it to false on every scan in. */
  var STAGE_TEXT = { ready: "Ready for setup", setup: "In setup", wait: "Waiting for first piece", approved: "Approved" };
  function scannedSince(job) { return !!(job.scannedIn && !job.setupWasIn); }
  function stageOf(job) {
    if (!job || job.finished) return "";
    var s = job.stage == null ? (job.setup ? "setup" : "") : job.stage; // jobs from v15 only have job.setup
    return s === "approved" && scannedSince(job) ? "" : s;
  }
  function when(iso) { return new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }); }
  function setStage(m, stage) {
    if (!m.job) { closeLayer(); return; } // cleared on another phone while this was open
    var f = { stage: stage, setup: stage === "setup" };
    if (stage === "setup") { f.setupAt = new Date().toISOString(); f.setupWasIn = !!m.job.scannedIn; f.approvedAt = ""; f.approvedBy = ""; f.setupBy = whoAmI(); }
    // Who set the machine up, shown in CNC quality: whoever started, or whoever finished if the start has no employee.
    if (stage === "wait" && !/^Emp /.test(m.job.setupBy || "")) f.setupBy = whoAmI();
    if (stage === "approved") {
      f.approvedAt = new Date().toISOString(); f.approvedBy = whoAmI();
      if (scannedSince(m.job)) f.stage = "";
    }
    Object.keys(f).forEach(function (k) { m.job[k] = f[k]; });
    save(); closeLayer(); renderAll();
    if (SB) SB.setFields(m.name, f).catch(function () { pushJob(m); });
  }
  // Start setup / Setup done button under the setup code. Goes back to the board.
  function setupBox(m) {
    var st = stageOf(m.job), on = st === "setup", wrap = el("div", "setupact");
    var btn = el("button", "btn setupbtn" + (on ? " on" : ""), on ? "Setup done \u2713" : st && st !== "ready" ? "Start setup again" : "Start setup");
    btn.type = "button"; btn.id = "setupBtn"; wrap.appendChild(btn);
    if (!m.job) { btn.disabled = true; wrap.appendChild(el("p", "note", "Save the job first.")); return wrap; }
    if (m.job.finished) { btn.disabled = true; wrap.appendChild(el("p", "note", "This job is finished. Untick Finished to set it up again.")); return wrap; }
    if (on && m.job.setupAt) wrap.appendChild(el("p", "note", "Setup started " + when(m.job.setupAt)));
    btn.onclick = function () { setStage(m, on ? "wait" : "setup"); };
    return wrap;
  }
  // At the top of the machine screen while the first piece is waiting, and a note once it is approved.
  function approveBox(m) {
    var st = stageOf(m.job);
    if (st === "approved") {
      return el("p", "stagenote", "Approved" + (m.job.approvedBy ? " by " + byName(m.job.approvedBy) : "") + (m.job.approvedAt ? ", " + when(m.job.approvedAt) : "") + ". Changes to Running when the operator scans in.");
    }
    if (st !== "wait") return null;
    var wrap = el("div", "setupact");
    var btn = el("button", "btn approvebtn", "Approve to run \u2713"); btn.type = "button"; btn.id = "approveBtn";
    btn.onclick = function () { setStage(m, "approved"); };
    wrap.appendChild(btn); wrap.appendChild(el("p", "note", "Tap when the first piece is approved."));
    return wrap;
  }
  function onRemote(map, fromCache) {
    if (firstLive && !fromCache) {
      firstLive = false;
      // First time online: send up any job this phone had that the shared board does not have yet.
      state.machines.forEach(function (m) { if (m.job && !(m.name in map)) pushJob(m); });
    }
    var changed = false;
    if (map[PEOPLE]) {
      var names = map[PEOPLE].names || {};
      if (JSON.stringify(names) !== JSON.stringify(state.names || {})) { state.names = names; changed = true; }
      var counted = map[PEOPLE].counted || {};
      if (JSON.stringify(counted) !== JSON.stringify(state.counted || {})) { state.counted = counted; changed = true; }
    }
    if (map[Crib.LIST]) {
      var crib = map[Crib.LIST].logins || {};
      if (JSON.stringify(crib) !== JSON.stringify(state.crib || {})) { state.crib = crib; changed = true; }
    }
    state.machines.forEach(function (m) {
      if (!(m.name in map)) return;
      if (JSON.stringify(m.job || null) !== JSON.stringify(map[m.name] || null)) { m.job = map[m.name]; changed = true; }
    });
    if (changed) { save(); renderAll(); refreshOpenSheet(); }
  }
  var SYNC_TEXT = { connecting: "Connecting…", live: "Shared · live", sending: "Shared · sending…", offline: "Offline · will sync", error: "Not syncing", off: "Not syncing" };
  function onSync(s) {
    var e = $("sync"); if (!e) return;
    e.textContent = SYNC_TEXT[s] || ""; e.className = "sync " + s;
  }
  var openId = null;
  function refreshOpenSheet() {
    // Another phone changed the job that is open here. Only the Finished tick is updated, so
    // barcodes, a photo being read, or typing in progress are left alone.
    if (!openId) return;
    var m = state.machines.filter(function (x) { return x.id === openId; })[0];
    var cur = $("finSheet"); if (!m || !cur) return;
    var lab = cur.parentNode;
    if (m.job) lab.parentNode.replaceChild(finishBox(m, "finSheet", "chk finbig"), lab);
    else lab.parentNode.removeChild(lab);
  }

  /* ---------- sheets ---------- */
  function closeLayer() { $("layer").textContent = ""; openId = null; }
  function openSheet() {
    closeLayer();
    var scrim = el("div", "scrim"), sheet = el("div", "sheet");
    scrim.appendChild(sheet);
    scrim.addEventListener("click", function (e) { if (e.target === scrim) closeLayer(); });
    $("layer").appendChild(scrim);
    return sheet;
  }
  function field(label, id, val, mode) {
    var f = el("div", "field"), l = el("label", null, label); l.htmlFor = id;
    var i = document.createElement("input"); i.id = id; i.type = "text"; i.value = val == null ? "" : val; i.autocomplete = "off";
    if (mode) i.inputMode = mode;
    var hint = el("span", "hint"); hint.id = id + "-hint";
    f.appendChild(l); f.appendChild(i); f.appendChild(hint);
    i.addEventListener("input", function () { f.classList.remove("check"); hint.textContent = ""; });
    return f;
  }

  /* ---------- reading the traveler on the phone ---------- */
  var workerPromise = null;
  var progressCb = null;
  function getWorker() {
    if (workerPromise) return workerPromise;
    var base = new URL(".", location.href).href;
    workerPromise = Tesseract.createWorker("eng", 1, {
      workerPath: base + "vendor/worker.min.js",
      corePath: base + "vendor/core",
      langPath: base + "vendor/lang",
      gzip: true,
      logger: function (m) { if (progressCb && m.status === "recognizing text") progressCb(m.progress); }
    }).catch(function (e) { workerPromise = null; throw e; });
    return workerPromise;
  }

  function prepare(file, maxSide) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, (maxSide || 2200) / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        var x = c.getContext("2d");
        x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("load")); };
      img.src = url;
    });
  }

  // First look at the photo: reads it once and finds where the material sticker sits, if there is one.
  // Returns the full-size picture, the text, and the sticker's box in that picture (or null).
  // If the sticker is not found, a second, sharper look tries again, since on a full-page photo
  // the sticker's print is small.
  function firstLook(file, onProgress) {
    return Promise.all([prepare(file, 4000), getWorker()]).then(function (r) {
      var big = r[0], worker = r[1];
      progressCb = onProgress;
      return lookFor(worker, big, 2200, "4").then(function (a) {
        if (a.box) return { big: big, text: a.text, box: a.box };
        if (Math.max(big.width, big.height) <= 2300) return { big: big, text: a.text, box: null };
        return lookFor(worker, big, 4000, "11").then(function (b) {
          return { big: big, text: a.text + "\n" + b.text, box: b.box };
        });
      });
    });
  }
  function lookFor(worker, big, maxSide, psm) {
    var small = shrink(big, maxSide), k = small.width / big.width;
    return worker.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: "" }).then(function () {
      return worker.recognize(small, {}, { text: true, blocks: true });
    }).then(function (out) {
      var lines = [];
      (out.data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (pg) { (pg.lines || []).forEach(function (l) { lines.push(l); }); }); });
      if (!lines.length && out.data.lines) lines = out.data.lines;
      var anchors = lines.filter(function (l) { return /HEAT|MTRL|RAW\s*M[AT]/i.test(l.text); });
      var box = null;
      if (anchors.length) {
        var x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0, hs = [];
        anchors.forEach(function (l) {
          y0 = Math.min(y0, l.bbox.y0); x1 = Math.max(x1, l.bbox.x1); y1 = Math.max(y1, l.bbox.y1);
          // Left edge and letter height come from the HEAT / RAW words themselves; a whole line's
          // box can reach out to an inspection stamp beside the sticker.
          var lx = 1e9;
          (l.words || []).forEach(function (wd) {
            if (/HEAT|RA[WMN]|MTRL/i.test(wd.text)) { hs.push(wd.bbox.y1 - wd.bbox.y0); lx = Math.min(lx, wd.bbox.x0); }
          });
          x0 = Math.min(x0, lx < 1e9 ? lx : l.bbox.x0);
        });
        if (!hs.length) anchors.forEach(function (l) { hs.push((l.bbox.y1 - l.bbox.y0) * 0.7); });
        hs.sort(function (a, b) { return a - b; });
        var lh = hs[Math.floor(hs.length / 2)];
        var w = x1 - x0;
        // The W/O and PART lines sit above HEAT #, and the W/O is printed larger, so reach up further.
        box = { x0: x0 - 0.04 * w - lh, y0: y0 - 4.5 * lh, x1: x1 + 0.08 * w + lh, y1: y1 + 0.8 * lh };
        box = { x0: Math.max(0, box.x0 / k), y0: Math.max(0, box.y0 / k), x1: Math.min(big.width, box.x1 / k), y1: Math.min(big.height, box.y1 / k), lh: lh / k };
      }
      return { text: out.data.text || "", box: box };
    });
  }
  // The traveler reader also matches the sticker's "W/O:" line. The header is above the sticker,
  // so the traveler is read from the part of the photo above it. (Painting the sticker over
  // instead makes the reader find no text at all.)
  function withoutBox(big, box, maxSide) {
    if (!box || box.y0 < big.height * 0.2) return shrink(big, maxSide);
    var c = document.createElement("canvas");
    c.width = big.width; c.height = Math.round(box.y0);
    c.getContext("2d").drawImage(big, 0, 0, big.width, c.height, 0, 0, c.width, c.height);
    return shrink(c, maxSide);
  }
  function shrink(big, maxSide) {
    var k = Math.min(1, maxSide / Math.max(big.width, big.height));
    if (k === 1) return big;
    var c = document.createElement("canvas");
    c.width = Math.round(big.width * k); c.height = Math.round(big.height * k);
    c.getContext("2d").drawImage(big, 0, 0, c.width, c.height);
    return c;
  }
  // Cuts the sticker out of the full picture and sizes it so its letters are about 65 pixels tall.
  // The sticker is printed in dots; a light blur joins them into letters but can also smear them,
  // so the reader tries a few blur levels and the most common answer wins.
  function cropBox(big, b, blur) {
    var w = Math.round(b.x1 - b.x0), h = Math.round(b.y1 - b.y0);
    var z = Math.max(0.3, Math.min(3, 65 / Math.max(1, b.lh)));
    var c = document.createElement("canvas");
    c.width = Math.round(w * z); c.height = Math.round(h * z);
    var x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = "high";
    x.filter = "grayscale(1)" + (blur ? " blur(" + blur + "px)" : "");
    x.drawImage(big, b.x0, b.y0, w, h, 0, 0, c.width, c.height);
    x.filter = "none";
    return c;
  }

  // Up to three reads with different page layouts. Stops once two reads agree on everything.
  function readTraveler(file, onStatus) { return readPhoto(file, onStatus, P.parseTraveler, ["wo", "orderQty", "manfQty"], "Reading the traveler", 2200, ""); }
  // The sticker's narrow print reads better from a bigger image and with only the characters it uses.
  function readSticker(file, onStatus) {
    return readPhoto(file, onStatus, P.parseSticker, ["wo", "heat", "material"], "Reading the material sticker", 3000,
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:/#-. ", checkDigits);
  }

  /* The reader mixes up this sticker's 9, 3, 8, 6 and 5. Their shapes differ in the holes they
     enclose: 9 has one hole at the top, 6 one at the bottom, 4 one in the middle, the slashed 0
     two holes side by side (split by the slash), 8 two holes stacked, and 1 2 3 5 7 none.
     So each digit's picture is checked and the digit is corrected when its holes disagree. */
  function glyphHoles(canvas, bb) {
    var w = bb.x1 - bb.x0 + 1, h = bb.y1 - bb.y0 + 1;
    if (w < 4 || h < 8) return null;
    var d = canvas.getContext("2d").getImageData(bb.x0, bb.y0, w, h).data;
    var hist = [], i, t;
    for (i = 0; i < 256; i++) hist[i] = 0;
    for (i = 0; i < w * h; i++) hist[d[i * 4]]++;
    // Otsu threshold between ink and paper
    var sum = 0, sB = 0, wB = 0, best = -1, th = 128, tot = w * h;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      var wF = tot - wB; if (!wF) break;
      sB += t * hist[t];
      var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = t; }
    }
    // paper regions not reachable from the edge are holes
    var W = w + 2, H = h + 2, ink = new Uint8Array(W * H), lab = new Int32Array(W * H), x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) ink[(y + 1) * W + x + 1] = d[(y * w + x) * 4] < th ? 1 : 0;
    var holes = [], n = 0;
    for (var s0 = 0; s0 < W * H; s0++) {
      if (ink[s0] || lab[s0]) continue;
      n++; lab[s0] = n;
      var st = [s0], cnt = 0, sx = 0, sy = 0;
      while (st.length) {
        var p = st.pop(), px = p % W, py = (p - px) / W;
        cnt++; sx += px; sy += py;
        if (px > 0 && !ink[p - 1] && !lab[p - 1]) { lab[p - 1] = n; st.push(p - 1); }
        if (px < W - 1 && !ink[p + 1] && !lab[p + 1]) { lab[p + 1] = n; st.push(p + 1); }
        if (py > 0 && !ink[p - W] && !lab[p - W]) { lab[p - W] = n; st.push(p - W); }
        if (py < H - 1 && !ink[p + W] && !lab[p + W]) { lab[p + W] = n; st.push(p + W); }
      }
      if (n > 1 && cnt > w * h * 0.02) holes.push({ cx: sx / cnt / W, cy: sy / cnt / H });
    }
    return holes;
  }
  function digitFromHoles(ch, holes) {
    if (!holes) return ch;
    if (!holes.length) return { "8": "3", "9": "3", "6": "5", "0": ch, "4": ch }[ch] || (/\d/.test(ch) ? ch : ch);
    if (holes.length === 1) {
      var cy = holes[0].cy;
      if (cy < 0.4) return "9";
      if (cy > 0.6) return "6";
      return ch === "0" ? "0" : "4";
    }
    var xs = holes.map(function (o) { return o.cx; });
    var spread = Math.max.apply(null, xs) - Math.min.apply(null, xs);
    return spread > 0.12 ? "0" : "8";
  }
  // Rebuilds the text of the W/O, HEAT # and RAW MTRL lines with each digit checked as above.
  // Only digits (and £ § $, which the reader puts in for them) are changed, so letters in a heat # stay.
  function checkDigits(data, canvas) {
    var lines = [];
    (data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (pg) { (pg.lines || []).forEach(function (l) { lines.push(l); }); }); });
    if (!lines.length) return data.text || "";
    return lines.map(function (l) {
      if (!/W.?[O0]|HEAT|MTRL/i.test(l.text)) return l.text.replace(/\s+$/, "");
      var afterColon = false;
      return (l.words || []).map(function (wd) {
        return (wd.symbols || []).map(function (sy) {
          var ch = sy.text;
          if (ch === ":" || ch === ";") { afterColon = true; return ch; }
          if (afterColon && /^[0-9£§$]$/.test(ch)) return digitFromHoles(ch, glyphHoles(canvas, sy.bbox));
          return ch;
        }).join("");
      }).join(" ");
    }).join("\n");
  }
  // file can be a photo file or a canvas that is already prepared.
  function readPhoto(file, onStatus, parse, fields, label, maxSide, whitelist, rebuild) {
    var reads = [], modes = ["4", "6", "11"];
    // A list of canvases means: one pass on each, same layout mode.
    if (Array.isArray(file)) modes = file.map(function () { return "6"; });
    var src = Array.isArray(file) || file instanceof HTMLCanvasElement ? Promise.resolve(file) : prepare(file, maxSide);
    return Promise.all([src, getWorker()]).then(function (r) {
      var canvas = r[0], worker = r[1];
      function pass(i) {
        var done = reads.length >= 2 && (function () {
          var c = P.consensusOf(reads, fields); return fields.every(function (f) { return !c.check[f]; });
        })();
        if (i >= modes.length || done) return P.consensusOf(reads, fields);
        onStatus(label + "… pass " + (i + 1), 0);
        progressCb = function (p) { onStatus(label + "… pass " + (i + 1), p); };
        return worker.setParameters({ tessedit_pageseg_mode: modes[i], tessedit_char_whitelist: whitelist }).then(function () {
          var img = Array.isArray(canvas) ? canvas[i] : canvas;
          return (rebuild ? worker.recognize(img, {}, { text: true, blocks: true }) : worker.recognize(img)).then(function (out) {
            return rebuild ? rebuild(out.data, img) : out.data.text;
          });
        }).then(function (text) {
          reads.push(parse(text));
          return pass(i + 1);
        });
      }
      return pass(0);
    });
  }

  /* ---------- machine sheet ---------- */
  function openMachine(id) {
    var m = state.machines.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    var sheet = openSheet(); openId = id;
    var head = el("div", "row"); head.appendChild(el("h2", null, m.name));
    var x = el("button", "btn small", "Close"); x.type = "button"; x.onclick = closeLayer; head.appendChild(x);
    sheet.appendChild(head);
    if (m.job) sheet.appendChild(finishBox(m, "finSheet", "chk finbig"));
    var ap = approveBox(m); if (ap) sheet.appendChild(ap);

    getWorker().catch(function () {}); // warm up the reader while the sheet is open

    var msg = el("p", "note");
    var bar = el("div", "bar"), barFill = el("i"); bar.appendChild(barFill); bar.hidden = true;
    var thumbHost = el("div");
    var cam = document.createElement("input"); cam.type = "file"; cam.accept = "image/*"; cam.setAttribute("capture", "environment"); cam.hidden = true; cam.id = "camIn";
    var gal = document.createElement("input"); gal.type = "file"; gal.accept = "image/*"; gal.hidden = true; gal.id = "galIn";

    var scanRow = el("div", "row");
    var sb = el("button", "btn primary", "Scan traveler"); sb.type = "button"; sb.onclick = function () { cam.click(); };
    var gb = el("button", "btn", "Choose photo"); gb.type = "button"; gb.onclick = function () { gal.click(); };
    sb.textContent = "Scan traveler or sticker";
    scanRow.appendChild(sb); scanRow.appendChild(gb);

    var fWo = field("Work order #", "fWo", m.job ? m.job.wo : "", "numeric");
    var fOq = field("Order qty", "fOq", m.job ? m.job.orderQty : "", "numeric");
    var fMq = field("Manfact qty", "fMq", m.job ? m.job.manfQty : "", "numeric");
    var fLoc = field("Material location", "fLoc", m.job ? m.job.loc : "");
    var fMat = field("Material type", "fMat", m.job ? m.job.material : "");
    var matList = document.createElement("datalist"); matList.id = "matList";
    (state.materials || []).forEach(function (v) { var o = document.createElement("option"); o.value = v; matList.appendChild(o); });
    fMat.appendChild(matList); fMat.querySelector("input").setAttribute("list", "matList");
    var fHeat = field("Heat #", "fHeat", m.job ? m.job.heat : "");
    var fr = el("div", "row"); fr.appendChild(fWo); fr.appendChild(fOq); fr.appendChild(fMq); fr.appendChild(fLoc);
    fr.appendChild(fMat); fr.appendChild(fHeat);
    var fCyc = field("Cycle time (this app only)", "fCyc", m.job ? m.job.cycleTime : "");
    fCyc.querySelector("input").placeholder = "e.g. 4:30 or 2.5 min";

    function busy(on) { bar.hidden = !on; sb.disabled = gb.disabled = on; }
    function markField(f, id, val, chk) {
      $(id).value = val || "";
      f.classList.remove("check"); $(id + "-hint").textContent = "";
      if (!val) { f.classList.add("check"); $(id + "-hint").textContent = "NOT FOUND"; }
      else if (chk) { f.classList.add("check"); $(id + "-hint").textContent = "CHECK"; }
    }
    // Each reader returns its own note; when a photo has both, the notes are joined.
    function handleSticker(src) {
      msg.className = "note"; msg.textContent = "Reading the material sticker…";
      barFill.style.width = "0%";
      return readSticker(src, function (text, p) {
        msg.textContent = text; barFill.style.width = Math.round(p * 100) + "%";
      }).then(function (c) {
        var v = c.values;
        // Materials saved before are only offered in the box's list. They used to replace close reads,
        // which turned a correct 3/4 RD303SS into a remembered 5/8 RD303S.
        // Bar sizes are never written like 8/16, so an even/even size is a misread (often 9 read as 8).
        var frac = (v.material || "").match(/(\d+)\/(\d+)/);
        if (frac && +frac[1] % 2 === 0 && +frac[2] % 2 === 0) c.check.material = true;
        markField(fMat, "fMat", v.material, c.check.material);
        markField(fHeat, "fHeat", v.heat, c.check.heat);
        var cur = $("fWo").value.trim().replace(/^w/i, "");
        var missing = [];
        if (!v.heat) missing.push("heat #");
        if (!v.material) missing.push("material type");
        if (v.wo && !cur) { $("fWo").value = v.wo; fWo.classList.remove("check"); $("fWo-hint").textContent = ""; }
        if (v.wo && cur && v.wo !== cur) {
          return { cls: "err", text: "Wrong sticker? It reads W/O " + v.wo + " but this job is W/O " + cur + "." };
        } else if (missing.length) {
          return { cls: "err", text: "Could not read the " + missing.join(", ") + " on the sticker. Type it in, or retake the photo closer to the sticker." };
        } else if (c.check.heat || c.check.material) {
          return { cls: "warn", text: "Check the " + [c.check.material ? "material type" : "", c.check.heat ? "heat #" : ""].filter(Boolean).join(" and ") + " against the sticker." };
        }
        return { cls: "", text: v.wo ? "Sticker W/O " + v.wo + " matches." : "Sticker read." };
      }, function () {
        return { cls: "err", text: "The sticker could not be read. Type the heat # and material in." };
      });
    }

    // One button for both. A first read finds the material sticker, if the photo has one, and the
    // traveler header, if it has that. The sticker is then cut out and read up close.
    function handle(file) {
      if (!file) return;
      thumbHost.textContent = "";
      var img = el("img", "thumb"); img.alt = "Photo"; img.src = URL.createObjectURL(file); thumbHost.appendChild(img);
      msg.className = "note"; msg.textContent = "Looking at the photo…";
      barFill.style.width = "0%"; busy(true);
      var notes = [];
      firstLook(file, function (p) { barFill.style.width = Math.round(p * 100) + "%"; }).then(function (look) {
        var hasHeader = /ORDER\s*QTY|MAN\w*\s*QTY/i.test(look.text);
        var hasSticker = !!look.box || /HEAT|MTRL/i.test(look.text);
        hasStickerToo = hasSticker;
        var steps = Promise.resolve();
        if (hasHeader || !hasSticker) steps = steps.then(function () { return handleTraveler(withoutBox(look.big, look.box, 2200)); }).then(function (n) { notes.push(n); });
        if (hasSticker) steps = steps.then(function () {
          return handleSticker(look.box ? [2, 3, 0, 1].map(function (bl) { return cropBox(look.big, look.box, bl); }) : shrink(look.big, 3000));
        }).then(function (n) { notes.push(n); });
        else notes.push({ cls: "", text: "No material sticker found in this photo." });
        return steps;
      }, function () {
        notes.push({ cls: "err", text: "The reader could not run. Type the numbers in. If it keeps failing, close the app and open it again with a connection once." });
      }).then(function () {
        var cls = notes.some(function (n) { return n.cls === "err"; }) ? "err" : notes.some(function (n) { return n.cls === "warn"; }) ? "warn" : "";
        msg.className = "note" + (cls ? " " + cls : "");
        msg.textContent = notes.map(function (n) { return n.text; }).join(" ") + " Check everything against the paper, then tap Save job.";
        busy(false);
      });
    }
    var hasStickerToo = false;
    function handleTraveler(src) {
      msg.className = "note"; msg.textContent = "Reading the traveler…";
      barFill.style.width = "0%";
      return readTraveler(src, function (text, p) {
        msg.textContent = text; barFill.style.width = Math.round(p * 100) + "%";
      }).then(function (c) {
        var map = { wo: fWo, orderQty: fOq, manfQty: fMq };
        var vals = { wo: "fWo", orderQty: "fOq", manfQty: "fMq" };
        var missing = [], doubt = [];
        Object.keys(map).forEach(function (k) {
          if (c.values[k]) $(vals[k]).value = c.values[k];
          map[k].classList.remove("check"); $(vals[k] + "-hint").textContent = "";
          if (!c.values[k]) { missing.push(k); map[k].classList.add("check"); $(vals[k] + "-hint").textContent = "NOT FOUND"; }
          else if (c.check[k]) { doubt.push(k); map[k].classList.add("check"); $(vals[k] + "-hint").textContent = "CHECK"; }
        });
        var names = { wo: "work order", orderQty: "order qty", manfQty: "manfact qty" };
        // The sticker read that follows can still fill the work order, so that one is left to it.
        if (missing.length === 1 && missing[0] === "wo" && hasStickerToo) missing = [];
        if (missing.length) return { cls: "err", text: "Could not read the " + missing.map(function (k) { return names[k]; }).join(", ") + ". Type it in, or retake the photo flat and close." };
        if (doubt.length) return { cls: "warn", text: "Check the " + doubt.map(function (k) { return names[k]; }).join(", ") + " against the traveler." };
        return { cls: "", text: "Traveler read." };
      }, function () {
        return { cls: "err", text: "The traveler could not be read. Type the numbers in." };
      });
    }
    cam.onchange = function () { handle(cam.files[0]); cam.value = ""; };
    gal.onchange = function () { handle(gal.files[0]); gal.value = ""; };

    var act = el("div", "row");
    var sv = el("button", "btn primary", "Save job"); sv.type = "button";
    sv.onclick = function () {
      var wo = $("fWo").value.trim(), oq = $("fOq").value.trim(), mq = $("fMq").value.trim();
      if (!wo) { msg.className = "note err"; msg.textContent = "Enter the work order number first."; return; }
      var same = !!(m.job && m.job.wo === wo);
      m.job = { wo: wo, orderQty: oq, manfQty: mq, loc: $("fLoc").value.trim(), at: (same && m.job.at) ? m.job.at : new Date().toISOString(),
        finished: same ? !!m.job.finished : false, finishedBy: same ? (m.job.finishedBy || "") : "", finishedAt: same ? (m.job.finishedAt || "") : "",
        finalCount: same ? (m.job.finalCount || "") : "", scannedIn: same ? !!m.job.scannedIn : false, scannedOut: same ? !!m.job.scannedOut : false,
        scannedInBy: same ? (m.job.scannedInBy || "") : "",
        stage: same ? stageOf(Object.assign({}, m.job, { finished: false })) : "ready", approvedAt: same ? (m.job.approvedAt || "") : "", approvedBy: same ? (m.job.approvedBy || "") : "",
        setup: same ? !!m.job.setup : false, setupAt: same ? (m.job.setupAt || "") : "", setupBy: same ? (m.job.setupBy || "") : "", setupWasIn: same ? !!m.job.setupWasIn : false,
        cycleTime: $("fCyc").value.trim(), material: $("fMat").value.trim(), heat: $("fHeat").value.trim() };
      if (m.job.material) {
        state.materials = [m.job.material].concat((state.materials || []).filter(function (v) { return v !== m.job.material; })).slice(0, 40);
      }
      save(); pushJob(m); renderAll(); closeLayer();
    };
    act.appendChild(sv);
    var bcHost = el("div"); bcHost.style.display = "grid"; bcHost.style.gap = "12px";
    // Setup and Tool crib each open their own codes; only one is open at a time.
    var mode = null, bcRow = el("div", "row bcbtns"), bcBtns = {};
    function buildBarcodes() {
      var s = state.settings;
      bcHost.textContent = "";
      Object.keys(bcBtns).forEach(function (k) {
        bcBtns[k].className = "btn" + (k === mode ? " primary" : "");
        bcBtns[k].setAttribute("aria-pressed", k === mode);
      });
      if (mode === "setup") {
        var woNum = $("fWo").value.trim().replace(/^w/i, "");
        bcHost.appendChild(makeCombo(m, $("fWo").value, stageOf(m.job) === "setup", $("fMq").value));
        bcHost.appendChild(setupBox(m));
        bcHost.appendChild(makeBc("Work order", woNum ? "W" + woNum : ""));
      } else if (mode === "crib") {
        bcHost.appendChild(makeBc("Tool crib ID", s.toolId));
        bcHost.appendChild(makeBc("Tool crib password", s.toolPw, true));
      }
    }
    // Keep an open setup code in step with the numbers typed above it.
    [fWo, fMq].forEach(function (f) { f.querySelector("input").addEventListener("input", function () { if (mode === "setup") buildBarcodes(); }); });
    [["setup", "Setup"], ["crib", "Tool crib"]].forEach(function (p) {
      var b = el("button", "btn", p[1]); b.type = "button"; b.setAttribute("aria-pressed", "false");
      b.onclick = function () { mode = mode === p[0] ? null : p[0]; buildBarcodes(); };
      bcBtns[p[0]] = b; bcRow.appendChild(b);
    });
    if (m.job) {
      var clr = el("button", "btn danger", "Clear job"); clr.type = "button";
      clr.onclick = function () { m.job = null; save(); pushJob(m); renderAll(); closeLayer(); };
      act.appendChild(clr);
    }
    [scanRow, thumbHost, bar, msg, fr, fCyc, act, bcRow, bcHost, cam, gal].forEach(function (n) { sheet.appendChild(n); });
    if (m.job && m.job.at) {
      var d = new Date(m.job.at);
      sheet.appendChild(el("p", "note", "Started " + d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })));
    }
  }

  /* ---------- machine list editor + backup ---------- */
  function openEditor() {
    var sheet = openSheet();
    var head = el("div", "row"); head.appendChild(el("h2", null, "Machines"));
    var x = el("button", "btn small", "Done"); x.type = "button"; x.onclick = closeLayer; head.appendChild(x);
    sheet.appendChild(head);
    var list = el("div"); list.style.display = "grid"; list.style.gap = "8px";
    state.machines.forEach(function (m) {
      var r = el("div", "mrow");
      var i = document.createElement("input"); i.type = "text"; i.value = m.name; i.id = "mn-" + m.id; i.setAttribute("aria-label", "Machine name");
      i.onchange = function () {
        var v = i.value.trim();
        if (v && v !== m.name) { m.name = v; state.machines.sort(natural); save(); renderAll(); } else i.value = m.name;
      };
      var d = el("button", "btn small danger", "Remove"); d.type = "button";
      d.onclick = function () {
        if (d.dataset.sure) { state.machines = state.machines.filter(function (y) { return y.id !== m.id; }); save(); renderAll(); openEditor(); }
        else { d.dataset.sure = "1"; d.textContent = "Tap again"; }
      };
      r.appendChild(i); r.appendChild(d); list.appendChild(r);
    });
    sheet.appendChild(list);
    var f = el("div", "field"); var l = el("label", null, "Add machines (one name per line)"); l.htmlFor = "addTa";
    var ta = document.createElement("textarea"); ta.id = "addTa"; ta.placeholder = "CNC-01\nCNC-02\nLathe A";
    f.appendChild(l); f.appendChild(ta); sheet.appendChild(f);
    var add = el("button", "btn primary", "Add to list"); add.type = "button";
    add.onclick = function () { addMachines(ta.value.split(/\n/)); openEditor(); };
    sheet.appendChild(add);

    var rs = el("button", "btn", "Reset to shop machine list"); rs.type = "button";
    rs.onclick = function () {
      if (rs.dataset.sure) { state.machines = shopList(state.machines); save(); renderAll(); openEditor(); }
      else { rs.dataset.sure = "1"; rs.textContent = "Tap again to replace the list"; }
    };
    sheet.appendChild(rs);
    sheet.appendChild(el("hr", "sep"));
    sheet.appendChild(el("p", "note", "Jobs and the Finished ticks are shared with every phone. Your settings and machine list stay on this phone: make a backup file before you clear browser data or change phones."));
    var br = el("div", "row");
    var ex = el("button", "btn", "Back up"); ex.type = "button";
    ex.onclick = function () {
      var blob = new Blob([JSON.stringify(state)], { type: "application/json" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "cnc-setups-backup.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    };
    var im = el("button", "btn", "Restore"); im.type = "button";
    var fi = document.createElement("input"); fi.type = "file"; fi.accept = "application/json,.json"; fi.hidden = true;
    im.onclick = function () { fi.click(); };
    var rmsg = el("p", "note");
    fi.onchange = function () {
      var file = fi.files[0]; if (!file) return;
      file.text().then(function (t) {
        var s = JSON.parse(t);
        if (!s || !Array.isArray(s.machines)) throw new Error("bad");
        state.machines = s.machines.filter(function (m) { return m && m.id && m.name; });
        state.settings = Object.assign({ employee: "", step: "", toolId: "", toolPw: "" }, s.settings || {});
        state.machines.sort(natural); save(); renderAll(); openEditor();
      }).catch(function () { rmsg.className = "note err"; rmsg.textContent = "That file is not a backup from this app."; });
    };
    br.appendChild(ex); br.appendChild(im); sheet.appendChild(br); sheet.appendChild(rmsg); sheet.appendChild(fi);
  }

  /* ---------- setup barcodes ---------- */
  // Every phone uses the same values in the same order, with Enter between them.
  // finish: the code for finishing a setup, which is the start code with the manfact qty on the end.
  function comboParts(m, woRaw, finish, qty) {
    var s = state.settings, parts = [], missing = [];
    var woNum = String(woRaw || "").trim().replace(/^w/i, "");
    function add(label, v) { if (v) parts.push(v); else missing.push(label); }
    add("work order", woNum ? "W" + woNum : "");
    add("operation code", s.step);
    parts.push("C"); // the shop system always wants C after the operation code for a setup
    add("employee number", s.employee);
    add("machine number", m.name);
    if (finish) add("manfact qty", String(qty || "").trim());
    return { parts: parts, missing: missing };
  }
  function makeCombo(m, woRaw, finish, qty) {
    var r = comboParts(m, woRaw, finish, qty);
    var d = el("div", "bc"); d.appendChild(el("span", "lbl", finish ? "Finish setup barcode" : "Start setup barcode"));
    if (r.missing.length) {
      d.appendChild(el("p", "note", "Not ready. Missing: " + r.missing.join(", ") + "."));
      return d;
    }
    var value = r.parts.join("\r");
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); d.appendChild(svg);
    try { JsBarcode(svg, value, { format: "CODE128", width: 2, height: 120, displayValue: false, margin: 10, background: "#ffffff", lineColor: "#000000" }); }
    catch (e) { d.removeChild(svg); d.appendChild(el("p", "note", "This combination cannot be made into a barcode.")); return d; }
    d.appendChild(el("span", "cap", r.parts.join("  \u21B5  ")));
    d.appendChild(el("span", "tapnote", "Tap to enlarge"));
    d.style.cursor = "pointer";
    d.onclick = function () { enlarge(value); };
    return d;
  }
  function enlarge(value) {
    var box = el("div", "full");
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); box.appendChild(svg);
    JsBarcode(svg, value, { format: "CODE128", width: 2, height: 160, displayValue: false, margin: 14, background: "#ffffff", lineColor: "#000000" });
    var hint = el("div", "x");
    function fit() {
      svg.style.width = Math.round(Math.min(window.innerWidth, window.innerHeight - 60) * 0.92) + "px"; svg.style.height = "auto";
      hint.textContent = "Tap to close";
    }
    fit(); window.addEventListener("resize", fit);
    box.appendChild(hint);
    box.onclick = function () { window.removeEventListener("resize", fit); box.remove(); };
    document.body.appendChild(box);
  }

  /* ---------- barcodes ---------- */
  var BC = { format: "CODE128", width: 3, height: 110, fontSize: 26, font: "IBM Plex Mono", margin: 10, background: "#ffffff", lineColor: "#000000" };
  function makeBc(label, val, hide) {
    var d = el("div", "bc"); d.appendChild(el("span", "lbl", label));
    if (!val) { d.appendChild(el("p", "note", "Not set yet. Add it on the Barcodes tab.")); return d; }
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); d.appendChild(s);
    try { JsBarcode(s, val, Object.assign({ displayValue: !hide }, BC)); }
    catch (e) { d.removeChild(s); d.appendChild(el("p", "note", "This value cannot be made into a barcode.")); }
    return d;
  }
  function drawBarcode(svgId, val, hide) {
    var s = $(svgId); s.textContent = "";
    if (!val) return;
    try { JsBarcode(s, val, Object.assign({ displayValue: !hide }, BC)); } catch (e) {}
  }
  function renderBarcodes() {
    var s = state.settings;
    renderPeople(); renderShare();
    drawBarcode("bcTool", s.toolId); drawBarcode("bcPw", s.toolPw, true);
    $("bcMsg").textContent = saveFailed ? "This browser would not save your changes. Turn off private browsing, or install the app to your home screen."
      : (!s.employee && !s.step && !s.toolId && !s.toolPw ? "Type your employee number and operation code below to make your barcodes." : "");
    [["inEmp", "employee"], ["inStep", "step"], ["inTool", "toolId"], ["inPw", "toolPw"], ["inShop", "shopCode"]].forEach(function (p) {
      if ($(p[0]) !== document.activeElement) $(p[0]).value = s[p[1]] || "";
    });
  }
  /* ---------- employee names ---------- */
  function renderPeople() {
    var host = $("people"), names = state.names || {}; host.textContent = "";
    var nums = Object.keys(names).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
    if (!nums.length) host.appendChild(el("p", "note", "No names yet."));
    nums.forEach(function (num) {
      var row = el("div", "person"), rm = el("button", "btn small", "Remove"); rm.type = "button";
      rm.setAttribute("aria-label", "Remove " + names[num]);
      row.appendChild(el("b", null, num)); row.appendChild(el("span", null, names[num]));
      var lab = el("label", "cnt"), box = document.createElement("input"); box.type = "checkbox"; box.checked = !!(state.counted || {})[num];
      box.setAttribute("aria-label", "Count machines for " + names[num]);
      box.onchange = function () { setCounted(num, box.checked); };
      lab.appendChild(box); lab.appendChild(el("span", null, "Count")); row.appendChild(lab); row.appendChild(rm);
      rm.onclick = function () { setPerson(num, ""); };
      host.appendChild(row);
    });
  }
  function setPerson(num, name) {
    state.names = Object.assign({}, state.names);
    if (name) state.names[num] = name; else delete state.names[num];
    save(); renderAll();
    if (SB) SB.setPerson(PEOPLE, num, name).catch(function () { $("peopleMsg").textContent = "Not shared with the other phones. Check the connection and try again."; });
  }
  function setCounted(num, on) {
    var at = on ? Date.now() : 0;
    state.counted = Object.assign({}, state.counted);
    if (on) state.counted[num] = at; else delete state.counted[num];
    save(); renderAll();
    if (SB) SB.setCounted(PEOPLE, num, at).catch(function () { $("peopleMsg").textContent = "Not shared with the other phones. Check the connection and try again."; });
  }
  /* ---------- share the tool crib login ---------- */
  var shareRun = 0;
  function shareMsg(text, err) { $("cribMsg").className = "note" + (err ? " err" : ""); $("cribMsg").textContent = text; }
  function renderShare() {
    var s = state.settings, num = empKey(s.employee), entry = (state.crib || {})[num], run = ++shareRun;
    $("stopCrib").hidden = !entry;
    if (!entry) { shareMsg("Not shared."); return; }
    if (!s.shopCode) { shareMsg("A login is shared for " + num + ". Type the shop code to check it."); return; }
    Crib.open(s.shopCode, num, entry).then(function (v) {
      if (run === shareRun) shareMsg(v.id === s.toolId && v.pw === s.toolPw ? "Shared for " + num + " \u2713" : "The shared login for " + num + " is different from the one above. Tap Share my login to update it.");
    }, function () { if (run === shareRun) shareMsg("The login shared for " + num + " uses a different shop code.", true); });
  }
  function putLogin(num, entry) {
    state.crib = Object.assign({}, state.crib);
    if (entry) state.crib[num] = entry; else delete state.crib[num];
    save(); renderShare();
    if (SB) SB.setLogin(Crib.LIST, num, entry).catch(function () { shareRun++; shareMsg("Not shared with the other phones. Check the connection and try again.", true); });
  }
  function shareLogin() {
    var s = state.settings, num = empKey(s.employee), all = state.crib || {}; shareRun++;
    if (!num || !s.toolId || !s.toolPw) { shareMsg("Type your employee number, tool crib ID and tool crib password above first.", true); return; }
    if (!Crib.ok(s.shopCode)) { shareMsg("The shop code needs at least 10 letters or numbers. Tap Make a code, or type the one your shop already uses.", true); return; }
    // Everyone has to use one code, so it must open the logins other people already shared.
    var other = Object.keys(all).filter(function (n) { return n !== num; })[0];
    (other ? Crib.open(s.shopCode, other, all[other]) : Promise.resolve()).then(function () {
      return Crib.lock(s.shopCode, num, { id: s.toolId, pw: s.toolPw }).then(function (entry) { putLogin(num, entry); });
    }, function () { shareMsg("That is not the shop code the other logins use. Get the code from " + byName("Emp " + other) + ".", true); })
      .catch(function () { shareMsg("The login could not be scrambled on this phone, so it was not shared.", true); });
  }
  function addPerson() {
    var num = empKey($("inPNum").value), name = $("inPName").value.trim();
    $("peopleMsg").textContent = num && name ? "" : "Type both the employee number and the name.";
    if (!num || !name) return;
    $("inPNum").value = ""; $("inPName").value = "";
    setPerson(num, name); $("inPNum").focus();
  }
  function onSettingsInput() {
    var s = state.settings;
    s.employee = $("inEmp").value.trim(); s.step = $("inStep").value.trim(); s.toolId = $("inTool").value.trim(); s.toolPw = $("inPw").value.trim(); s.shopCode = $("inShop").value.trim();
    drawBarcode("bcTool", s.toolId); drawBarcode("bcPw", s.toolPw, true);
    save(); $("bcMsg").textContent = saveFailed ? "This browser would not save your changes." : "";
  }

  /* ---------- tabs and boot ---------- */
  function tab(which) {
    var m = which === "m";
    $("viewMachines").hidden = !m; $("viewBarcodes").hidden = m;
    $("tabM").setAttribute("aria-selected", m); $("tabB").setAttribute("aria-selected", !m);
    $("editBtn").hidden = !m;
    if (!m) renderBarcodes();
  }
  function renderAll() { renderMachines(); if (!$("viewBarcodes").hidden) renderBarcodes(); }

  $("tabM").onclick = function () { tab("m"); }; $("tabB").onclick = function () { tab("b"); };
  $("editBtn").onclick = openEditor;
  ["inEmp", "inStep", "inTool", "inPw", "inShop"].forEach(function (id) { $(id).oninput = onSettingsInput; });
  $("newShop").onclick = function () {
    if (Object.keys(state.crib || {}).length) { shareRun++; shareMsg("Your shop already has a code. Get it from someone who shared their login.", true); return; }
    $("inShop").value = Crib.newCode(); onSettingsInput(); shareMsg("Tap Share my login, then type this code on the other phones.");
  };
  $("shareCrib").onclick = shareLogin;
  $("stopCrib").onclick = function () { putLogin(empKey(state.settings.employee), ""); };
  $("addPerson").onclick = addPerson;
  ["inPNum", "inPName"].forEach(function (id) { $(id).addEventListener("keydown", function (e) { if (e.key === "Enter") addPerson(); }); });

  load();
  renderAll();
  if (SB) SB.start(onRemote, onSync); else onSync("off");

  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  if ("serviceWorker" in navigator) {
    // When a new version is published, load it right away instead of on the next open.
    var hadCtl = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (hadCtl && !reloaded) { reloaded = true; location.reload(); }
    });
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (reg) {
        document.addEventListener("visibilitychange", function () { if (!document.hidden) reg.update().catch(function () {}); });
      }).catch(function () {});
    });
  }
})();
