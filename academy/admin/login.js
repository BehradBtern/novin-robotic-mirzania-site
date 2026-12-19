/* =========================================================================
   Academy admin — sign-in page behaviour.

   Posts credentials to /api/auth/login; the server verifies a PBKDF2 hash and
   sets an HttpOnly signed session cookie. No credential, access code or
   "unlocked" flag is stored in the browser.
   ========================================================================= */
(function () {
  'use strict';

  var form = document.getElementById('gate-form');
  var userInput = document.getElementById('username');
  var passInput = document.getElementById('password');
  var errorBox = document.getElementById('login-error');
  var submit = document.getElementById('login-submit');
  if (!form || !userInput || !passInput || !errorBox || !submit) return;

  var busy = false;

  function adminTarget() {
    var fallback = '/academy/admin/';
    var raw = '';
    try { raw = new URL(window.location.href).searchParams.get('next') || ''; } catch (e) { return fallback; }
    if (!raw || raw.length > 512 || raw.charAt(0) !== '/' || raw.charAt(1) === '/' || raw.indexOf('\\') !== -1) return fallback;
    var parsed;
    try { parsed = new URL(raw, window.location.origin); } catch (e2) { return fallback; }
    if (parsed.origin !== window.location.origin) return fallback;
    if (parsed.pathname !== '/academy/admin' && parsed.pathname.indexOf('/academy/admin/') !== 0) return fallback;
    if (parsed.pathname === '/academy/admin/login' || parsed.pathname === '/academy/admin/login.html' ||
        parsed.pathname === '/academy/admin/login.js' || parsed.pathname === '/academy/admin/login.css') return fallback;
    return parsed.pathname + parsed.search + parsed.hash;
  }

  function setError(message) {
    errorBox.textContent = message || '';
    errorBox.hidden = !message;
  }

  function clearError() {
    if (errorBox.hidden) return;
    setError('');
    userInput.removeAttribute('aria-invalid');
    passInput.removeAttribute('aria-invalid');
  }

  function setBusy(on) {
    busy = on;
    submit.disabled = on;
    submit.textContent = on ? 'Signing in…' : 'Sign in';
    form.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  function showError(message, fields) {
    setError(message);
    userInput.removeAttribute('aria-invalid');
    passInput.removeAttribute('aria-invalid');
    (fields || []).forEach(function (el) { el.setAttribute('aria-invalid', 'true'); });
  }

  function focusAfterError() {
    if (userInput.getAttribute('aria-invalid') === 'true') { userInput.focus(); return; }
    if (passInput.getAttribute('aria-invalid') === 'true') {
      passInput.focus();
      try { passInput.select(); } catch (e) { /* ignore */ }
      return;
    }
    userInput.focus();
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (busy) return;

    var username = userInput.value.trim();
    var password = passInput.value;
    if (!username || !password) {
      var missing = [];
      if (!username) missing.push(userInput);
      if (!password) missing.push(passInput);
      showError('Enter your username and password.', missing);
      focusAfterError();
      return;
    }

    clearError();
    setBusy(true);

    var res;
    var data = null;
    try {
      res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username: username, password: password })
      });
      try { data = await res.json(); } catch (e) { data = null; }
    } catch (networkError) {
      setBusy(false);
      showError('Couldn’t reach the sign-in service. Check your connection and try again.', []);
      return;
    }

    if (res.ok && data && data.ok === true) {
      setBusy(false);
      passInput.value = '';
      window.location.replace(adminTarget());
      return;
    }

    setBusy(false);
    passInput.value = '';
    if (res.status === 429) {
      showError('Too many sign-in attempts. Wait a few minutes and try again.', []);
      userInput.focus();
    } else if (res.status === 401) {
      showError('Incorrect username or password.', [userInput, passInput]);
      focusAfterError();
    } else if (res.status === 503) {
      showError('Admin sign-in isn’t configured on this deployment yet.', []);
      userInput.focus();
    } else if (res.status === 403) {
      showError('This page can only sign in from the admin site itself.', []);
      userInput.focus();
    } else {
      showError('Sign-in didn’t go through. Try again in a moment.', []);
      userInput.focus();
    }
  });

  userInput.addEventListener('input', clearError);
  passInput.addEventListener('input', clearError);

  /* Start where the person is most likely to type. */
  if (!userInput.value) userInput.focus(); else passInput.focus();
})();
