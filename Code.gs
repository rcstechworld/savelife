/** SaveLife Google Apps Script backend.
 * Required Script Properties:
 * SPREADSHEET_ID       - ID of the Google Sheet used for donor records
 * FIREBASE_API_KEY     - Firebase Web API key for the same Firebase project
 * ADMIN_PHONES         - comma-separated admin mobile numbers, e.g. 9876543210,9123456789
 */
const SHEET_NAME = 'Donors';
const HEADERS = ['Member ID', 'Full Name', "Father's Name", 'Blood Group', 'Address', 'Mobile', 'Consent', 'Created At', 'Updated At'];

function doGet() {
  return json_({ success: true, service: 'SaveLife API', message: 'POST actions: getProfile, saveProfile, listDonors' });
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
  if (!id) throw new Error('Set SPREADSHEET_ID in Apps Script project settings first.');
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  return 'SaveLife sheet is ready.';
}

function verifyFirebaseToken_(idToken) {
  if (!idToken) throw new Error('Authentication token is missing.');
  const apiKey = PropertiesService.getScriptProperties().getProperty('FIREBASE_API_KEY');
  if (!apiKey) throw new Error('Server setup incomplete: FIREBASE_API_KEY is missing.');
  const url = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey);
  const response = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ idToken: idToken })
  });
  const data = JSON.parse(response.getContentText() || '{}');
  if (response.getResponseCode() !== 200 || !data.users || !data.users.length || !data.users[0].phoneNumber) {
    throw new Error('Your login session is invalid or expired. Please sign in again.');
  }
  const phone = String(data.users[0].phoneNumber).replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone)) throw new Error('Only valid Indian mobile accounts are supported.');
  return { phone: phone, uid: data.users[0].localId };
}

function getSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Server setup incomplete: SPREADSHEET_ID is missing.');
  const sheet = SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Donor sheet not found. Run setup() once.');
  return sheet;
}
function isAdmin_(phone) {
  const raw = PropertiesService.getScriptProperties().getProperty('ADMIN_PHONES') || '';
  const admins = raw.split(',').map(v => v.replace(/\D/g, '').slice(-10)).filter(Boolean);
  return admins.indexOf(phone) !== -1;
}
function findRow_(sheet, phone) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const phones = sheet.getRange(2, 6, last - 1, 1).getDisplayValues();
  for (let i = 0; i < phones.length; i++) if (String(phones[i][0]).replace(/\D/g, '').slice(-10) === phone) return i + 2;
  return -1;
}
function getProfile_(user) {
  const sheet = getSheet_();
  const row = findRow_(sheet, user.phone);
  return { profile: row < 0 ? null : rowToProfile_(sheet, row, user.phone, isAdmin_(user.phone)) };
}
function saveProfile_(user, input) {
  const fullName = clean_(input.fullName, 80);
  const fatherName = clean_(input.fatherName, 80);
  const bloodGroup = clean_(input.bloodGroup, 3).toUpperCase();
  const address = clean_(input.address, 300);
  const consent = input.consent === true;
  if (!fullName || !fatherName || !address || !consent) throw new Error('Please complete all required fields and accept the consent.');
  if (!/^(A|B|AB|O)[+-]$/.test(bloodGroup)) throw new Error('Please select a valid blood group.');
  const sheet = getSheet_();
  const row = findRow_(sheet, user.phone);
  const now = new Date();
  const memberId = row < 0 ? 'SL' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase() : String(sheet.getRange(row, 1).getValue());
  const created = row < 0 ? now : sheet.getRange(row, 8).getValue();
  const values = [memberId, fullName, fatherName, bloodGroup, address, user.phone, 'Yes', created, now];
  if (row < 0) sheet.appendRow(values);
  else sheet.getRange(row, 1, 1, HEADERS.length).setValues([values]);
  const savedRow = row < 0 ? sheet.getLastRow() : row;
  return { profile: rowToProfile_(sheet, savedRow, user.phone, isAdmin_(user.phone)) };
}
function listDonors_(user) {
  if (!isAdmin_(user.phone)) throw new Error('Admin access denied.');
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return { donors: [] };
  const values = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const donors = values.map(row => ({
    memberId: String(row[0] || ''), fullName: String(row[1] || ''), fatherName: String(row[2] || ''),
    bloodGroup: String(row[3] || ''), address: String(row[4] || ''), mobile: String(row[5] || ''),
    createdAt: row[7] instanceof Date ? Utilities.formatDate(row[7], Session.getScriptTimeZone(), 'dd MMM yyyy') : String(row[7] || '')
  }));
  return { donors: donors };
}
function rowToProfile_(sheet, row, phone, admin) {
  const r = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  return { memberId: String(r[0] || ''), fullName: String(r[1] || ''), fatherName: String(r[2] || ''), bloodGroup: String(r[3] || ''), address: String(r[4] || ''), mobile: phone, consent: String(r[6] || '') === 'Yes', isAdmin: admin };
}
function clean_(value, max) { return String(value || '').replace(/[<>]/g, '').trim().slice(0, max); }
function safeError_(err) { return String(err && err.message ? err.message : 'Unexpected server error.').slice(0, 220); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
