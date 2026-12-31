/* Tool crib logins, locked with the shop code. Same file in CNC setups and the operator app.
   The shared board can be read by anyone who opens these public sites, so a login is only ever sent
   there scrambled (AES-GCM, key made from the shop code). The shop code stays on each phone. */
(function () {
  "use strict";
  var SALT = "cnc-board tool crib v1", ROUNDS = 600000, MIN = 10;
  var ABC = "abcdefghjkmnpqrstuvwxyz23456789"; // no i, l, o, 0 or 1: easy to mix up when typed by hand
  var keys = {};
  function norm(code) { return String(code || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function bytes(s) { return new TextEncoder().encode(s); }
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function keyFor(code) {
    code = norm(code);
    if (!keys[code]) {
      keys[code] = crypto.subtle.importKey("raw", bytes(code), "PBKDF2", false, ["deriveKey"]).then(function (k) {
        return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: bytes(SALT), iterations: ROUNDS }, k,
          { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      });
    }
    return keys[code];
  }
  window.Crib = {
    LIST: "_crib", // its entry sits next to the machines on the shared board
    ok: function (code) { return norm(code).length >= MIN; },
    newCode: function () {
      var out = "";
      while (out.length < 14) {
        if (out.length === 4 || out.length === 9) out += "-";
        var n = crypto.getRandomValues(new Uint8Array(1))[0];
        if (n < 248) out += ABC[n % 31]; // 248 = 8 x 31, so every character is equally likely
      }
      return out;
    },
    // The employee number is part of the lock, so one person's entry cannot be passed off as another's.
    lock: function (code, num, login) {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return keyFor(code).then(function (k) {
        return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: bytes(num) }, k, bytes(JSON.stringify([login.id, login.pw])));
      }).then(function (data) { return b64(iv) + "." + b64(data); });
    },
    // Fails if the shop code is not the one it was locked with.
    open: function (code, num, entry) {
      return keyFor(code).then(function (k) {
        var p = String(entry).split(".");
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(p[0]), additionalData: bytes(num) }, k, unb64(p[1]));
      }).then(function (data) {
        var v = JSON.parse(new TextDecoder().decode(data));
        return { id: v[0], pw: v[1] };
      });
    }
  };
})();
