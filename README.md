# SaveLife – Blood Donation Website

A responsive static website with Firebase Phone OTP login, Google Sheets storage via Google Apps Script, member profile management and an admin-only donor directory.

## Project files

- `index.html` – website pages and forms
- `styles.css` – responsive styling
- `app.js` – Firebase OTP, member flow and admin directory
- `config.example.js` – Firebase and Apps Script configuration template
- `Code.gs` – Google Apps Script API (paste into Apps Script)

## 1. Create Firebase project and enable phone OTP

1. Open https://console.firebase.google.com/ and create a Firebase project.
2. In **Authentication → Sign-in method**, enable **Phone**.
3. In **Authentication → Settings → Authorized domains**, add your existing website hostname (for example `donors.example.com`). Add `localhost` only for local testing.
4. In **Project settings → General → Your apps**, create a Web app and copy its Firebase config values (`apiKey`, `authDomain`, `projectId`, `appId`).
5. Phone authentication uses Firebase's reCAPTCHA verification. For production, check the Firebase billing/SMS limits and configure the appropriate SMS region policy. Do not use real donor phone numbers for test accounts.

## 2. Create the Google Sheet

1. Create a Google Sheet named `SaveLife Donors`.
2. Copy the spreadsheet ID from its URL: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`.
3. Keep the sheet private. Do not publish it to the web or enable public link access.

## 3. Configure Google Apps Script backend

1. Visit https://script.google.com/ and create a new project.
2. Replace the contents of `Code.gs` with the supplied `Code.gs` file.
3. Open **Project Settings → Script Properties** and add:
   - `SPREADSHEET_ID` = your Google Sheet ID
   - `FIREBASE_API_KEY` = the Firebase Web API key for the same project
   - `ADMIN_PHONES` = comma-separated admin mobile numbers, digits only, e.g. `9876543210,9123456789`
4. In the Apps Script editor, select and run `setup()` once. Approve the requested Google Sheets permissions. It creates the `Donors` tab and header row.
5. Select **Deploy → New deployment → Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone** (the API itself verifies every Firebase ID token and checks admin phone numbers)
6. Deploy and copy the Web app URL ending in `/exec`.
7. If you change the Apps Script code later, create a new version via **Deploy → Manage deployments → Edit → New version → Deploy**.

## 4. Configure the website

1. Copy `config.example.js` to a new file named `config.js`.
2. Fill in the Firebase values and Apps Script `/exec` URL:

```js
export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_WEB_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  appId: "YOUR_FIREBASE_APP_ID"
};
export const APPS_SCRIPT_URL = "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec";
```

3. Upload `index.html`, `styles.css`, `app.js` and `config.js` to your existing static hosting. `Code.gs` stays in Google Apps Script and must not be uploaded to the public website.
4. Serve the website over HTTPS. ES modules and Firebase phone auth will not work reliably from a `file://` URL.

## 5. Local testing

From the project folder, after creating `config.js`, run a local static server, for example:

```bash
python -m http.server 8000
```

Open `http://localhost:8000` and ensure `localhost` is in Firebase's authorised domains. For real OTP delivery, Firebase project phone authentication must be configured correctly.

## 6. How it works

- A member verifies their Indian mobile number using Firebase Phone Authentication.
- The browser sends the Firebase ID token to Apps Script with each API request.
- Apps Script validates the token with Firebase Identity Toolkit before reading or writing any donor record.
- Each phone number has one donor profile. A repeat save updates that member's row instead of creating a duplicate.
- Only phone numbers listed in the `ADMIN_PHONES` Script Property can call `listDonors`.
- Donor information is stored in the private Google Sheet. The frontend does not connect directly to the Sheet.

## Security and privacy checklist before launch

- Keep the Google Sheet private; never publish or share it publicly.
- Use a dedicated admin phone number and restrict who can access that phone/SIM.
- Keep `ADMIN_PHONES` and `SPREADSHEET_ID` in Apps Script Script Properties, not in frontend files.
- Restrict Firebase API key usage where practical, configure authorised domains and SMS region policy, and monitor SMS quotas/billing.
- Add a privacy notice and a process for donor data correction/deletion before collecting real data. Collect only the details you genuinely need.
- Do not expose the admin directory publicly. Treat donor contact details as personal information and share them only with authorised coordinators for a legitimate blood request.
- This project is a donor directory, not a medical eligibility checker or emergency dispatch service. Donors must independently confirm eligibility with a qualified medical professional/hospital.

## Troubleshooting

- **OTP not sent:** Check Firebase Phone provider, authorised domain, SMS region policy, quota/billing and browser reCAPTCHA.
- **Server setup incomplete:** Recheck Apps Script Script Properties and run `setup()`.
- **Admin access denied:** Make sure the verified mobile number is included in `ADMIN_PHONES` (10 digits, comma-separated), then sign out and sign in again.
- **Changes to Apps Script not reflected:** Deploy a new version of the web app.
- **Google Apps Script response/CORS issue:** Confirm you are using the deployed `/exec` URL, not the editor URL or `/dev` URL. Host the site over HTTPS and test in a current browser.
