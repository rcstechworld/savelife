# SaveLife – Blood Donation Website

Static GitHub Pages frontend with email OTP authentication through Resend, Google Apps Script API, Google Sheets donor storage, member profiles and an admin-only donor directory.

## Files
- `index.html` – website screens and forms
- `styles.css` – responsive styling
- `app.js` – email OTP, donor profile and admin directory
- `config.example.js` – public Apps Script endpoint only
- `Code.gs` – backend to deploy in Google Apps Script
- `CNAME` – custom domain

## 1. Resend setup
1. Create/sign in to your Resend account.
2. Verify a sender domain in Resend. Use a sender address on that verified domain for production.
3. Create an API key. Never put this key in frontend files or GitHub.

## 2. Google Sheet
Create a private Google Sheet and copy its spreadsheet ID. Do not publish the sheet publicly.

The `Donors` tab uses these columns:
`Member ID`, `Email`, `Full Name`, `Father's Name`, `Blood Group`, `Address`, `Mobile`, `Consent`, `Created At`, `Updated At`, `Last Donation Month`, `Last Donation Year`, `Never Donated Before`.

## 3. Apps Script configuration
1. Open https://script.google.com/ and create/open the SaveLife project.
2. Replace `Code.gs` with this package's `Code.gs`.
3. In Project Settings → Script Properties, set:
   - `SPREADSHEET_ID` = your private Google Sheet ID
   - `RESEND_API_KEY` = your Resend API key
   - `EMAIL_FROM` = sender address on your verified Resend domain, e.g. `SaveLife <donors@your-verified-domain>`
   - `ADMIN_EMAILS` = comma-separated admin email addresses
   - `SESSION_SECRET` = long random secret (at least 32 characters)
4. Back up the existing `Donors` sheet before migration.
5. If the existing sheet has the exact previous 11-column Firebase email schema, run `migrateSheetToEmailOtp()` once from Apps Script. This retains donor data while converting it to the email OTP layout. If your headers differ, stop and map them manually before migration.
6. Run `setup()` once and approve Google Sheets / external request permissions.
7. Deploy → New deployment → Web app:
   - Execute as: Me
   - Who has access: Anyone
8. Copy the `/exec` URL into `config.example.js`.
9. Whenever `Code.gs` changes, Deploy → Manage deployments → Edit → New version → Deploy.

## 4. Website deployment
1. `config.example.js` contains only the public Apps Script URL. Resend credentials stay in Script Properties.
2. Upload `index.html`, `styles.css`, `app.js`, `config.example.js`, and `CNAME` to GitHub Pages.
3. Commit and push to the configured branch.

## 5. Login and donor flow
1. Visitor enters an email address and requests an OTP.
2. Apps Script sends a six-digit OTP using Resend. OTP expires in 10 minutes; resend is rate-limited and failed attempts are limited.
3. Visitor verifies the OTP and receives a signed session token.
4. If no donor profile exists, the profile form is shown. On save, details are stored in the private Google Sheet.
5. On later logins, the donor's own profile is loaded. Admin donor directory is available only to emails in `ADMIN_EMAILS`.
6. New donor profile creation sends a welcome email through Resend.

## Security notes
- Do not commit `RESEND_API_KEY`, `SESSION_SECRET`, or spreadsheet ID.
- Keep the Google Sheet private.
- Use a verified Resend sender domain for reliable production delivery.
- The OTP session is signed server-side and expires after seven days.
- The donor directory is restricted server-side to `ADMIN_EMAILS`.
- This is a donor directory, not a medical eligibility checker or emergency dispatch service.
