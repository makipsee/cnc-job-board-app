/* Shared job board. Both CNC apps read and write the same jobs through Firebase,
   so a job saved or ticked Finished on one phone shows on every phone.
   Works offline: changes are kept on the phone and sent when the connection comes back. */
(function () {
  "use strict";
  var CONFIG = {
    apiKey: "AIzaSyAu9NTnLapJvhhf7_n5sg4-IxZV7odQZsM",
    authDomain: "cnc-board.firebaseapp.com",
    projectId: "cnc-board",
    storageBucket: "cnc-board.firebasestorage.app",
    messagingSenderId: "28205234113",
    appId: "1:28205234113:web:b42bca63a44a168d44a140"
  };
  var COL = "machines";
  var db = null, listeners = [], statusCb = null, status = "connecting", ready = null;

  function setStatus(s) { status = s; if (statusCb) statusCb(s); }
  function key(name) { return encodeURIComponent(String(name)).replace(/\./g, "%2E"); }
  function unkey(id) { try { return decodeURIComponent(id); } catch (e) { return id; } }
  function clean(job) {
    if (!job) return null;
    var out = {};
    Object.keys(job).forEach(function (k) { if (job[k] !== undefined) out[k] = job[k]; });
    return out;
  }

  function init() {
    if (ready) return ready;
    if (!window.firebase) { setStatus("off"); ready = Promise.reject(new Error("no sdk")); ready.catch(function () {}); return ready; }
    var app = firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG);
    var persist = Promise.resolve();
    if (!db) { db = app.firestore(); persist = db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); }
    ready = persist.then(function () {
      return app.auth().signInAnonymously();
    }).then(function () { return db; }, function (e) { setStatus("error"); throw e; });
    ready.catch(function () {});
    return ready;
  }

  window.SharedBoard = {
    /* onJobs(map) gets { machineName: job or null } every time anything changes. */
    start: function (onJobs, onStatus) {
      statusCb = onStatus || null;
      listeners.push(onJobs);
      var listening = false, timer = null;
      function connect() {
        if (listening) return;
        clearTimeout(timer);
        init().then(function () {
          if (listening) return;
          listening = true;
          db.collection(COL).onSnapshot({ includeMetadataChanges: true }, function (snap) {
            var map = {};
            snap.forEach(function (d) { map[unkey(d.id)] = (d.data() || {}).job || null; });
            setStatus(snap.metadata.fromCache ? "offline" : (snap.metadata.hasPendingWrites ? "sending" : "live"));
            listeners.forEach(function (f) { f(map, snap.metadata.fromCache); });
          }, function () { listening = false; setStatus("error"); timer = setTimeout(connect, 30000); });
        }, function () {
          // Could not sign in (no connection on the very first open, or Firebase not set up yet). Try again.
          ready = null; timer = setTimeout(connect, 30000);
        });
      }
      window.addEventListener("online", connect);
      connect();
    },
    status: function () { return status; },
    setJob: function (name, job) {
      return init().then(function () {
        return db.collection(COL).doc(key(name)).set({
          name: String(name), job: clean(job), updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
    },
    /* One employee's name in the shared list. An empty name removes it. */
    setPerson: function (listName, num, name) {
      return init().then(function () {
        var names = {}; names[num] = name || firebase.firestore.FieldValue.delete();
        return db.collection(COL).doc(key(listName)).set({
          name: listName, job: { names: names }, updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      });
    },
    /* Whether an employee's running machines are counted at the top of the board. 0 turns it off. */
    setCounted: function (listName, num, at) {
      return init().then(function () {
        var counted = {}; counted[num] = at || firebase.firestore.FieldValue.delete();
        return db.collection(COL).doc(key(listName)).set({
          name: listName, job: { counted: counted }, updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      });
    },
    /* One person's scrambled tool crib login (see crib.js). An empty entry removes it. */
    setLogin: function (listName, num, entry) {
      return init().then(function () {
        var logins = {}; logins[num] = entry || firebase.firestore.FieldValue.delete();
        return db.collection(COL).doc(key(listName)).set({
          name: listName, job: { logins: logins }, updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      });
    },
    setFields: function (name, fields) {
      return init().then(function () {
        var u = { updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
        Object.keys(fields).forEach(function (k) { u["job." + k] = fields[k]; });
        return db.collection(COL).doc(key(name)).update(u);
      });
    },
    setFinished: function (name, done, by) {
      return init().then(function () {
        return db.collection(COL).doc(key(name)).update({
          "job.finished": !!done,
          "job.finishedBy": done ? (by || "") : "",
          "job.finishedAt": done ? new Date().toISOString() : "",
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
    }
  };
})();
