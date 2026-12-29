/* Makes the phone's back button close what is open (machine screen, pop-up or enlarged code)
   instead of leaving the app. Same file in both apps.
   Each open layer gets one browser history step. Back removes a step, so the top layer closes.
   Closing a layer with its own button removes its step, so Back on the board still leaves the app. */
(function () {
  "use strict";
  var host = document.getElementById("layer");
  var waiting = false; // true while a history step we removed ourselves is on its way out

  // Open layers, bottom to top. The first-run machine picker (data-lock) cannot be dismissed, so it is left out.
  function layers() {
    return Array.prototype.slice.call(document.querySelectorAll("#layer > .scrim:not([data-lock]), body > .prompt, body > .full"));
  }
  function steps() { return (history.state && history.state.layers) || 0; }
  function sync() {
    if (waiting) return;
    var open = layers().length, have = steps();
    while (have < open) { have++; history.pushState({ layers: have }, ""); }
    if (have > open) { waiting = true; history.go(open - have); }
  }
  window.addEventListener("popstate", function () {
    if (waiting) waiting = false;
    else {
      // Every layer closes when its own background is tapped, so Back does the same thing.
      var list = layers();
      while (list.length > steps()) list.pop().click();
    }
    sync();
  });

  var watch = new MutationObserver(sync);
  watch.observe(host, { childList: true });
  watch.observe(document.body, { childList: true });
  sync(); // after a reload with a screen open, its step is still there: remove it
})();
