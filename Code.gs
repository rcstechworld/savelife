/**
 * SaveLife Email OTP API
 * Script Properties required:
 * SPREADSHEET_ID, RESEND_API_KEY, EMAIL_FROM, ADMIN_EMAILS, SESSION_SECRET
 */
const SHEET_NAME = 'Donors';
const OLD_HEADERS = [
  'Member ID', 'Firebase UID', 'Email', 'Full Name',
  "Father's Name", 'Blood Group', 'Address', 'Mobile',
  'Consent', 'Created At', 'Updated At'
];
const HEADERS = [
  'Member ID', 'Email', 'Full Name', "Father's Name", 'Blood Group',
  'Address', 'Mobile', 'Consent', 'Created At', 'Updated At',
  'Last Donation Month', 'Last Donation Year', 'Never Donated Before'
];
const OTP_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_RESEND_WAIT_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function doGet() {
  return json_({ success: true, service: 'SaveLife Email OTP API' });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = String(body.action || '');
    let result;

    if (action === 'sendOtp') result = sendOtp_(body.email);
    else if (action === 'verifyOtp') result = verifyOtp_(body.email, body.otp);
    else {
      const user = verifySession_(body.sessionToken);
      if (action === 'getProfile') result = getProfile_(user);
      else if (action === 'saveProfile') result = saveProfile_(user, body.profile || {});
      else if (action === 'listDonors') result = listDonors_(user);
      else throw new Error('Unsupported action.');
    }
    return json_(Object.assign({ success: true }, result || {}));
  } catch (err) {
    return json_({ success: false, error: safeError_(err) });
  }
}

function setup() {
  const props = PropertiesService.getScriptProperties();
  ['SPREADSHEET_ID', 'RESEND_API_KEY', 'EMAIL_FROM', 'SESSION_SECRET'].forEach(k => {
    if (!props.getProperty(k)) throw new Error(k + ' is missing in Script Properties.');
  });
  const ss = SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID'));
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else {
    const existing = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    if (existing.join('|') === OLD_HEADERS.join('|')) {
      // Keep the old Firebase UID column for audit/history; append new donation columns only.
      // New email OTP schema is created in a separate, clearly labelled layout.
      throw new Error('Your existing sheet uses the old Firebase schema. Back it up, then run migrateSheetToEmailOtp() once.');
    }
    if (existing.join('|') !== HEADERS.join('|')) {
      throw new Error('Donors headers do not match the SaveLife Email OTP schema. Back up and inspect row 1 before setup.');
    }
  }
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  return 'SaveLife Email OTP sheet is ready.';
}

function migrateSheetToEmailOtp() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID is missing.');
  const ss = SpreadsheetApp.openById(id);
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet || sheet.getLastRow() === 0) throw new Error('Donors sheet is empty or missing.');
  const existing = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  if (existing.join('|') !== OLD_HEADERS.join('|')) {
    throw new Error('Migration stopped: expected the exact previous 11-column Firebase email schema.');
  }
  const oldRows = sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, OLD_HEADERS.length).getValues()
    : [];
  const newRows = oldRows.map(r => [
    r[0], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], '', '', ''
  ]);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  if (newRows.length) sheet.getRange(2, 1, newRows.length, HEADERS.length).setValues(newRows);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  return 'Migrated ' + newRows.length + ' donor rows to the email OTP schema.';
}

function sendOtp_(emailInput) {
  const email = normalizeEmail_(emailInput);
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('RESEND_API_KEY');
  const from = props.getProperty('EMAIL_FROM');
  if (!apiKey || !from) throw new Error('Resend configuration is missing in Script Properties.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const key = 'OTP_' + sha256_(email);
    const old = JSON.parse(props.getProperty(key) || 'null');
    const now = Date.now();
    if (old && now - Number(old.sentAt || 0) < OTP_RESEND_WAIT_MS) {
      throw new Error('Please wait 60 seconds before requesting another OTP.');
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const record = {
      hash: sha256_(email + ':' + otp + ':' + props.getProperty('SESSION_SECRET')),
      expiresAt: now + OTP_TTL_MS,
      sentAt: now,
      attempts: 0
    };
    props.setProperty(key, JSON.stringify(record));

    const payload = {
      from: from,
      to: [email],
      subject: 'Your SaveLife login OTP',
      text: 'Your SaveLife verification code is ' + otp + '. It expires in 10 minutes. If you did not request this code, ignore this email.',
      html: '<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px"><h2 style="color:#b91c2c">SaveLife</h2><p>Your email verification code is:</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:16px;background:#fff5f5;border-radius:10px;text-align:center">' + otp + '</div><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p><p>Donate Blood. Spread Humanity. Save Lives.</p></div>'
    };
    const response = UrlFetchApp.fetch('https://api.resend.com/emails', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + apiKey },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const status = response.getResponseCode();
    if (status < 200 || status >= 300) {
      props.deleteProperty(key);
      let detail = '';
      try {
        const errorBody = JSON.parse(response.getContentText() || '{}');
        detail = String(errorBody.message || errorBody.name || '').slice(0, 120);
      } catch (ignore) {}
      console.error('Resend error ' + status + ': ' + response.getContentText());
      throw new Error('Resend rejected the email (HTTP ' + status + '). ' +
        (detail || 'Check the verified sender, API key and Resend logs.'));
    }
    return { message: 'OTP sent to your email. It expires in 10 minutes.' };
  } finally {
    lock.releaseLock();
  }
}

function verifyOtp_(emailInput, otpInput) {
  const email = normalizeEmail_(emailInput);
  const otp = String(otpInput || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(otp)) throw new Error('Enter the 6-digit email OTP.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const key = 'OTP_' + sha256_(email);
    const raw = props.getProperty(key);
    if (!raw) throw new Error('OTP not found. Request a new code.');
    const record = JSON.parse(raw);

    if (Date.now() > Number(record.expiresAt || 0)) {
      props.deleteProperty(key);
      throw new Error('OTP expired. Request a new code.');
    }
    if (Number(record.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      props.deleteProperty(key);
      throw new Error('Too many incorrect attempts. Request a new OTP.');
    }

    const expected = sha256_(email + ':' + otp + ':' + props.getProperty('SESSION_SECRET'));
    if (expected !== record.hash) {
      record.attempts = Number(record.attempts || 0) + 1;
      props.setProperty(key, JSON.stringify(record));
      throw new Error('Incorrect OTP. Please try again.');
    }

    props.deleteProperty(key);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const payload = { email: email, exp: expiresAt, nonce: Utilities.getUuid() };
    const encoded = Utilities.base64EncodeWebSafe(JSON.stringify(payload)).replace(/=+$/, '');
    const signature = Utilities.base64EncodeWebSafe(
      Utilities.computeHmacSha256Signature(encoded, props.getProperty('SESSION_SECRET'))
    ).replace(/=+$/, '');
    return { sessionToken: encoded + '.' + signature, email: email, expiresAt: expiresAt };
  } finally {
    lock.releaseLock();
  }
}

function verifySession_(token) {
  if (!token || String(token).indexOf('.') < 1) throw new Error('Your session has expired. Please request a new email OTP.');
  const parts = String(token).split('.');
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('SESSION_SECRET');
  if (!secret) throw new Error('SESSION_SECRET is missing.');
  const expected = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(parts[0], secret)
  ).replace(/=+$/, '');
  if (expected !== parts[1]) throw new Error('Invalid session. Please login again.');
  const payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (!payload.email || Date.now() > Number(payload.exp || 0)) throw new Error('Your session has expired. Please login again.');
  return { email: normalizeEmail_(payload.email) };
}

function normalizeEmail_(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    throw new Error('Enter a valid email address.');
  }
  return email;
}

function getSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID is missing.');
  const sheet = SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Donors sheet not found. Run setup() or the migration function.');
  return sheet;
}

function isAdmin_(email) {
  const raw = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '';
  return raw.split(',').map(v => v.trim().toLowerCase()).filter(Boolean).includes(email);
}

function findRow_(sheet, email) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const emails = sheet.getRange(2, 2, last - 1, 1).getDisplayValues();
  for (let i = 0; i < emails.length; i++) if (String(emails[i][0]).toLowerCase() === email) return i + 2;
  return -1;
}

function getProfile_(user) {
  const sheet = getSheet_();
  const row = findRow_(sheet, user.email);
  return { profile: row < 0 ? null : rowToProfile_(sheet, row, user) };
}

function saveProfile_(user, input) {
  const fullName = clean_(input.fullName, 80);
  const fatherName = clean_(input.fatherName, 80);
  const bloodGroup = clean_(input.bloodGroup, 3).toUpperCase();
  const address = clean_(input.address, 300);
  const mobile = clean_(input.mobile, 10);
  const lastDonationMonth = clean_(input.lastDonationMonth, 12);
  const lastDonationYear = clean_(input.lastDonationYear, 4);
  const neverDonatedBefore = input.neverDonatedBefore === true;
  const consent = input.consent === true;
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const validYear = /^\d{4}$/.test(lastDonationYear) &&
    Number(lastDonationYear) >= 2000 &&
    Number(lastDonationYear) <= new Date().getFullYear();

  if (!fullName || !fatherName || !address || !consent) {
    throw new Error('Complete all required fields and accept consent.');
  }
  if (!/^(A|B|AB|O)[+-]$/.test(bloodGroup)) {
    throw new Error('Select a valid blood group.');
  }
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }
  if (!neverDonatedBefore && (!months.includes(lastDonationMonth) || !validYear)) {
    throw new Error('Select your last donation month and year, or choose Never donated before.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let row;
  let sheet;
  let isNew = false;
  try {
    sheet = getSheet_();
    row = findRow_(sheet, user.email);
    const now = new Date();
    const memberId = row < 0
      ? 'SL' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase()
      : String(sheet.getRange(row, 1).getValue());
    const created = row < 0 ? now : sheet.getRange(row, 9).getValue();
    const values = [
      memberId, user.email, fullName, fatherName, bloodGroup, address, mobile,
      'Yes', created, now, neverDonatedBefore ? '' : lastDonationMonth,
      neverDonatedBefore ? '' : lastDonationYear, neverDonatedBefore ? 'Yes' : 'No'
    ];

    if (row < 0) {
      isNew = true;
      sheet.appendRow(values);
      row = sheet.getLastRow();
    } else {
      sheet.getRange(row, 1, 1, HEADERS.length).setValues([values]);
    }
  } finally {
    lock.releaseLock();
  }

  if (isNew) sendWelcomeEmail_(user.email, fullName);
  return { profile: rowToProfile_(sheet, row, user) };
}

function sendWelcomeEmail_(email, name) {
  try {
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty('RESEND_API_KEY');
    const from = props.getProperty('EMAIL_FROM');
    if (!key || !from) return;
    UrlFetchApp.fetch('https://api.resend.com/emails', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + key },
      payload: JSON.stringify({
        from: from, to: [email], subject: 'Welcome to SaveLife',
        text: 'Hello ' + name + ', welcome to the SaveLife Donor Bhaichara Community. Donate Blood. Spread Humanity. Save Lives.',
        html: '<p>Hello ' + escapeHtml_(name) + ',</p><p>Welcome to the SaveLife Donor Bhaichara Community.</p><p>Donate Blood. Spread Humanity. Save Lives.</p>'
      }),
      muteHttpExceptions: true
    });
  } catch (err) {
    console.error('Welcome email failed: ' + err);
  }
}

function listDonors_(user) {
  if (!isAdmin_(user.email)) throw new Error('Admin access denied.');
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return { donors: [] };
  const values = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
  return { donors: values.map(row => ({
    memberId: String(row[0] || ''), email: String(row[1] || ''),
    fullName: String(row[2] || ''), fatherName: String(row[3] || ''),
    bloodGroup: String(row[4] || ''), address: String(row[5] || ''),
    mobile: String(row[6] || ''), lastDonationMonth: String(row[10] || ''),
    lastDonationYear: String(row[11] || ''), neverDonatedBefore: String(row[12] || '') === 'Yes',
    createdAt: row[8] instanceof Date ? Utilities.formatDate(row[8], Session.getScriptTimeZone(), 'dd MMM yyyy') : String(row[8] || '')
  })) };
}

function rowToProfile_(sheet, row, user) {
  const r = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  return {
    memberId: String(r[0] || ''), email: user.email, fullName: String(r[2] || ''),
    fatherName: String(r[3] || ''), bloodGroup: String(r[4] || ''),
    address: String(r[5] || ''), mobile: String(r[6] || ''),
    consent: String(r[7] || '') === 'Yes',
    lastDonationMonth: String(r[10] || ''), lastDonationYear: String(r[11] || ''),
    neverDonatedBefore: String(r[12] || '') === 'Yes', isAdmin: isAdmin_(user.email)
  };
}

function clean_(value, max) {
  return String(value || '').replace(/[<>]/g, '').trim().slice(0, max);
}
function sha256_(value) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value))
  ).replace(/=+$/, '');
}
function escapeHtml_(value) {
  return String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function safeError_(err) {
  return String(err && err.message ? err.message : 'Unexpected server error.').slice(0, 220);
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
