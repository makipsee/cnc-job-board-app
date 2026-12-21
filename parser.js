/* Pulls the work order number, Order Qty and Manfact Qty out of OCR text from a traveler header. */
(function (root) {
  function ints(line) {
    var out = [];
    line.split(/\s+/).forEach(function (tok) {
      if (tok.indexOf("/") !== -1) return;
      var t = tok.replace(/[,|]/g, "");
      if (/^\d{1,7}$/.test(t)) out.push(t);
    });
    return out;
  }

  function parseTraveler(text) {
    var out = { wo: "", orderQty: "", manfQty: "" };
    text = String(text || "");

    // OCR often misreads the slash as f or |, the letter O as zero and # as * or =
    var m =
      text.match(/W\s*[\/f|l]\s*[O0]\s*[#*=]\s*[-–—:.=~_ ]*\s*(\d{4,9})/i) ||
      text.match(/W\s*[\/f|l]\s*[O0]\s*[:;]\s*(\d{4,9})/i);
    if (m) out.wo = m[1];

    var lines = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);

    for (var i = 0; i < lines.length && !(out.orderQty && out.manfQty); i++) {
      var L = lines[i];
      var oi = L.search(/order\s*qty/i);
      var mi = L.search(/man\w*\s*qty/i);
      if (oi === -1 && mi === -1) continue;
      for (var j = i; j <= i + 2 && j < lines.length; j++) {
        var n = ints(lines[j]);
        if (j === i) {
          // numbers printed on the same line as the labels (rare) must come after them
          n = ints(lines[j].replace(/order\s*qty|man\w*\s*qty|ord\s*date|due\s*date/gi, " "));
        }
        if (n.length >= 2 && oi !== -1 && mi !== -1) {
          var orderFirst = oi < mi;
          if (!out.orderQty) out.orderQty = orderFirst ? n[0] : n[1];
          if (!out.manfQty) out.manfQty = orderFirst ? n[1] : n[0];
          break;
        }
        if (n.length >= 1 && j > i && (oi === -1) !== (mi === -1)) {
          if (oi !== -1 && !out.orderQty) out.orderQty = n[0];
          if (mi !== -1 && !out.manfQty) out.manfQty = n[0];
          break;
        }
      }
    }

    if (!out.orderQty || !out.manfQty) {
      // the value row reads: <order qty> <manfact qty> <order date> <due date>
      var r = text.match(/(?:^|\n)[^\d\n]{0,8}(\d{1,7})\s+(\d{1,7})\s+\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}\/\d{1,2}\/\d{2,4}/);
      if (r) {
        if (!out.orderQty) out.orderQty = r[1];
        if (!out.manfQty) out.manfQty = r[2];
      }
    }
    return out;
  }

  function complete(r) { return !!(r.wo && r.orderQty && r.manfQty); }
  function merge(a, b) {
    return { wo: a.wo || b.wo, orderQty: a.orderQty || b.orderQty, manfQty: a.manfQty || b.manfQty };
  }

  var FIELDS = ["wo", "orderQty", "manfQty"];

  // Combine several reads of the same photo. The most common value wins, earlier reads break ties.
  // A field is flagged when reads disagreed or only one read found it, so the screen can say "check this".
  function consensus(reads) {
    var values = {}, check = {};
    FIELDS.forEach(function (f) {
      var tally = {}, order = [];
      reads.forEach(function (r) {
        var v = r[f];
        if (!v) return;
        if (!(v in tally)) { tally[v] = 0; order.push(v); }
        tally[v]++;
      });
      var best = "", bestN = 0;
      order.forEach(function (v) { if (tally[v] > bestN) { best = v; bestN = tally[v]; } });
      values[f] = best;
      check[f] = !best || order.length > 1 || (reads.length > 1 && bestN < 2);
    });
    return { values: values, check: check };
  }

  // Material sticker: "W/O: 123403", "PART: ...", "HEAT #: 292662", "RAW MTRL: 9/16 RD303SS"
  // The sticker font is narrow, so OCR mixes up S/5, D/0 and reads # as 4. Those are fixed here.
  function fixGrade(tok) {
    var t = tok.toUpperCase().replace(/[%$§]/g, "S");
    var m = t.match(/^(R[D0OG]|RND|HEX|HX|SQ)(.+)$/);
    var shape = "", rest = t;
    if (m) { shape = /^R/.test(m[1]) && m[1] !== "RND" ? "RD" : m[1]; rest = m[2]; }
    var g = rest.match(/^([0-9OGDAE]{3})(55|5S|S5|SS|35|3S|85|8S|ES|SE|E5|S)$/);
    if (g) rest = nearGrade(g[1].replace(/[OGDAE]/g, "0")) + "SS";
    else if (shape && /^[0-9OGD]{3,4}$/.test(rest)) rest = rest.replace(/[OGD]/g, "0");
    return shape + rest;
  }
  // Stainless grades. A 3-digit SS grade one digit away from exactly one of these is taken as it.
  var SS_GRADES = ["303", "304", "309", "310", "316", "317", "321", "347", "410", "416", "420", "430", "440"];
  function nearGrade(d) {
    if (SS_GRADES.indexOf(d) !== -1) return d;
    var hits = SS_GRADES.filter(function (g) {
      var n = 0; for (var i = 0; i < 3; i++) if (g[i] !== d[i]) n++;
      return n === 1;
    });
    return hits.length === 1 ? hits[0] : d;
  }
  function fixMaterial(s) {
    return s.split(" ").map(function (tok) { return tok.indexOf("/") !== -1 ? tok : fixGrade(tok); }).join(" ");
  }

  function parseSticker(text) {
    var out = { wo: "", heat: "", material: "" };
    text = String(text || "");
    var m = text.match(/[WL]\s*[\/f|l1]\s*[O0]\s*[:;#*=.]\s*(\d{4,9})/i) || text.match(/W\s*[\/f|l1]\s*[O0]\s*(\d{4,9})/i);
    if (m) out.wo = m[1];
    var lines = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    lines.forEach(function (L) {
      // HEAT #: value. The # is often read as 4, § or *, so take what comes after the colon.
      var h = L.match(/HEAT\s*\S?\s*[:;]\s*([A-Z0-9][A-Z0-9\-\/]*)/i) || L.match(/HEAT\s*[#*§]?\s*([A-Z0-9][A-Z0-9\-\/]*)/i);
      if (h && !out.heat) out.heat = h[1].toUpperCase();
      var r = L.match(/(?:RA[WMNI]?\s*)?[MI1]\s*T\s*[RA]\s*L\s*[:;.]?\s*(\d.+)$/i) || L.match(/M\s*T\s*R\s*L\s*[:;.]?\s*(.+)$/i) || L.match(/RAW\s*MAT\w*\s*[:;.]?\s*(.+)$/i);
      if (r && !out.material) out.material = fixMaterial(r[1].replace(/^[:;.\s]+/, "").replace(/\s+/g, " ").trim().toUpperCase());
    });
    return out;
  }

  // Edit distance, used to snap a misread material to one this phone has seen before.
  function dist(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function snap(value, known) {
    if (!value) return value;
    var best = "", bestD = 99;
    (known || []).forEach(function (k) {
      var dd = dist(value.replace(/\s/g, ""), String(k).toUpperCase().replace(/\s/g, ""));
      if (dd < bestD) { bestD = dd; best = k; }
    });
    return best && bestD <= 2 && value.length >= 6 ? best : value;
  }

  // Same idea as consensus(), for any list of fields.
  function consensusOf(reads, fields) {
    var values = {}, check = {};
    fields.forEach(function (f) {
      var tally = {}, order = [];
      reads.forEach(function (r) {
        var v = r[f];
        if (!v) return;
        if (!(v in tally)) { tally[v] = 0; order.push(v); }
        tally[v]++;
      });
      var best = "", bestN = 0;
      order.forEach(function (v) { if (tally[v] > bestN) { best = v; bestN = tally[v]; } });
      values[f] = best;
      check[f] = !best || order.length > 1 || (reads.length > 1 && bestN < 2);
    });
    return { values: values, check: check };
  }

  var api = { parseTraveler: parseTraveler, parseSticker: parseSticker, snap: snap, complete: complete, merge: merge, consensus: consensus, consensusOf: consensusOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TravelerParser = api;
})(typeof self !== "undefined" ? self : this);
