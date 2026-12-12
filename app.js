import { API_URL } from "./config.js";

const $ = (s) => document.querySelector(s);
const tokenKey = "savelife_session";
let token = localStorage.getItem(tokenKey) || "";
let toastTimer;

function notify(message, isError = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = "toast show" + (isError ? " error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.className = "toast", 4200);
}
function setMessage(selector, message, error = false) {
  const el = $(selector); el.textContent = message; el.className = "form-note" + (error ? " error-text" : "");
}
function show(selector) { $(selector).classList.remove("hidden"); }
function hide(selector) { $(selector).classList.add("hidden"); }

function api(payload) {
  if (!API_URL || API_URL.includes("PASTE_YOUR")) {
    return Promise.reject(new Error("Please set the Apps Script Web App URL in config.js."));
  }
  return new Promise((resolve, reject) => {
    const nonce = crypto.randomUUID();
    const iframeName = "sl_frame_" + nonce.replaceAll("-", "");
    const iframe = document.createElement("iframe");
    iframe.name = iframeName; iframe.hidden = true;
    const form = document.createElement("form");
    form.method = "POST"; form.action = API_URL; form.target = iframeName; form.hidden = true;
    const input = document.createElement("input");
    input.name = "payload"; input.value = JSON.stringify({ ...payload, nonce });
    form.appendChild(input);
    const cleanup = () => { window.removeEventListener("message", onMessage); form.remove(); iframe.remove(); };
    const timeout = setTimeout(() => { cleanup(); reject(new Error("Server did not respond. Check Apps Script deployment and URL.")); }, 30000);
    function onMessage(event) {
      const data = event.data;
      if (!data || data.nonce !== nonce) return;
      clearTimeout(timeout); cleanup();
      if (data.ok) resolve(data.data);
      else reject(new Error(data.error || "Request failed."));
    }
    window.addEventListener("message", onMessage);
    document.body.append(iframe, form);
    form.submit();
  });
}

function formObject(form) { return Object.fromEntries(new FormData(form).entries()); }
function setBusy(form, busy, label) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  if (busy) { button.dataset.oldText = button.textContent; button.disabled = true; button.textContent = label || "Please wait..."; }
  else { button.disabled = false; button.textContent = button.dataset.oldText || "Submit"; }
}
function fillProfile(form, p) {
  Object.keys(p).forEach(k => {
    const field = form.elements.namedItem(k);
    if (field && field.type !== "checkbox") field.value = p[k] || "";
  });
  $("#donorIdLine").textContent = "Donor ID: " + p.donorId + " · " + p.email;
}
function showLoggedIn(p) {
  hide("#loginSection"); hide("#register"); show("#profileSection");
  fillProfile($("#profileForm"), p);
  loadAdmin();
}
function logout() {
  token = ""; localStorage.removeItem(tokenKey);
  hide("#profileSection"); hide("#adminSection"); show("#register"); show("#loginSection");
  notify("You have been logged out.");
}
async function loadAdmin() {
  try {
    const donors = await api({ action: "listDonors", token });
    $("#donorRows").innerHTML = donors.map(d => `<tr><td>${escapeHtml(d.donorId)}</td><td>${escapeHtml(d.fullName)}</td><td>${escapeHtml(d.bloodGroup)}</td><td>${escapeHtml(d.mobile)}</td><td>${escapeHtml(d.city)}</td><td>${escapeHtml(d.availableToDonate)}</td></tr>`).join("");
    show("#adminSection");
  } catch (_) { hide("#adminSection"); }
}
function escapeHtml(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

$("#registerForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget, data = formObject(form);
  if (!form.elements.consent.checked) return setMessage("#registerMessage", "Please accept the consent.", true);
  setBusy(form, true, "Creating profile...");
  try {
    const profile = { ...data }; delete profile.email; delete profile.password; delete profile.consent;
    const result = await api({ action: "register", email: data.email, password: data.password, profile });
    token = result.token; localStorage.setItem(tokenKey, token);
    form.reset(); showLoggedIn(result.profile); notify("Registration successful. Your Donor ID is " + result.profile.donorId);
  } catch (err) { setMessage("#registerMessage", err.message, true); }
  finally { setBusy(form, false); }
});

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget, data = formObject(form);
  setBusy(form, true, "Signing in...");
  try {
    const result = await api({ action: "login", email: data.email, password: data.password });
    token = result.token; localStorage.setItem(tokenKey, token);
    form.reset(); showLoggedIn(result.profile); notify("Login successful.");
  } catch (err) { setMessage("#loginMessage", err.message, true); }
  finally { setBusy(form, false); }
});

$("#profileForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget, profile = formObject(form);
  setBusy(form, true, "Saving...");
  try {
    const saved = await api({ action: "saveProfile", token, profile });
    fillProfile(form, saved); setMessage("#profileMessage", "Profile updated successfully.");
  } catch (err) { setMessage("#profileMessage", err.message, true); }
  finally { setBusy(form, false); }
});

$("#logoutBtn").addEventListener("click", logout);
$("#navLogin").addEventListener("click", () => $("#loginSection").scrollIntoView({behavior:"smooth"}));
$("#heroLogin").addEventListener("click", () => $("#loginSection").scrollIntoView({behavior:"smooth"}));

if (token) {
  api({ action: "getProfile", token })
    .then(showLoggedIn)
    .catch(() => { token = ""; localStorage.removeItem(tokenKey); });
}
