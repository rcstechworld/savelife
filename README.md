# SaveLife – Blood Donation Website

A responsive static website with Firebase Email/Password login with email verification, Google Sheets storage via Google Apps Script, member profile management and an admin-only donor directory.

## Project files

- `index.html` – website pages and forms
- `styles.css` – responsive styling
- `app.js` – Firebase email authentication, donor profile and admin directory
- `config.example.js` – Firebase and Apps Script configuration template
- `Code.gs` – Google Apps Script API (paste into Apps Script)
- Donor profile records include last donation month/year or a Never Donated Before flag.

## 1. Create Firebase project and enable Email/Password authentication

1. Open https://console.firebase.google.com/ and create a Firebase project.
2. In **Authentication → Sign-in method**, enable **Email/Password**.
3. In **Authentication → Settings → Authorized domains**, add your existing website hostname (for example `donors.example.com`). Add `localhost` only for local testing.
4. In **Project settings → General → Your apps**, create a Web app and copy its Firebase config values (`apiKey`, `authDomain`, `projectId`, `appId`).
5. Email/Password authentication avoids SMS OTP billing. Enable the Email/Password provider and add your website hostname under Authorized domains.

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
   - `ADMIN_EMAILS` = comma-separated verified admin email addresses
4. In the Apps Script editor, select and run `setup()` once. Approve the requested Google Sheets permissions. It creates the `Donors` tab and header row.
5. Select **Deploy → New deployment → Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone** (the API itself verifies every Firebase ID token and checks admin email addresses)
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

- A member creates an account using email/password and verifies the email address.
- The browser sends the Firebase ID token to Apps Script with each API request.
- Apps Script validates the token with Firebase Identity Toolkit before reading or writing any donor record.
- Each Firebase UID has one donor profile. A repeat save updates that member's row instead of creating a duplicate.
- Only email addresses listed in the `ADMIN_EMAILS` Script Property can call `listDonors`.
- Donor information is stored in the private Google Sheet. The frontend does not connect directly to the Sheet.

## Security and privacy checklist before launch

- Keep the Google Sheet private; never publish or share it publicly.
- Use a dedicated admin phone number and restrict who can access that phone/SIM.
- Keep `ADMIN_EMAILS` and `SPREADSHEET_ID` in Apps Script Script Properties, not in frontend files.
- Restrict Firebase API key usage where practical, configure authorised domains and SMS region policy, and monitor SMS quotas/billing.
- Add a privacy notice and a process for donor data correction/deletion before collecting real data. Collect only the details you genuinely need.
- Do not expose the admin directory publicly. Treat donor contact details as personal information and share them only with authorised coordinators for a legitimate blood request.
- This project is a donor directory, not a medical eligibility checker or emergency dispatch service. Donors must independently confirm eligibility with a qualified medical professional/hospital.

## Troubleshooting

- **Verification email not received:** Check Firebase Email/Password provider, authorised domain, spam folder and Firebase email templates.
- **Server setup incomplete:** Recheck Apps Script Script Properties and run `setup()`.
- **Admin access denied:** Make sure the verified admin email is included in `ADMIN_EMAILS`, then sign out and sign in again.
- **Changes to Apps Script not reflected:** Deploy a new version of the web app.
- **Google Apps Script response/CORS issue:** Confirm you are using the deployed `/exec` URL, not the editor URL or `/dev` URL. Host the site over HTTPS and test in a current browser.

## Last blood donation fields

The donor profile form asks for the last blood donation month and year. If the donor has never donated, they can select **I have never donated blood before**. The backend stores these values in the `Last Donation Month`, `Last Donation Year`, and `Never Donated Before` columns.

## Sheet migration before deploying this version

1. Back up the `Donors` sheet.
2. This version's `setup()` supports an existing sheet with the exact 11-column schema from the previous SaveLife Email Authentication Backend and appends the three donation-history columns.
3. If your sheet still has the original older 9-column phone-auth schema or different headers, do not run `setup()` yet. Share the first-row header names so the migration can be mapped safely.
4. In Apps Script Script Properties, keep `SPREADSHEET_ID`, `FIREBASE_API_KEY`, and `ADMIN_EMAILS`. Do not put secrets in frontend files.
5. Deploy a new Apps Script version after updating `Code.gs`.
