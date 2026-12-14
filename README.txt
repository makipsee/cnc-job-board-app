CNC job board - standalone app
==============================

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
  - Each phone keeps its own machines, jobs and barcode values. Nothing is shared.
  - Use Edit machines > Back up to save a file you can Restore on another phone.
  - The tool crib password is stored as plain text on that phone.
  - Reading is most accurate with the sheet flat, well lit and the header filling the photo.
    Boxes marked CHECK or NOT FOUND need a look before you save.

UPDATING LATER
  Replace the files, then change VERSION at the top of sw.js (for example to v2) so
  phones pick up the new files.
