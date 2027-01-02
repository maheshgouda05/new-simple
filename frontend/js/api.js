// ============================================================================
// Shared API, Auth Storage, UI, Toast, Modal & Formatting Utilities
// ============================================================================
const TOKEN_KEY = 'sgm_access_token';
const USER_KEY = 'sgm_user';

const GymApp = {
  get apiBase() {
    return (window.APP_CONFIG?.API_BASE_URL || 'http://localhost:5001/api').replace(/\/$/, '');
  },

  getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  },

  getStoredUser() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch {
      return null;
    }
  },

  saveSession(session, user) {
    if (session?.access_token) localStorage.setItem(TOKEN_KEY, session.access_token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  },

  clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },

  escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  safeUrl(url, fallback = '') {
    const s = String(url || '').trim();
    if (!s) return fallback;
    if (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('assets/') || s.startsWith('/')) {
      return s;
    }
    return fallback;
  },

  formatMoney(amount) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2
    }).format(Number(amount || 0));
  },

  formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(String(dateStr).length === 10 ? `${dateStr}T00:00:00` : dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  },

  formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  },

  todayISO() {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  },

  currentMonth() {
    return this.todayISO().slice(0, 7);
  },

  badge(status) {
    const s = String(status || '').toLowerCase();
    const map = {
      active: 'badge-success',
      completed: 'badge-success',
      enrolled: 'badge-success',
      pending: 'badge-warning',
      not_configured: 'badge-warning',
      expired: 'badge-danger',
      failed: 'badge-danger',
      inactive: 'badge-danger',
      cancelled: 'badge-neutral',
      revoked: 'badge-danger',
      none: 'badge-neutral',
      manual: 'badge-info',
      device: 'badge-success',
      cash: 'badge-neutral',
      online: 'badge-info'
    };
    const cls = map[s] || 'badge-neutral';
    const text = s.replace(/_/g, ' ');
    return `<span class="badge ${cls}">${this.escapeHtml(text || 'n/a')}</span>`;
  },

  toast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  },

  async request(path, { method = 'GET', body = null, auth = true } = {}) {
    const headers = {};
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (auth) {
      const token = this.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${this.apiBase}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined
    });

    let data = null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      data = await res.text();
    }

    if (!res.ok) {
      if (res.status === 401 && auth) {
        this.clearSession();
        if (!window.location.pathname.endsWith('login.html')) {
          window.location.href = 'login.html?reason=expired';
        }
      }
      const errMsg = (data && typeof data === 'object' && data.error) || `Request failed (${res.status})`;
      throw new Error(errMsg);
    }
    return data;
  },

  async downloadFile(path, fallbackFilename) {
    const res = await fetch(`${this.apiBase}${path}`, {
      headers: { Authorization: `Bearer ${this.getToken()}` }
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Download failed.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const disp = res.headers.get('content-disposition') || '';
    const match = disp.match(/filename="([^"]+)"/);
    a.download = match ? match[1] : fallbackFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Authoritative backend session check (never trusts role in localStorage!)
  async requireSession({ role = null } = {}) {
    if (!this.getToken()) {
      window.location.href = 'login.html';
      return null;
    }
    try {
      const { user, isDemo } = await this.request('/auth/me');
      if (isDemo) user.is_demo = true;
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      if (role && user.role !== role) {
        window.location.href = user.role === 'owner' ? 'owner-dashboard.html' : 'member-dashboard.html';
        return null;
      }
      this.renderAuthNav(user);
      if (user.is_demo) {
        this.renderDemoBanner();
        this.loadBranding();
      }
      return user;
    } catch {
      this.clearSession();
      window.location.href = 'login.html';
      return null;
    }
  },

  renderDemoBanner() {
    if (document.getElementById('sgm-demo-banner')) return;
    const header = document.querySelector('header.navbar');
    if (!header) return;
    const banner = document.createElement('div');
    banner.id = 'sgm-demo-banner';
    banner.className = 'demo-banner no-print';
    banner.innerHTML = `
      <div class="container demo-banner-inner">
        <div class="demo-banner-text">
          <span class="demo-pill">DEMO MODE</span>
          <span>Viewing isolated sample data — changes will <strong>not</strong> affect real gym records, settings, or payments.</span>
        </div>
        <button type="button" class="btn-reset-demo" id="sgm-reset-demo-btn">Reset Demo Data</button>
      </div>
    `;
    header.insertAdjacentElement('afterend', banner);
    banner.querySelector('#sgm-reset-demo-btn').addEventListener('click', async () => {
      if (!confirm('Reset all demo members, plans, attendance, payments, settings, announcements, and devices back to the original sample dataset?')) return;
      const btn = banner.querySelector('#sgm-reset-demo-btn');
      btn.disabled = true;
      btn.textContent = 'Resetting...';
      try {
        const res = await this.request('/owner/demo/reset', { method: 'POST' });
        this.toast(res.message || 'Demo data reset!', 'success');
        window.dispatchEvent(new CustomEvent('sgm:demo-reset'));
        if (!window.location.pathname.endsWith('owner-dashboard.html')) {
          setTimeout(() => window.location.reload(), 500);
        }
      } catch (err) {
        this.toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Reset Demo Data';
      }
    });
  },

  renderAuthNav(user) {
    const nav = document.getElementById('nav-links');
    if (!nav) return;
    const page = window.location.pathname.split('/').pop() || 'index.html';
    const act = (p) => (page === p ? 'active' : '');

    if (user.role === 'owner') {
      nav.innerHTML = `
        <a href="owner-dashboard.html" class="${act('owner-dashboard.html')}">Dashboard</a>
        <a href="membership.html" class="${act('membership.html')}">Memberships</a>
        <a href="attendance.html" class="${act('attendance.html')}">Attendance</a>
        <a href="payments.html" class="${act('payments.html')}">Payments</a>
        <a href="profile.html" class="${act('profile.html')}">Profile</a>
        <a href="index.html">Public Site</a>
        <button type="button" id="logout-btn" class="nav-cta">Logout</button>
      `;
    } else {
      nav.innerHTML = `
        <a href="member-dashboard.html" class="${act('member-dashboard.html')}">Dashboard</a>
        <a href="membership.html" class="${act('membership.html')}">Plans & Renew</a>
        <a href="attendance.html" class="${act('attendance.html')}">Attendance</a>
        <a href="payments.html" class="${act('payments.html')}">Payments</a>
        <a href="profile.html" class="${act('profile.html')}">Profile</a>
        <button type="button" id="logout-btn" class="nav-cta">Logout</button>
      `;
    }

    document.getElementById('logout-btn')?.addEventListener('click', () => this.logout());
  },

  async logout() {
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    this.clearSession();
    window.location.href = 'login.html';
  },

  async loadBranding() {
    try {
      // Send auth token when logged in as demo so demo gym settings stay isolated and reflected
      const user = this.getStoredUser();
      const useAuth = Boolean(user?.is_demo && this.getToken());
      const { gym } = await this.request('/public/gym', { auth: useAuth });
      document.querySelectorAll('[data-gym-name]').forEach((el) => {
        el.textContent = gym.gym_name || 'Simple Gym';
      });
      document.querySelectorAll('[data-gym-logo]').forEach((el) => {
        el.src = this.safeUrl(gym.logo_url, 'assets/logo.svg');
      });
      return gym;
    } catch {
      return null;
    }
  },

  setupNavToggle() {
    const toggle = document.getElementById('nav-toggle');
    const links = document.getElementById('nav-links');
    if (toggle && links) {
      toggle.addEventListener('click', () => links.classList.toggle('open'));
    }
  },

  openModal(title, html) {
    let backdrop = document.getElementById('app-modal');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'app-modal';
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3 id="app-modal-title"></h3>
            <button type="button" class="modal-close" id="app-modal-close" aria-label="Close">&times;</button>
          </div>
          <div id="app-modal-body"></div>
        </div>`;
      document.body.appendChild(backdrop);
      backdrop.querySelector('#app-modal-close').addEventListener('click', () => this.closeModal());
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.closeModal();
      });
    }
    backdrop.querySelector('#app-modal-title').textContent = title;
    backdrop.querySelector('#app-modal-body').innerHTML = html;
    backdrop.classList.add('open');
  },

  closeModal() {
    const backdrop = document.getElementById('app-modal');
    if (backdrop) backdrop.classList.remove('open');
  },

  async showReceipt(paymentId) {
    try {
      const { receipt } = await this.request(`/payments/${paymentId}/receipt`);
      const html = `
        <div class="receipt-box">
          ${receipt.is_demo ? `<div class="alert alert-warning" style="margin-bottom:0.85rem"><strong>DEMO RECEIPT:</strong> Sample record only — no real money was charged or received.</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:1rem;border-bottom:2px solid #0f172a;padding-bottom:0.75rem">
            <div>
              <h2 style="margin:0">${this.escapeHtml(receipt.gym?.gym_name || 'Gym')}</h2>
              <div class="text-sm muted">${this.escapeHtml(receipt.gym?.address || '')}</div>
              <div class="text-sm muted">${this.escapeHtml(receipt.gym?.phone || '')} · ${this.escapeHtml(receipt.gym?.email || '')}</div>
            </div>
            <div style="text-align:right">
              <strong>PAYMENT RECEIPT</strong><br>
              <span class="code-pill">${this.escapeHtml(receipt.receipt_number)}</span>
            </div>
          </div>
          <div class="receipt-row"><span>Status</span><strong>${this.badge(receipt.status)}</strong></div>
          <div class="receipt-row"><span>Member</span><span>${this.escapeHtml(receipt.member?.full_name)} (${this.escapeHtml(receipt.member?.member_code || '-')})</span></div>
          <div class="receipt-row"><span>Plan</span><span>${this.escapeHtml(receipt.plan?.name)} (${receipt.plan?.duration_months || '-'} month(s))</span></div>
          ${receipt.membership ? `<div class="receipt-row"><span>Validity</span><span>${this.formatDate(receipt.membership.start_date)} to ${this.formatDate(receipt.membership.expiry_date)}</span></div>` : ''}
          <div class="receipt-row"><span>Payment Date</span><span>${this.formatDate(receipt.payment_date)}</span></div>
          <div class="receipt-row"><span>Method</span><span style="text-transform:uppercase">${this.escapeHtml(receipt.method)}</span></div>
          ${receipt.razorpay_payment_id ? `<div class="receipt-row"><span>Transaction ID</span><span class="code-pill">${this.escapeHtml(receipt.razorpay_payment_id)}</span></div>` : ''}
          <div class="receipt-row" style="font-size:1.1rem;font-weight:800;margin-top:0.5rem">
            <span>Amount Paid</span><span>${this.formatMoney(receipt.amount)}</span>
          </div>
          ${receipt.notes ? `<div class="text-sm muted mt-2">Note: ${this.escapeHtml(receipt.notes)}</div>` : ''}
        </div>
        <div class="mt-2 no-print" style="display:flex;gap:0.5rem;justify-content:flex-end">
          <button type="button" class="btn btn-dark" onclick="window.print()">Print / Save PDF</button>
          <button type="button" class="btn btn-outline" onclick="GymApp.closeModal()">Close</button>
        </div>
      `;
      this.openModal('Payment Receipt', html);
    } catch (err) {
      this.toast(err.message, 'error');
    }
  },

  // Razorpay checkout helper (loads checkout.js dynamically only when needed)
  loadRazorpayScript() {
    return new Promise((resolve, reject) => {
      if (window.Razorpay) return resolve();
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load Razorpay checkout. Check your internet connection.'));
      document.head.appendChild(s);
    });
  },

  async startOnlinePayment(planId, onSuccess) {
    try {
      const orderData = await this.request('/payments/razorpay/order', {
        method: 'POST',
        body: { plan_id: planId }
      });
      await this.loadRazorpayScript();

      const options = {
        key: orderData.keyId,
        amount: orderData.order.amount,
        currency: orderData.order.currency,
        name: document.querySelector('[data-gym-name]')?.textContent || 'Gym Membership',
        description: `${orderData.plan.name} (${orderData.plan.duration_months} mo)`,
        order_id: orderData.order.id,
        prefill: {
          name: orderData.member.name,
          email: orderData.member.email,
          contact: orderData.member.phone
        },
        theme: { color: '#f97316' },
        handler: async (response) => {
          try {
            const verified = await this.request('/payments/razorpay/verify', {
              method: 'POST',
              body: response
            });
            this.toast(verified.message || 'Payment verified!', 'success');
            if (onSuccess) onSuccess(verified);
          } catch (verifyErr) {
            this.toast(verifyErr.message, 'error');
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        this.toast(resp.error?.description || 'Payment failed or cancelled.', 'error');
      });
      rzp.open();
    } catch (err) {
      this.toast(err.message, 'error');
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  GymApp.setupNavToggle();
});
