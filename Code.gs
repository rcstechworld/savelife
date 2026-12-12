/**
 * SaveLife backend — Google Apps Script + Google Sheets
 * Deploy as Web App: Execute as Me; access: Anyone.
 * Set Script Properties:
 *   SPREADSHEET_ID = your Google Sheet ID
 *   ADMIN_EMAILS = admin1@example.com,admin2@example.com
 * Run setup() once before deployment.
 */
const CONFIG = {
  DONORS_SHEET: "Donors",
  USERS_SHEET: "Users",
  SESSION_HOURS: 72,
  PASSWORD_ROUNDS: 12000,
  DONOR_HEADERS: [
    "Donor ID", "Email", "Full Name", "Father Name", "Blood Group",
    "Date of Birth", "Gender", "Mobile", "Address", "City", "State",
    "Pincode", "Last Donation Date", "Available to Donate",
    "Created At", "Updated At"
  ],
  USER_HEADERS: ["Email", "Password Salt", "Password Hash", "Created At"]
};

function doGet() {
  return HtmlService.createHtmlOutput("SaveLife API is running.");
}

/**
 * CORS-free form/iframe bridge:
 * Frontend POSTs a hidden form to this web app. The response posts the result
 * back to the top-level website using window.top.postMessage.
 */
function doPost(e) {
  let payload = {};
  let nonce = "";
  try {
    payload = JSON.parse((e && e.parameter && e.parameter.payload) || "{}");
    nonce = String(payload.nonce || "");
    const result = route_(payload);
    return bridgeResponse_({ nonce: nonce, ok: true, data: result });
  } catch (err) {
    return bridgeResponse_({
      nonce: nonce,
      ok: false,
      error: safeMessage_(err)
    });
  }
}

function bridgeResponse_(obj) {
  const json = JSON.stringify(obj).replace(/</g, "\\u003c");
  const html = '<!doctype html><html><body><script>' +
    'window.top.postMessage(' + json + ',"*");' +
    '</script>SaveLife response</body></html>';
  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function route_(p) {
  const action = String(p.action || "");
  switch (action) {
    case "register": return register_(p);
    case "login": return login_(p);
    case "getProfile": return getProfile_(p);
    case "saveProfile": return saveProfile_(p);
    case "listDonors": return listDonors_(p);
    default: throw new Error("Invalid action.");
  }
}

function setup() {
  const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id) throw new Error("Set SPREADSHEET_ID in Apps Script Project Settings first.");
  const ss = SpreadsheetApp.openById(id);
  ensureSheet_(ss, CONFIG.DONORS_SHEET, CONFIG.DONOR_HEADERS);
  ensureSheet_(ss, CONFIG.USERS_SHEET, CONFIG.USER_HEADERS);
  return "SaveLife sheets are ready.";
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    return;
  }
  const current = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), headers.length))
    .getDisplayValues()[0].slice(0, headers.length);
  if (headers.some((h, i) => current[i] !== h)) {
    throw new Error("Header mismatch in " + name + ". Rename/back up the old sheet before setup; no data was changed.");
  }
}

function register_(p) {
  const email = normalizeEmail_(p.email);
  const password = String(p.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  const profile = cleanProfile_(p.profile || {});
  if (!profile.fullName || !profile.mobile || !profile.bloodGroup) {
    throw new Error("Full name, mobile and blood group are required.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = sheet_(CONFIG.USERS_SHEET);
    if (findRow_(users, 1, email)) throw new Error("This email is already registered.");
    const salt = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
    const hash = passwordHash_(password, salt);
    users.appendRow([email, salt, hash, new Date()]);
    const donorId = "SL" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyMMdd") +
      Utilities.getUuid().replace(/-/g, "").substring(0, 6).toUpperCase();
    const now = new Date();
    const row = [
      donorId, email, profile.fullName, profile.fatherName, profile.bloodGroup,
      profile.dateOfBirth, profile.gender, profile.mobile, profile.address,
      profile.city, profile.state, profile.pincode, profile.lastDonationDate,
      profile.availableToDonate, now, now
    ];
    sheet_(CONFIG.DONORS_SHEET).appendRow(row);
    return { token: createSession_(email), profile: profileFromRow_(row) };
  } finally {
    lock.releaseLock();
  }
}

function login_(p) {
  const email = normalizeEmail_(p.email);
  const password = String(p.password || "");
  const sh = sheet_(CONFIG.USERS_SHEET);
  const rowNo = findRow_(sh, 1, email);
  if (!rowNo) throw new Error("Invalid email or password.");
  const row = sh.getRange(rowNo, 1, 1, 4).getValues()[0];
  const actual = passwordHash_(password, String(row[1]));
  if (!constantTimeEqual_(actual, String(row[2]))) throw new Error("Invalid email or password.");
  return { token: createSession_(email), profile: getProfileByEmail_(email) };
}

function getProfile_(p) {
  const email = verifySession_(p.token);
  return getProfileByEmail_(email);
}

function saveProfile_(p) {
  const email = verifySession_(p.token);
  const profile = cleanProfile_(p.profile || {});
  if (!profile.fullName || !profile.mobile || !profile.bloodGroup) {
    throw new Error("Full name, mobile and blood group are required.");
  }
  const sh = sheet_(CONFIG.DONORS_SHEET);
  const rowNo = findRow_(sh, 2, email);
  if (!rowNo) throw new Error("Donor profile not found.");
  const existing = sh.getRange(rowNo, 1, 1, CONFIG.DONOR_HEADERS.length).getValues()[0];
  const row = [
    existing[0], email, profile.fullName, profile.fatherName, profile.bloodGroup,
    profile.dateOfBirth, profile.gender, profile.mobile, profile.address,
    profile.city, profile.state, profile.pincode, profile.lastDonationDate,
    profile.availableToDonate, existing[14] || new Date(), new Date()
  ];
  sh.getRange(rowNo, 1, 1, row.length).setValues([row]);
  return profileFromRow_(row);
}

function listDonors_(p) {
  const email = verifySession_(p.token);
  const admins = (PropertiesService.getScriptProperties().getProperty("ADMIN_EMAILS") || "")
    .split(",").map(normalizeEmail_).filter(Boolean);
  if (admins.indexOf(email) === -1) throw new Error("Admin access required.");
  const sh = sheet_(CONFIG.DONORS_SHEET);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, CONFIG.DONOR_HEADERS.length)
    .getValues().map(profileFromRow_);
}

function getProfileByEmail_(email) {
  const sh = sheet_(CONFIG.DONORS_SHEET);
  const rowNo = findRow_(sh, 2, email);
  if (!rowNo) throw new Error("Donor profile not found.");
  return profileFromRow_(sh.getRange(rowNo, 1, 1, CONFIG.DONOR_HEADERS.length).getValues()[0]);
}

function profileFromRow_(r) {
  return {
    donorId: String(r[0] || ""), email: String(r[1] || ""),
    fullName: String(r[2] || ""), fatherName: String(r[3] || ""),
    bloodGroup: String(r[4] || ""), dateOfBirth: dateValue_(r[5]),
    gender: String(r[6] || ""), mobile: String(r[7] || ""),
    address: String(r[8] || ""), city: String(r[9] || ""),
    state: String(r[10] || ""), pincode: String(r[11] || ""),
    lastDonationDate: dateValue_(r[12]), availableToDonate: String(r[13] || "Yes"),
    createdAt: dateValue_(r[14]), updatedAt: dateValue_(r[15])
  };
}

function cleanProfile_(p) {
  const fields = ["fullName","fatherName","bloodGroup","dateOfBirth","gender","mobile",
    "address","city","state","pincode","lastDonationDate","availableToDonate"];
  const o = {};
  fields.forEach(k => o[k] = String(p[k] == null ? "" : p[k]).trim().substring(0, 500));
  o.availableToDonate = o.availableToDonate === "No" ? "No" : "Yes";
  return o;
}

function createSession_(email) {
  const expires = Date.now() + CONFIG.SESSION_HOURS * 3600000;
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({ e: email, x: expires }));
  const secret = PropertiesService.getScriptProperties().getProperty("SESSION_SECRET");
  if (!secret) throw new Error("Set SESSION_SECRET in Script Properties.");
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret));
  return payload + "." + sig;
}

function verifySession_(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) throw new Error("Please log in again.");
  const secret = PropertiesService.getScriptProperties().getProperty("SESSION_SECRET");
  if (!secret) throw new Error("Server configuration error.");
  const expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], secret));
  if (!constantTimeEqual_(expected, parts[1])) throw new Error("Invalid session. Please log in again.");
  const data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (!data.e || Date.now() > Number(data.x)) throw new Error("Session expired. Please log in again.");
  return normalizeEmail_(data.e);
}

function passwordHash_(password, salt) {
  let value = salt + password;
  for (let i = 0; i < CONFIG.PASSWORD_ROUNDS; i++) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
    value = Utilities.base64EncodeWebSafe(bytes);
  }
  return value;
}

function constantTimeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sheet_(name) {
  const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id) throw new Error("SPREADSHEET_ID is not configured.");
  const sh = SpreadsheetApp.openById(id).getSheetByName(name);
  if (!sh) throw new Error("Missing sheet " + name + ". Run setup() first.");
  return sh;
}

function findRow_(sh, col, value) {
  if (sh.getLastRow() < 2) return 0;
  const values = sh.getRange(2, col, sh.getLastRow() - 1, 1).getDisplayValues();
  const target = String(value).toLowerCase();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).toLowerCase() === target) return i + 2;
  }
  return 0;
}

function normalizeEmail_(v) { return String(v || "").trim().toLowerCase(); }
function dateValue_(v) {
  if (!v) return "";
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd") : String(v);
}
function safeMessage_(err) {
  const msg = String(err && err.message || err || "Unexpected error");
  return msg.substring(0, 240);
}
