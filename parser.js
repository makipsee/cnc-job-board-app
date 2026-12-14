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

  var api = { parseTraveler: parseTraveler, complete: complete, merge: merge, consensus: consensus };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TravelerParser = api;
})(typeof self !== "undefined" ? self : this);
