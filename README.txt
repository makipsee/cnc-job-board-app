CNC setups - standalone app
===========================

(Was called CNC job board. The web address is unchanged.)

What is in this folder: a complete web app. Nothing else to install, no accounts, no keys.
The traveler photo is read on the phone itself and never leaves it.

HOST IT (needs https, or the camera and "install" will not work)
  Easiest, free: GitHub Pages
    1. Make a free GitHub account and a new public repository.
    2. Upload everything in this folder (keep the folder layout: vendor, fonts, etc.).
    3. Repository Settings > Pages > Deploy from branch > main > Save.
    4. After a minute it gives you a link like https://yourname.github.io/reponame/
  Other options: Netlify Drop (drag this folder onto app.netlify.com/drop), or your own
  server with https.
  Note: a public repository is visible to anyone. The app holds no personal data (each
  phone keeps its own), but do not put anything private in the files.

INSTALL ON EACH PHONE
  Android (Chrome or Brave): open the link > menu > Add to Home screen (or Install app).
  iPhone / iPad: open the link in Safari > Share > Add to Home Screen.
  Open it once with a connection. That first open downloads the reader (about 10 MB).
  After that it works without a connection.

GOOD TO KNOW
  - Start setup saves the employee number set on that phone. The CNC quality app shows it as Set up by.
  - Each machine has a Setup button and a Tool crib button. Setup shows the setup barcode with
    Start setup under it. The machine then goes through these steps, on every phone with this app:
      New work order   gray, Ready for setup
      Start setup      blue, In setup
      Setup done       pink, Waiting for first piece
      Approve to run   orange, Approved (button at the top of the machine screen)
      Scanned in       green, Running (the operator taps this in the operator app)
    A scan in before approval does not skip the approval.
    While a machine is In setup, the setup barcode is the finish code: the same values with the
    Manfact qty on the end.
  - Jobs are shared (see SHARED BOARD). Settings and barcode values stay on that phone.
  - The phone's back button closes the open machine screen or enlarged code. On the board it leaves
    the app as usual. Closing this way does not save what was typed, same as Close.
  - Use Edit machines > Back up to save a file you can Restore on another phone.
  - The tool crib password and shop code are stored as plain text on that phone.
  - Share my login (Barcodes tab) sends your tool crib login to the operator app's Pull tools button.
    It is scrambled with the shop code first, because anyone can read the shared board. Never put the
    shop code in these files or on the shared board.
  - Reading is most accurate with the sheet flat, well lit and the header filling the photo.
    Boxes marked CHECK or NOT FOUND need a look before you save.

SHARED BOARD (new)
  Jobs are shared through the free Firebase project "cnc-board". A job saved on any phone, in
  either app, shows on every phone within a second or two. Each job has a Finished tick, on the
  tile and at the top of the machine screen. Anyone can tick or untick it; it shows who and when.
  Saving a new work order on that machine starts it fresh (not finished). Clear job removes it
  for everyone.
  The badge at the top says SHARED · LIVE when connected, OFFLINE · WILL SYNC without signal.
  Employee names are shared too (CNC setups, Barcodes tab). Do not put names in these files, the site is public.
  Tick Count next to a name to show how many machines that person is running at the top of the board:
  machines they scanned in that show as Running.
  Settings (employee number, operation code, tool crib, which machines you see) stay per phone.
  Jobs are matched by machine name, so keep the names the same in both apps.

UPDATING LATER
  Replace the files, then change VERSION at the top of sw.js (for example to v2) so
  phones pick up the new files.
