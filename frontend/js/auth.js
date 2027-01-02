// Powers login.html and register.html
document.addEventListener('DOMContentLoaded', () => {
  GymApp.loadBranding();

  const showAlert = (id, msg, type = 'danger') => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = `<div class="alert alert-${type}">${GymApp.escapeHtml(msg)}</div>`;
  };

  // --- LOGIN PAGE ---
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('reason') === 'expired') {
      showAlert('login-alert', 'Your session expired. Please sign in again.', 'warning');
    }

    // Handle Supabase password recovery hash redirect (#access_token=...&type=recovery)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const recoveryToken = hashParams.get('access_token');
    if (hashParams.get('type') === 'recovery' && recoveryToken) {
      GymApp.saveSession({ access_token: recoveryToken }, null);
      document.getElementById('login-view').classList.add('hidden');
      document.getElementById('reset-view').classList.remove('hidden');
    }

    document.getElementById('show-forgot-link')?.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById('login-view').classList.add('hidden');
      document.getElementById('forgot-view').classList.remove('hidden');
    });

    document.getElementById('back-to-login-link')?.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById('forgot-view').classList.add('hidden');
      document.getElementById('login-view').classList.remove('hidden');
    });

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('login-submit');
      btn.disabled = true;
      btn.textContent = 'Signing in...';
      try {
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const data = await GymApp.request('/auth/login', {
          method: 'POST',
          body: { email, password },
          auth: false
        });
        GymApp.saveSession(data.session, data.user);
        window.location.href = data.user.role === 'owner' ? 'owner-dashboard.html' : 'member-dashboard.html';
      } catch (err) {
        showAlert('login-alert', err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sign In';
      }
    });

    // --- DEMO ADMIN LOGIN (Backend-authenticated isolated sandbox) ---
    const demoSection = document.getElementById('demo-login-section');
    const demoEmailEl = document.getElementById('demo-email-display');
    const demoPassEl = document.getElementById('demo-password-display');
    const demoLoginBtn = document.getElementById('demo-login-btn');
    const demoFillBtn = document.getElementById('demo-fill-btn');
    let demoCreds = null;

    if (demoSection) {
      GymApp.request('/auth/demo-info', { auth: false })
        .then((info) => {
          if (!info || !info.enabled) return;
          demoCreds = info;
          demoEmailEl.textContent = info.email;
          demoPassEl.textContent = info.password;
          demoSection.classList.remove('hidden');
          if (params.get('demo') === '1') {
            demoSection.classList.add('demo-highlight');
            demoSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        })
        .catch(() => {
          // If backend is unreachable, keep demo box hidden cleanly
        });

      demoFillBtn?.addEventListener('click', () => {
        if (!demoCreds) return;
        document.getElementById('login-email').value = demoCreds.email;
        document.getElementById('login-password').value = demoCreds.password;
        showAlert('login-alert', 'Demo Admin credentials filled. Click "Sign In" to authenticate via the backend.', 'info');
      });

      demoLoginBtn?.addEventListener('click', async () => {
        demoLoginBtn.disabled = true;
        demoLoginBtn.textContent = 'Starting Demo Sandbox...';
        try {
          const data = await GymApp.request('/auth/demo-login', {
            method: 'POST',
            auth: false
          });
          GymApp.saveSession(data.session, data.user);
          window.location.href = 'owner-dashboard.html';
        } catch (err) {
          showAlert('login-alert', err.message, 'danger');
        } finally {
          demoLoginBtn.disabled = false;
          demoLoginBtn.textContent = 'Demo Admin Login →';
        }
      });
    }

    document.getElementById('forgot-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('forgot-submit');
      btn.disabled = true;
      btn.textContent = 'Sending...';
      try {
        const email = document.getElementById('forgot-email').value.trim();
        const data = await GymApp.request('/auth/forgot-password', {
          method: 'POST',
          body: { email },
          auth: false
        });
        showAlert('forgot-alert', data.message, 'success');
      } catch (err) {
        showAlert('forgot-alert', err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Reset Link';
      }
    });

    document.getElementById('reset-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p1 = document.getElementById('reset-password').value;
      const p2 = document.getElementById('reset-password-confirm').value;
      if (p1 !== p2) return showAlert('reset-alert', 'Passwords do not match.', 'danger');
      const btn = document.getElementById('reset-submit');
      btn.disabled = true;
      btn.textContent = 'Updating...';
      try {
        await GymApp.request('/auth/update-password', {
          method: 'POST',
          body: { new_password: p1 }
        });
        showAlert('reset-alert', 'Password updated! Redirecting to login...', 'success');
        GymApp.clearSession();
        setTimeout(() => (window.location.href = 'login.html'), 1500);
      } catch (err) {
        showAlert('reset-alert', err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Update Password';
      }
    });
  }

  // --- REGISTER PAGE ---
  const regForm = document.getElementById('register-form');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('register-submit');
      btn.disabled = true;
      btn.textContent = 'Creating account...';
      try {
        const payload = {
          full_name: document.getElementById('reg-name').value.trim(),
          phone: document.getElementById('reg-phone').value.trim(),
          email: document.getElementById('reg-email').value.trim(),
          password: document.getElementById('reg-password').value
        };
        const data = await GymApp.request('/auth/register', {
          method: 'POST',
          body: payload,
          auth: false
        });
        if (data.session && data.user) {
          GymApp.saveSession(data.session, data.user);
          window.location.href = 'member-dashboard.html';
        } else {
          showAlert('register-alert', data.message || 'Account created! Please check your email and log in.', 'success');
          regForm.reset();
        }
      } catch (err) {
        showAlert('register-alert', err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Create Account';
      }
    });
  }
});
