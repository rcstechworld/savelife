/** SaveLife Email Authentication Backend
 * Script Properties:
 * SPREADSHEET_ID
 * FIREBASE_API_KEY
 * ADMIN_EMAILS - comma-separated admin email addresses
 */

const SHEET_NAME = 'Donors';

const OLD_HEADERS = [
  'Member ID', 'Firebase UID', 'Email', 'Full Name',
  "Father's Name", 'Blood Group', 'Address', 'Mobile',
  'Consent', 'Created At', 'Updated At'
];

const HEADERS = [
  'Member ID', 'Firebase UID', 'Email', 'Full Name',
  "Father's Name", 'Blood Group', 'Address', 'Mobile',
  'Consent', 'Created At', 'Updated At',
  'Last Donation Month', 'Last Donation Year', 'Never Donated Before'
];

function doGet() {
  return json_({ success: true, service: 'SaveLife API' });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const user = verifyFirebaseToken_(body.idToken);
    const action = String(body.action || '');

    let result;
    if (action === 'getProfile') result = getProfile_(user);
    else if (action === 'saveProfile') result = saveProfile_(user, body.profile || {});
    else if (action === 'listDonors') result = listDonors_(user);
    else throw new Error('Unsupported action.');

    return json_(Object.assign({ success: true }, result));
  } catch (err) {
    return json_({ success: false, error: safeError_(err) });
  }
}

function setup() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID is missing.');

  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else {
    const existing = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const isCurrentOldSchema = existing.join('|') === OLD_HEADERS.join('|');
    const isNewSchema = existing.join('|') === HEADERS.join('|');

    if (isCurrentOldSchema) {
      // Safe additive migration: existing 11 columns stay in place; new fields are appended.
      sheet.getRange(1, OLD_HEADERS.length + 1, 1, 3).setValues([HEADERS.slice(-3)]);
    } else if (!isNewSchema) {
      throw new Error(
        'Donors sheet headers do not match the expected 11-column SaveLife schema. ' +
        'Back up the sheet and share its first-row headers before running setup().'
      );
    }
  }

  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  return 'SaveLife sheet is ready.';
}

function verifyFirebaseToken_(idToken) {
  if (!idToken) throw new Error('Authentication token is missing.');

  const apiKey = PropertiesService.getScriptProperties().getProperty('FIREBASE_API_KEY');
  if (!apiKey) throw new Error('FIREBASE_API_KEY is missing.');

  const url = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='
    + encodeURIComponent(apiKey);

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({ idToken: idToken })
  });

  const data = JSON.parse(response.getContentText() || '{}');
  if (response.getResponseCode() !== 200 || !data.users || !data.users.length) {
    throw new Error('Invalid or expired login session.');
  }

  const account = data.users[0];
  if (!account.email || account.emailVerified !== true) {
    throw new Error('Please verify your email before continuing.');
  }

  return {
    uid: account.localId,
    email: String(account.email).toLowerCase()
  };
}

function getSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID is missing.');

  const sheet = SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Donor sheet not found. Run setup() after migration.');
  return sheet;
}

function isAdmin_(email) {
  const raw = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '';
  const admins = raw.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email);
}

function findRow_(sheet, uid) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;

  const uids = sheet.getRange(2, 2, last - 1, 1).getDisplayValues();
  for (let i = 0; i < uids.length; i++) {
    if (String(uids[i][0]) === uid) return i + 2;
  }
  return -1;
}

function getProfile_(user) {
  const sheet = getSheet_();
  const row = findRow_(sheet, user.uid);
  return {
    profile: row < 0 ? null : rowToProfile_(sheet, row, user)
  };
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

  const validMonths = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const validYear = /^(19|20)\\d{2}$/.test(lastDonationYear) &&
    Number(lastDonationYear) <= new Date().getFullYear();

  if (!neverDonatedBefore &&
      (!validMonths.includes(lastDonationMonth) || !validYear)) {
    throw new Error('Select your last blood donation month and year, or choose Never donated before.');
  }
  if (neverDonatedBefore && (lastDonationMonth || lastDonationYear)) {
    // Ignore stale browser values when the checkbox is selected.
  }

  if (!fullName || !fatherName || !address || !consent) {
    throw new Error('Complete all required fields and accept consent.');
  }
  if (!/^(A|B|AB|O)[+-]$/.test(bloodGroup)) {
    throw new Error('Invalid blood group.');
  }
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }

  const sheet = getSheet_();
  const row = findRow_(sheet, user.uid);
  const now = new Date();

  const memberId = row < 0
    ? 'SL' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase()
    : String(sheet.getRange(row, 1).getValue());

  const created = row < 0 ? now : sheet.getRange(row, 10).getValue();

  const values = [
    memberId, user.uid, user.email, fullName, fatherName,
    bloodGroup, address, mobile, 'Yes', created, now,
    neverDonatedBefore ? '' : lastDonationMonth,
    neverDonatedBefore ? '' : lastDonationYear,
    neverDonatedBefore ? 'Yes' : 'No'
  ];

  if (row < 0) sheet.appendRow(values);
  else sheet.getRange(row, 1, 1, HEADERS.length).setValues([values]);

  const savedRow = row < 0 ? sheet.getLastRow() : row;
  return { profile: rowToProfile_(sheet, savedRow, user) };
}

function listDonors_(user) {
  if (!isAdmin_(user.email)) throw new Error('Admin access denied.');

  const sheet = getSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return { donors: [] };

  const values = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();

  return {
    donors: values.map(row => ({
      memberId: String(row[0] || ''),
      email: String(row[2] || ''),
      fullName: String(row[3] || ''),
      fatherName: String(row[4] || ''),
      bloodGroup: String(row[5] || ''),
      address: String(row[6] || ''),
      mobile: String(row[7] || ''),
      createdAt: row[9] instanceof Date
        ? Utilities.formatDate(row[9], Session.getScriptTimeZone(), 'dd MMM yyyy')
        : String(row[9] || '')
    }))
  };
}

function rowToProfile_(sheet, row, user) {
  const r = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];

  return {
    memberId: String(r[0] || ''),
    email: user.email,
    fullName: String(r[3] || ''),
    fatherName: String(r[4] || ''),
    bloodGroup: String(r[5] || ''),
    address: String(r[6] || ''),
    mobile: String(r[7] || ''),
    consent: String(r[8] || '') === 'Yes',
    lastDonationMonth: String(r[11] || ''),
    lastDonationYear: String(r[12] || ''),
    neverDonatedBefore: String(r[13] || '') === 'Yes',
    isAdmin: isAdmin_(user.email)
  };
}

function clean_(value, max) {
  return String(value || '').replace(/[<>]/g, '').trim().slice(0, max);
}

function safeError_(err) {
  return String(err && err.message ? err.message : 'Unexpected server error.').slice(0, 220);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
