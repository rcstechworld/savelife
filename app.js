import { firebaseConfig, APPS_SCRIPT_URL } from './config.example.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const $ = (id) => document.getElementById(id);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let confirmationResult = null;
let recaptchaVerifier = null;
let currentProfile = null;
let adminDonors = [];

const setStatus = (message, type = '') => { $('status').textContent = message; $('status').className = `status ${type}`; };
const showStep = (step) => {
  ['phoneStep','otpStep','profileStep','memberStep'].forEach(id => $(id).classList.toggle('hidden', id !== step));
  $('authTitle').textContent = ({phoneStep:'Verify your mobile', otpStep:'Enter your OTP', profileStep:'Complete your profile', memberStep:'Member dashboard'})[step];
};
const cleanPhone = (value) => value.replace(/\D/g, '').slice(-10);
const validateConfig = () => {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('YOUR_') || !APPS_SCRIPT_URL || APPS_SCRIPT_URL.startsWith('YOUR_')) {
    throw new Error('Setup required: add Firebase settings and the Google Apps Script URL in config.js. See README.md.');
  }
};

async function api(action, extra = {}) {
  if (!auth.currentUser) throw new Error('Please verify your mobile number again.');
  const idToken = await auth.currentUser.getIdToken(true);
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, idToken, ...extra })
  });
  if (!response.ok) throw new Error(`Server returned ${response.status}. Please try again.`);
  const result = await response.json();
  if (!result.success) throw new Error(result.error || 'Request failed.');
  return result;
}

function renderProfile(profile) {
  currentProfile = profile;
  $('memberName').textContent = `Hello, ${profile.fullName}`;
  $('memberPhone').textContent = profile.mobile;
  const rows = [
    ['Father’s name', profile.fatherName], ['Blood group', profile.bloodGroup],
    ['Address', profile.address], ['Mobile', profile.mobile]
  ];
  $('profileSummary').innerHTML = rows.map(([label,value]) => `<div class="summary-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '')}</strong></div>`).join('');
  showStep('memberStep');
  if (profile.isAdmin) $('adminSection').classList.remove('hidden');
  else $('adminSection').classList.add('hidden');
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fillForm(profile = {}) {
  $('fullName').value = profile.fullName || '';
  $('fatherName').value = profile.fatherName || '';
  $('bloodGroup').value = profile.bloodGroup || '';
  $('address').value = profile.address || '';
  $('consent').checked = Boolean(profile.consent);
}
async function loadProfile() {
  setStatus('Checking your member profile…');
  try {
    const result = await api('getProfile');
    if (result.profile) {
      renderProfile(result.profile);
      setStatus('You are logged in.', 'success');
      if (result.profile.isAdmin) await loadAdmin();
    } else {
      fillForm();
      showStep('profileStep');
      setStatus('Your mobile is verified. Please complete your donor profile.', 'success');
    }
  } catch (error) { setStatus(error.message, 'error'); }
}

$('sendOtp').addEventListener('click', async () => {
  try {
    validateConfig();
    const phone = cleanPhone($('phone').value);
    if (!/^[6-9]\d{9}$/.test(phone)) throw new Error('Please enter a valid 10-digit Indian mobile number.');
    $('sendOtp').disabled = true;
    if (!recaptchaVerifier) {
      recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'invisible' });
    }
    confirmationResult = await signInWithPhoneNumber(auth, `+91${phone}`, recaptchaVerifier);
    showStep('otpStep');
    setStatus(`OTP sent to +91 ${phone}.`, 'success');
  } catch (error) {
    setStatus(error.message || 'Could not send OTP.', 'error');
    if (recaptchaVerifier) { try { await recaptchaVerifier.clear(); } catch {} recaptchaVerifier = null; }
  } finally { $('sendOtp').disabled = false; }
});
$('verifyOtp').addEventListener('click', async () => {
  try {
    const code = $('otp').value.trim();
    if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit OTP.');
    $('verifyOtp').disabled = true;
    await confirmationResult.confirm(code);
    $('verifiedPhone').textContent = auth.currentUser.phoneNumber;
    await loadProfile();
  } catch (error) { setStatus(error.message || 'OTP verification failed.', 'error'); }
  finally { $('verifyOtp').disabled = false; }
});
$('changePhone').addEventListener('click', async () => { confirmationResult = null; if (auth.currentUser) await signOut(auth); showStep('phoneStep'); setStatus(''); });
$('profileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const profile = {
    fullName: $('fullName').value.trim(), fatherName: $('fatherName').value.trim(),
    bloodGroup: $('bloodGroup').value, address: $('address').value.trim(), consent: $('consent').checked
  };
  if (!profile.fullName || !profile.fatherName || !profile.bloodGroup || !profile.address || !profile.consent) {
    setStatus('Please complete all required fields and accept the consent.', 'error'); return;
  }
  $('saveProfile').disabled = true;
  try {
    const result = await api('saveProfile', { profile });
    renderProfile(result.profile);
    setStatus('Your donor profile has been saved.', 'success');
    if (result.profile.isAdmin) await loadAdmin();
  } catch (error) { setStatus(error.message, 'error'); }
  finally { $('saveProfile').disabled = false; }
});
$('editProfile').addEventListener('click', () => { fillForm(currentProfile); showStep('profileStep'); setStatus('Update your details and save.'); });
$('logout').addEventListener('click', async () => { await signOut(auth); currentProfile = null; $('adminSection').classList.add('hidden'); showStep('phoneStep'); setStatus('You have been logged out.', 'success'); });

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
  const filtered = adminDonors.filter(d => (!blood || d.bloodGroup === blood) && (!q || [d.fullName,d.fatherName,d.mobile,d.address].some(v => String(v || '').toLowerCase().includes(q))));
  $('donorCount').textContent = `${filtered.length} donor${filtered.length === 1 ? '' : 's'}`;
  $('donorRows').innerHTML = filtered.length ? filtered.map(d => `<tr><td><strong>${escapeHtml(d.fullName)}</strong></td><td>${escapeHtml(d.fatherName)}</td><td><span class="blood-tag">${escapeHtml(d.bloodGroup)}</span></td><td><a href="tel:${escapeHtml(d.mobile)}">${escapeHtml(d.mobile)}</a></td><td>${escapeHtml(d.address)}</td><td>${escapeHtml(d.createdAt || '')}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-cell">No matching donors found.</td></tr>';
}
$('refreshAdmin').addEventListener('click', loadAdmin);
$('adminSearch').addEventListener('input', renderDonors);
$('adminBlood').addEventListener('change', renderDonors);

function scrollToForm() { $('register').scrollIntoView({ behavior: 'smooth' }); }
$('heroRegister').addEventListener('click', scrollToForm);
$('heroLogin').addEventListener('click', scrollToForm);
$('loginNav').addEventListener('click', scrollToForm);
onAuthStateChanged(auth, async (user) => {
  if (user) { $('verifiedPhone').textContent = user.phoneNumber || ''; await loadProfile(); }
  else { showStep('phoneStep'); }
});
try { validateConfig(); } catch (error) { setStatus(error.message, 'error'); }
