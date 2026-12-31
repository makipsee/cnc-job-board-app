/* Draws QR codes in place of the old Code 128 barcodes. The app still calls
   JsBarcode(svg, value, options); this version fills the <svg> with a QR code instead.
   Uses qrcode-generator (vendor/qrcode.js, MIT). */
(function () {
  "use strict";
  window.Barcode128 = window.JsBarcode; // the real one (vendor/JsBarcode.all.min.js), for the tool crib codes
  var NS = "http://www.w3.org/2000/svg";
  window.JsBarcode = function (svg, value, opts) {
    opts = opts || {};
    value = String(value == null ? "" : value);
    if (!value) throw new Error("empty");
    var q = qrcode(0, "M");
    q.addData(value, "Byte");
    q.make();
    var n = q.getModuleCount(), quiet = 4, size = n + quiet * 2;
    var showText = opts.displayValue !== false && /^[\x20-\x7e]+$/.test(value);
    var textH = showText ? 5 : 0;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute("viewBox", "0 0 " + size + " " + (size + textH));
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.classList.add("qr");
    var bg = document.createElementNS(NS, "rect");
    bg.setAttribute("width", size); bg.setAttribute("height", size + textH); bg.setAttribute("fill", "#ffffff");
    svg.appendChild(bg);
    var d = "";
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (q.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
      }
    }
    var path = document.createElementNS(NS, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "#000000");
    svg.appendChild(path);
    if (showText) {
      var t = document.createElementNS(NS, "text");
      t.setAttribute("x", size / 2); t.setAttribute("y", size + 2);
      t.setAttribute("text-anchor", "middle"); t.setAttribute("font-size", "3.4");
      t.setAttribute("font-family", "IBM Plex Mono, monospace"); t.setAttribute("fill", "#000000");
      t.textContent = value;
      svg.appendChild(t);
    }
  };
})();
