import { API_URL } from './config.js';

const $ = (id) => document.getElementById(id);
const SESSION_KEY = 'savelife_session_token';
let sessionToken = sessionStorage.getItem(SESSION_KEY) || '';
let currentEmail = sessionStorage.getItem('savelife_email') || '';
let currentProfile = null;
let adminDonors = [];

function on(id, event, callback) {
  const element = $(id);
  if (!element) {
    console.error(`Missing HTML element: #${id}`);
    return;
  }
  element.addEventListener(event, callback);
}
const setStatus = (message, type = '') => {
  $('status').textContent = message;
  $('status').className = `status ${type}`;
};
const showStep = (step) => {
  ['authStep', 'profileStep', 'memberStep'].forEach(id => $(id).classList.toggle('hidden', id !== step));
  $('authTitle').textContent = {
    authStep: 'Email OTP Login',
    profileStep: 'Complete your donor profile',
    memberStep: 'Member dashboard'
  }[step];
};
function validateConfig() {
  if (!API_URL || !/^https:\/\//.test(API_URL) || API_URL.includes('YOUR_')) {
    throw new Error('API_URL is missing or invalid in config.js.');
  }
}
async function api(action, extra = {}) {
  let response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, sessionToken, ...extra })
    });
  } catch (error) {
    throw new Error('Cannot connect to SaveLife API. Check the API proxy URL and Cloudflare Worker deployment.');
  }
  const raw = await response.text();
  let result;
  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error(`API returned an unreadable response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(result.error || `Server returned ${response.status}.`);
  if (!result.success) throw new Error(result.error || 'Request failed.');
  return result;
}
function clearSession() {
  sessionToken = '';
  currentEmail = '';
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem('savelife_email');
}
async function sendOtp() {
  validateConfig();
  const email = $('email').value.trim().toLowerCase();
  if (!email) throw new Error('Enter your email address.');
  $('sendOtp').disabled = true;
  try {
    const result = await api('sendOtp', { email });
    currentEmail = email;
    $('otpStep').classList.remove('hidden');
    $('otp').focus();
    setStatus(result.message || 'OTP sent. Check your inbox and spam folder.', 'success');
  } finally {
    $('sendOtp').disabled = false;
  }
}
async function verifyOtp() {
  const email = $('email').value.trim().toLowerCase();
  const otp = $('otp').value.trim();
  if (!email || !/^\d{6}$/.test(otp)) {
    setStatus('Enter your email and the 6-digit OTP.', 'error');
    return;
  }
  $('verifyOtp').disabled = true;
  try {
    const result = await api('verifyOtp', { email, otp });
    sessionToken = result.sessionToken;
    currentEmail = result.email;
    sessionStorage.setItem(SESSION_KEY, sessionToken);
    sessionStorage.setItem('savelife_email', currentEmail);
    $('verifiedEmail').textContent = currentEmail;
    $('memberEmail').textContent = currentEmail;
    await loadProfile();
  } catch (error) {
    setStatus(error.message, 'error');
  } finally {
    $('verifyOtp').disabled = false;
  }
}
async function loadProfile() {
  setStatus('Checking your donor profile...');
  try {
    const result = await api('getProfile');
    if (result.profile) {
      renderProfile(result.profile);
      setStatus('You are logged in.', 'success');
      if (result.profile.isAdmin) await loadAdmin();
    } else {
      fillForm();
      $('verifiedEmail').textContent = currentEmail;
      showStep('profileStep');
      setStatus('Email verified. Please complete your donor profile.', 'success');
    }
  } catch (error) {
    if (/session|invalid/i.test(error.message)) clearSession();
    showStep('authStep');
    setStatus(error.message, 'error');
  }
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function renderProfile(profile) {
  currentProfile = profile;
  $('memberName').textContent = `Hello, ${profile.fullName}`;
  $('memberEmail').textContent = profile.email || currentEmail;
  $('memberPhone').textContent = profile.mobile || '';
  const donation = profile.neverDonatedBefore
    ? 'Never donated before'
    : `${profile.lastDonationMonth || ''} ${profile.lastDonationYear || ''}`.trim();
  const rows = [
    ['Member ID', profile.memberId], ['Email', profile.email],
    ["Father's name", profile.fatherName], ['Blood group', profile.bloodGroup],
    ['Address', profile.address], ['Mobile', profile.mobile],
    ['Last blood donation', donation]
  ];
  $('profileSummary').innerHTML = rows.map(([label, value]) =>
    `<div class="summary-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '')}</strong></div>`
  ).join('');
  showStep('memberStep');
  $('adminSection').classList.toggle('hidden', !profile.isAdmin);
}
function fillForm(profile = {}) {
  $('fullName').value = profile.fullName || '';
  $('fatherName').value = profile.fatherName || '';
  $('bloodGroup').value = profile.bloodGroup || '';
  $('address').value = profile.address || '';
  $('mobile').value = profile.mobile || '';
  $('consent').checked = Boolean(profile.consent);
  $('neverDonatedBefore').checked = Boolean(profile.neverDonatedBefore);
  $('lastDonationMonth').value = profile.lastDonationMonth || '';
  $('lastDonationYear').value = profile.lastDonationYear || '';
  $('lastDonationFields').classList.toggle('hidden', Boolean(profile.neverDonatedBefore));
}
on('emailForm', 'submit', async (event) => {
  event.preventDefault();
  try { await sendOtp(); }
  catch (error) { setStatus(error.message, 'error'); }
});
on('verifyOtp', 'click', async () => {
  try { await verifyOtp(); }
  catch (error) { setStatus(error.message || 'OTP verification failed.', 'error'); }
});
on('resendOtp', 'click', async () => {
  try { $('otp').value = ''; await sendOtp(); }
  catch (error) { setStatus(error.message, 'error'); }
});
on('otp', 'input', () => { $('otp').value = $('otp').value.replace(/\D/g, '').slice(0, 6); });
on('neverDonatedBefore', 'change', () => {
  const never = $('neverDonatedBefore').checked;
  $('lastDonationFields').classList.toggle('hidden', never);
  if (never) {
    $('lastDonationMonth').value = '';
    $('lastDonationYear').value = '';
  }
});
on('profileForm', 'submit', async (event) => {
  event.preventDefault();
  const profile = {
    fullName: $('fullName').value.trim(),
    fatherName: $('fatherName').value.trim(),
    bloodGroup: $('bloodGroup').value,
    address: $('address').value.trim(),
    mobile: $('mobile').value.replace(/\D/g, ''),
    lastDonationMonth: $('lastDonationMonth').value,
    lastDonationYear: $('lastDonationYear').value,
    neverDonatedBefore: $('neverDonatedBefore').checked,
    consent: $('consent').checked
  };
  if (!profile.fullName || !profile.fatherName || !profile.bloodGroup || !profile.address ||
      !/^[6-9]\d{9}$/.test(profile.mobile) ||
      (!profile.neverDonatedBefore && (!profile.lastDonationMonth || !profile.lastDonationYear)) ||
      !profile.consent) {
    setStatus('Complete all required fields, enter a valid 10-digit mobile number, provide last donation month/year or select never donated, and accept consent.', 'error');
    return;
  }
  $('saveProfile').disabled = true;
  try {
    const result = await api('saveProfile', { profile });
    renderProfile(result.profile);
    setStatus('Your donor profile has been saved successfully.', 'success');
    if (result.profile.isAdmin) await loadAdmin();
  } catch (error) {
    setStatus(error.message, 'error');
  } finally {
    $('saveProfile').disabled = false;
  }
});
on('editProfile', 'click', () => {
  fillForm(currentProfile);
  showStep('profileStep');
  setStatus('Update your details and save.');
});
on('logout', 'click', () => {
  clearSession();
  currentProfile = null;
  $('adminSection').classList.add('hidden');
  $('otpStep').classList.add('hidden');
  $('otp').value = '';
  $('email').value = '';
  showStep('authStep');
  setStatus('You have been logged out.', 'success');
});
async function loadAdmin() {
  try {
    const result = await api('listDonors');
    adminDonors = result.donors || [];
    renderDonors();
  } catch (error) { setStatus(`Admin directory: ${error.message}`, 'error'); }
}
function renderDonors() {
  const q = $('adminSearch').value.trim().toLowerCase();
  const blood = $('adminBlood').value;
  const filtered = adminDonors.filter(d =>
    (!blood || d.bloodGroup === blood) &&
    (!q || [d.fullName, d.fatherName, d.mobile, d.address, d.email].some(v => String(v || '').toLowerCase().includes(q)))
  );
  $('donorCount').textContent = `${filtered.length} donor${filtered.length === 1 ? '' : 's'}`;
  $('donorRows').innerHTML = filtered.length ? filtered.map(d => `
    <tr>
      <td><strong>${escapeHtml(d.fullName)}</strong></td>
      <td>${escapeHtml(d.fatherName)}</td>
      <td><span class="blood-tag">${escapeHtml(d.bloodGroup)}</span></td>
      <td><a href="tel:${escapeHtml(d.mobile)}">${escapeHtml(d.mobile)}</a></td>
      <td>${escapeHtml(d.address)}</td>
      <td>${escapeHtml(d.createdAt || '')}</td>
    </tr>`).join('') : '<tr><td colspan="6" class="empty-cell">No matching donors found.</td></tr>';
}
on('refreshAdmin', 'click', loadAdmin);
on('adminSearch', 'input', renderDonors);
on('adminBlood', 'change', renderDonors);
function scrollToForm() { $('register').scrollIntoView({ behavior: 'smooth' }); }
on('heroRegister', 'click', scrollToForm);
on('heroLogin', 'click', scrollToForm);
on('loginNav', 'click', scrollToForm);

validateConfig();
if (sessionToken) {
  $('email').value = currentEmail;
  $('verifiedEmail').textContent = currentEmail;
  $('memberEmail').textContent = currentEmail;
  loadProfile();
} else {
  showStep('authStep');
}
