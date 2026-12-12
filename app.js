import { firebaseConfig, APPS_SCRIPT_URL } from './config.example.js';

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  onAuthStateChanged,
  signOut,
  reload
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const $ = (id) => document.getElementById(id);

function on(id, event, callback) {
  const element = $(id);

  if (!element) {
    console.error(`Missing HTML element: #${id}`);
    return;
  }

  element.addEventListener(event, callback);
}


const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

let currentProfile = null;
let adminDonors = [];
let authMode = 'register';

const setStatus = (message, type = '') => {
  $('status').textContent = message;
  $('status').className = `status ${type}`;
};

const showStep = (step) => {
  ['authStep', 'profileStep', 'memberStep'].forEach(id => {
    $(id).classList.toggle('hidden', id !== step);
  });

  $('authTitle').textContent = {
    authStep: authMode === 'register' ? 'Create your account' : 'Member login',
    profileStep: 'Complete your donor profile',
    memberStep: 'Member dashboard'
  }[step];
};

const validateConfig = () => {
  if (
    !firebaseConfig.apiKey ||
    firebaseConfig.apiKey.startsWith('YOUR_') ||
    !APPS_SCRIPT_URL ||
    APPS_SCRIPT_URL.startsWith('YOUR_')
  ) {
    throw new Error('Firebase or Google Apps Script configuration is missing.');
  }
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

async function api(action, extra = {}) {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    throw new Error('Please sign in with a verified email address.');
  }

  const idToken = await auth.currentUser.getIdToken(true);

  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    mode: 'cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify({
      action,
      idToken,
      ...extra
    })
  });

  if (!response.ok) {
    throw new Error(`Server returned ${response.status}.`);
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.error || 'Request failed.');
  }

  return result;
}

function setAuthMode(mode) {
  authMode = mode;

  $('registerMode').classList.toggle('active', mode === 'register');
  $('loginMode').classList.toggle('active', mode === 'login');

  $('authSubmit').textContent =
    mode === 'register' ? 'Create account' : 'Login';

  $('authTitle').textContent =
    mode === 'register' ? 'Create your account' : 'Member login';

  $('authHint').textContent =
    mode === 'register'
      ? 'Create an account using your email address.'
      : 'Login using your registered email and password.';

  setStatus('');
}

on('registerMode', 'click', () => setAuthMode('register'));
on('loginMode', 'click', () => setAuthMode('login'));

async function loadProfile() {
  setStatus('Checking your donor profile...');

  try {
    const result = await api('getProfile');

    if (result.profile) {
      renderProfile(result.profile);
      setStatus('You are logged in.', 'success');

      if (result.profile.isAdmin) {
        await loadAdmin();
      }
    } else {
      fillForm();
      showStep('profileStep');
      setStatus('Email verified. Please complete your donor profile.', 'success');
    }
  } catch (error) {
    setStatus(error.message, 'error');
  }
}

async function handleAuth(event) {
  event.preventDefault();

  const email = $('email').value.trim().toLowerCase();
  const password = $('password').value;

  if (!email || !password) {
    setStatus('Enter your email and password.', 'error');
    return;
  }

  $('authSubmit').disabled = true;

  try {
    validateConfig();

    if (authMode === 'register') {
      const credential = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );

      await sendEmailVerification(credential.user);

      await signOut(auth);

      setStatus(
        'Account created! Check your email and click the verification link. Then login here.',
        'success'
      );

      setAuthMode('login');
      $('email').value = email;
      $('password').value = '';
    } else {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      await reload(credential.user);

      if (!credential.user.emailVerified) {
        await sendEmailVerification(credential.user);
        await signOut(auth);

        throw new Error(
          'Your email is not verified. We sent a new verification link. Please verify and login again.'
        );
      }

      await loadProfile();
    }
  } catch (error) {
    setStatus(error.message || 'Authentication failed.', 'error');
  } finally {
    $('authSubmit').disabled = false;
  }
}

on('authForm', 'submit', handleAuth);

function renderProfile(profile) {
  currentProfile = profile;

  $('memberName').textContent = `Hello, ${profile.fullName}`;
  $('memberEmail').textContent = profile.email || '';
  $('memberPhone').textContent = profile.mobile || '';

  const rows = [
    ['Email', profile.email],
    ["Father's name", profile.fatherName],
    ['Blood group', profile.bloodGroup],
    ['Address', profile.address],
    ['Mobile', profile.mobile],
    ['Last blood donation', profile.neverDonatedBefore
      ? 'Never donated before'
      : `${profile.lastDonationMonth || ''} ${profile.lastDonationYear || ''}`.trim()]
  ];

  $('profileSummary').innerHTML = rows.map(([label, value]) =>
    `<div class="summary-row">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value || '')}</strong>
    </div>`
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
    consent: $('consent').checked
  };

  if (
    !profile.fullName ||
    !profile.fatherName ||
    !profile.bloodGroup ||
    !profile.address ||
    !/^[6-9]\d{9}$/.test(profile.mobile) ||
    !profile.consent
  ) {
    setStatus(
      'Complete all required fields, enter a valid 10-digit mobile number, provide last donation month/year or select never donated, and accept consent.',
      'error'
    );
    return;
  }

  $('saveProfile').disabled = true;

  try {
    const result = await api('saveProfile', { profile });

    renderProfile(result.profile);

    setStatus('Your donor profile has been saved successfully.', 'success');

    if (result.profile.isAdmin) {
      await loadAdmin();
    }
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

on('logout', 'click', async () => {
  await signOut(auth);
  currentProfile = null;
  $('adminSection').classList.add('hidden');
  showStep('authStep');
  setStatus('You have been logged out.', 'success');
});

async function loadAdmin() {
  try {
    const result = await api('listDonors');
    adminDonors = result.donors || [];
    renderDonors();
  } catch (error) {
    setStatus(`Admin directory: ${error.message}`, 'error');
  }
}

function renderDonors() {
  const q = $('adminSearch').value.trim().toLowerCase();
  const blood = $('adminBlood').value;

  const filtered = adminDonors.filter(d =>
    (!blood || d.bloodGroup === blood) &&
    (!q || [
      d.fullName,
      d.fatherName,
      d.mobile,
      d.address,
      d.email
    ].some(v => String(v || '').toLowerCase().includes(q)))
  );

  $('donorCount').textContent =
    `${filtered.length} donor${filtered.length === 1 ? '' : 's'}`;

  $('donorRows').innerHTML = filtered.length
    ? filtered.map(d => `
      <tr>
        <td><strong>${escapeHtml(d.fullName)}</strong></td>
        <td>${escapeHtml(d.fatherName)}</td>
        <td><span class="blood-tag">${escapeHtml(d.bloodGroup)}</span></td>
        <td><a href="tel:${escapeHtml(d.mobile)}">${escapeHtml(d.mobile)}</a></td>
        <td>${escapeHtml(d.address)}</td>
        <td>${escapeHtml(d.createdAt || '')}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="6" class="empty-cell">No matching donors found.</td></tr>';
}

on('refreshAdmin', 'click', loadAdmin);
on('adminSearch', 'input', renderDonors);
on('adminBlood', 'change', renderDonors);

function scrollToForm() {
  $('register').scrollIntoView({ behavior: 'smooth' });
}

on('heroRegister', 'click', () => {
  setAuthMode('register');
  scrollToForm();
});

on('heroLogin', 'click', () => {
  setAuthMode('login');
  scrollToForm();
});

on('loginNav', 'click', () => {
  setAuthMode('login');
  scrollToForm();
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    showStep('authStep');
    return;
  }

  if (!user.emailVerified) {
    showStep('authStep');
    setStatus('Please verify your email address before continuing.', 'error');
    return;
  }

  $('email').value = user.email || '';
  await loadProfile();
});

try {
  validateConfig();
} catch (error) {
  setStatus(error.message, 'error');
}
