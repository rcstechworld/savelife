# SaveLife – corrected project

This package fixes the JavaScript module/configuration conflict in the supplied `cat *` output and routes browser API calls through a Cloudflare Worker so the browser receives explicit CORS headers.

## Project files

- `index.html`, `styles.css` – public site
- `app.js`, `config.js` – browser app and API endpoint
- `Code.gs` – Google Apps Script backend
- `worker.js` – Cloudflare Worker CORS proxy
- `CNAME` – GitHub Pages custom domain

## Important: deploy the API proxy once

The browser must call the Worker, not Apps Script directly. Apps Script `ContentService` does not let you set arbitrary CORS response headers, which is why a direct browser `fetch()` can fail even when the `/exec` URL opens in a browser.

### A. Google Apps Script

1. Open your existing SaveLife Apps Script project.
2. Replace `Code.gs` with this package's `Code.gs`.
3. Keep these Script Properties:
   - `SPREADSHEET_ID` – your private Google Sheet ID
   - `RESEND_API_KEY` – Resend API key
   - `EMAIL_FROM` – sender address on your verified Resend domain, e.g. `SaveLife <donors@your-verified-domain>`
   - `ADMIN_EMAILS` – comma-separated admin email addresses (optional; leave blank if no admin)
   - `SESSION_SECRET` – random secret with at least 32 characters
4. The `Donors` tab must have exactly these 13 headers in row 1:
   `Member ID | Email | Full Name | Father's Name | Blood Group | Address | Mobile | Consent | Created At | Updated At | Last Donation Month | Last Donation Year | Never Donated Before`
5. If your sheet already has these 13 headers, do **not** run migration. Run `setup()` once.
6. Deploy > Manage deployments > Edit (pencil) > New version > Deploy.
7. Confirm the deployment is a Web app, executes as **Me**, and access is **Anyone**.
8. Copy the deployed `/exec` URL. Do not put secrets in frontend files.

### B. Cloudflare Worker (required for browser CORS)

1. In Cloudflare Dashboard, open **Workers & Pages** and create a Worker named `savelife-api`.
2. Replace its starter code with `worker.js` from this package and deploy.
3. In the Worker settings, add a **Variable** named `APPS_SCRIPT_URL` with the deployed Google Apps Script `/exec` URL. It is not a secret, but keep it in Worker configuration rather than frontend source.
4. Open the Worker **Settings > Domains & Routes** and add the custom domain:
   `api.savelife.rcstechworld.in`
   Cloudflare must manage the DNS zone for `rcstechworld.in`.
5. The Worker must be reachable at `https://api.savelife.rcstechworld.in`.

### C. GitHub Pages frontend

1. Upload/replace `index.html`, `styles.css`, `app.js`, `config.js`, and `CNAME` in the repository root.
2. `config.js` is already set to `https://api.savelife.rcstechworld.in`.
3. Commit and push to the GitHub Pages branch.
4. Wait for GitHub Pages deployment, then open `https://savelife.rcstechworld.in` in a private/incognito window or hard refresh.

## Test sequence

1. Open `https://api.savelife.rcstechworld.in` in a browser: it may show `Method not allowed`; that is expected because the proxy accepts POST/OPTIONS.
2. Open the website, request OTP, and check inbox/spam.
3. Verify OTP, save profile, log out, and log in again.
4. Confirm an admin account listed in `ADMIN_EMAILS` can see the donor directory; a non-admin cannot call `listDonors`.
5. If OTP email fails, check Apps Script Executions and Resend Logs. The backend now returns a more useful Resend rejection message.

## Safety / data notes

- Never commit `RESEND_API_KEY`, `SESSION_SECRET`, or the private Sheet ID.
- Keep the Google Sheet private.
- Back up the Donors tab before changing headers or migrating.
- The migration function only accepts the exact old 11-column Firebase schema. Do not run it on the 13-column schema.
- Donor contact information is sensitive. Restrict admin access and share details only for legitimate donation coordination.
- SaveLife is a donor directory, not an emergency medical service or medical eligibility checker.

## Git commands

```bash
git add index.html styles.css app.js config.js Code.gs worker.js README.md CNAME
git commit -m "Fix SaveLife OTP login and API integration"
git push origin main
```

If your deployment branch is not `main`, push to the configured GitHub Pages branch instead.
