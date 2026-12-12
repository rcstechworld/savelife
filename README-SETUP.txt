SAVELIFE — FRESH FREE SETUP
===========================

ARCHITECTURE
- GitHub Pages: HTML/CSS/JavaScript frontend
- Google Apps Script: backend API
- Google Sheets: private database
- No Worker, no OTP, no Resend, no paid hosting.

FILES
- Code.gs       Apps Script backend
- index.html    Website
- styles.css    Styling
- app.js        Frontend logic
- config.js     Apps Script Web App URL

A. GOOGLE SHEET
1. Create/open a Google Sheet for SaveLife.
2. Copy the Sheet ID from its URL:
   https://docs.google.com/spreadsheets/d/SHEET_ID/edit
3. Keep the sheet private. Do not publish it or share it publicly.

B. GOOGLE APPS SCRIPT
1. Open https://script.google.com and create a new project.
2. Replace Code.gs with the supplied Code.gs.
3. Project Settings > Script Properties > Add:
   SPREADSHEET_ID = your Google Sheet ID
   SESSION_SECRET = a long random secret (at least 32 random characters)
   ADMIN_EMAILS = your-admin-email@example.com
   Use comma-separated emails for multiple admins.
4. Save the project.
5. Select setup() and click Run. Authorize access.
   It creates Donors and Users tabs. It will stop if an existing tab has
   different headers; rename/back up old tabs first. It does not erase them.
6. Deploy > New deployment > Web app:
   Execute as: Me
   Who has access: Anyone
7. Deploy and copy the Web App URL ending in /exec.
8. If you change Code.gs later: Deploy > Manage deployments > Edit > New version > Deploy.

C. FRONTEND CONFIG
1. Open config.js.
2. Replace PASTE_YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL_HERE with the /exec URL.
3. Keep the URL inside the double quotes.

D. GITHUB PAGES
1. Upload index.html, styles.css, app.js and config.js to the root of:
   https://github.com/rcstechworld/savelife
2. Do NOT upload worker.js. No Worker is used.
3. Repository Settings > Pages:
   Deploy from a branch > main > /(root) > Save.
4. Wait for GitHub Pages deployment.
5. Open https://savelife.rcstechworld.in and test.

IMPORTANT TESTS
- Register one test donor with an email you control.
- Confirm a row appears in Donors and Users.
- Log out, log in again, edit profile, save.
- Confirm another ordinary account cannot see the admin directory.
- Admin directory is enabled only for email(s) in ADMIN_EMAILS.

SECURITY NOTES
- Never put SPREADSHEET_ID, SESSION_SECRET or admin secrets in frontend files.
- Only the Apps Script Web App URL belongs in config.js.
- Users sheet stores salted password hashes, not plain-text passwords.
- This sample uses repeated SHA-256 hashing because Apps Script has no built-in
  bcrypt/Argon2. It is a basic implementation, not equivalent to a dedicated
  authentication service. For sensitive/high-volume use, use a proper auth
  provider and stronger password hashing.
- Apps Script web apps are subject to Google quotas and deployment behavior.
- This frontend uses a hidden form + iframe postMessage bridge to avoid normal
  cross-origin fetch preflight. Test it in the deployed GitHub Pages domain.
  If the bridge is blocked by browser/Google deployment behavior, this exact
  no-Worker architecture will need a different supported bridge/proxy.

DATA
- Donors: donor profile fields and donor ID.
- Users: email, salt, password hash, created date.
