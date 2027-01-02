// ============================================================================
// Shared API, Theme, Icons, App Shell (Sidebar + Bottom Nav + Sheets),
// Auth Storage, Modal, Toast & Formatting Utilities
// ============================================================================
const TOKEN_KEY = 'sgm_access_token';
const USER_KEY = 'sgm_user';
const THEME_KEY = 'sgm_theme';

// Apply saved theme immediately before DOMContentLoaded to minimize flash
(function initThemeEarly() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    const theme = saved === 'dark' || saved === 'light'
      ? saved
      : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();

const ICONS = {
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
  more: '<circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  fingerprint: '<path d="M12 11a4 4 0 0 1 4 4v2"/><path d="M8 15v-1a4 4 0 0 1 8 0"/><path d="M4.5 11.5A7.5 7.5 0 0 1 19.5 11.5"/><path d="M12 15v4"/><path d="M6.5 16.5A9 9 0 0 1 6 12"/><path d="M18 16.5A9 9 0 0 0 18.5 12"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'
};

const GymApp = {
  get apiBase() {
    return (window.APP_CONFIG?.API_BASE_URL || 'http://localhost:5001/api').replace(/\/$/, '');
  },

  icon(name, cls = 'ico') {
    const paths = ICONS[name] || ICONS.more;
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  },

  // ---------- Theme Management ----------
  getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  },

  setTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage quota errors
    }
    this.syncThemeButtons();
  },

  toggleTheme() {
    this.setTheme(this.getTheme() === 'dark' ? 'light' : 'dark');
  },

  syncThemeButtons() {
    const isDark = this.getTheme() === 'dark';
    const iconSvg = this.icon(isDark ? 'sun' : 'moon', 'ico ico-sm');
    const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      if (btn.dataset.themeText === 'true') {
        btn.innerHTML = `${iconSvg}<span>${isDark ? 'Light Theme' : 'Dark Theme'}</span>`;
      } else {
        btn.innerHTML = iconSvg;
      }
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    });
  },

  mountTopThemeButton() {
    const navInner = document.querySelector('.navbar .nav-inner');
    if (!navInner || navInner.querySelector('[data-theme-toggle]')) return;

    let actions = navInner.querySelector('.nav-actions');
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'nav-actions';
      navInner.appendChild(actions);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn';
    btn.dataset.themeToggle = 'true';
    btn.addEventListener('click', () => this.toggleTheme());
    actions.appendChild(btn);
    this.syncThemeButtons();
  },

  // ---------- Session & Storage ----------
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

  // ---------- Formatting & Security ----------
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
      maximumFractionDigits: 0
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
    setTimeout(() => el.remove(), 3800);
  },

  // Auto-label tables so CSS turns them into clean cards on mobile
  autoLabelTables(root = document) {
    root.querySelectorAll('.table-wrap table').forEach((table) => {
      const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
      if (!headers.length) return;
      table.querySelectorAll('tbody tr').forEach((tr) => {
        Array.from(tr.children).forEach((td, i) => {
          if (headers[i] !== undefined && !td.hasAttribute('data-label')) {
            td.setAttribute('data-label', headers[i]);
          }
        });
      });
    });
  },

  observeTables() {
    if (this._tableObserver) return;
    this._tableObserver = new MutationObserver(() => this.autoLabelTables());
    const main = document.querySelector('main') || document.body;
    this._tableObserver.observe(main, { childList: true, subtree: true });
    this.autoLabelTables();
  },

  // ---------- HTTP Helpers ----------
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

  // ---------- Authoritative Session Check & App Shell ----------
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
      this.renderAppShell(user);
      if (user.is_demo) this.loadBranding();
      return user;
    } catch {
      this.clearSession();
      window.location.href = 'login.html';
      return null;
    }
  },

  _currentPage() {
    return window.location.pathname.split('/').pop() || 'index.html';
  },

  // Navigate to an owner tab (in-page switch when already on owner-dashboard.html)
  goOwnerTab(tab) {
    this.closeSheet();
    if (this._currentPage() === 'owner-dashboard.html' && typeof this._onOwnerTabSelect === 'function') {
      this._onOwnerTabSelect(tab);
      return;
    }
    window.location.href = `owner-dashboard.html#${tab}`;
  },

  setOwnerTabActive(tab) {
    const mapBottom = {
      overview: 'overview',
      members: 'members',
      attendance: 'attendance',
      payments: 'payments',
      plans: 'more',
      reports: 'more',
      announcements: 'more',
      devices: 'more',
      settings: 'more'
    };
    const activeBottom = mapBottom[tab] || 'more';
    document.querySelectorAll('.app-sidebar [data-owner-tab]').forEach((el) => {
      el.classList.toggle('active', el.dataset.ownerTab === tab);
    });
    document.querySelectorAll('.bottom-nav [data-bottom-key]').forEach((el) => {
      el.classList.toggle('active', el.dataset.bottomKey === activeBottom);
    });
  },

  renderAppShell(user) {
    document.body.classList.add('has-app-shell');
    const page = this._currentPage();
    const isOwner = user.role === 'owner';

    // Hide legacy desktop nav links (sidebar + bottom nav replace them with zero duplication)
    const oldNav = document.getElementById('nav-links');
    if (oldNav) oldNav.style.display = 'none';

    // Top bar compact Demo badge + Reset icon button (when demo) + Theme toggle
    const navInner = document.querySelector('.navbar .nav-inner');
    if (navInner) {
      let actions = navInner.querySelector('.nav-actions');
      if (!actions) {
        actions = document.createElement('div');
        actions.className = 'nav-actions';
        navInner.appendChild(actions);
      }
      actions.innerHTML = '';

      if (user.is_demo) {
        const pill = document.createElement('span');
        pill.className = 'demo-pill';
        pill.textContent = 'DEMO';
        actions.appendChild(pill);

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'icon-btn';
        resetBtn.title = 'Reset demo data';
        resetBtn.setAttribute('aria-label', 'Reset demo data');
        resetBtn.innerHTML = this.icon('refresh', 'ico ico-sm');
        resetBtn.addEventListener('click', () => this.confirmResetDemo());
        actions.appendChild(resetBtn);
      }

      const themeBtn = document.createElement('button');
      themeBtn.type = 'button';
      themeBtn.className = 'icon-btn';
      themeBtn.dataset.themeToggle = 'true';
      themeBtn.addEventListener('click', () => this.toggleTheme());
      actions.appendChild(themeBtn);
      this.syncThemeButtons();
    }

    // Remove existing shell elements if re-rendering
    document.getElementById('sgm-sidebar')?.remove();
    document.getElementById('sgm-bottom-nav')?.remove();

    const gymName = document.querySelector('[data-gym-name]')?.textContent || 'IronPeak Fitness';
    const logoSrc = document.querySelector('[data-gym-logo]')?.getAttribute('src') || 'assets/logo.svg';

    // 1. Desktop Left Sidebar
    const sidebar = document.createElement('aside');
    sidebar.id = 'sgm-sidebar';
    sidebar.className = 'app-sidebar no-print';

    if (isOwner) {
      const currentTab = page === 'owner-dashboard.html' ? (window.location.hash.replace('#', '') || 'overview') : '';
      sidebar.innerHTML = `
        <a href="owner-dashboard.html#overview" class="sidebar-brand">
          <img src="${this.escapeHtml(logoSrc)}" alt="Logo" data-gym-logo>
          <span data-gym-name>${this.escapeHtml(gymName)}</span>
        </a>
        ${user.is_demo ? `<div style="padding:0 0.5rem 0.45rem"><span class="demo-pill">DEMO SANDBOX</span></div>` : ''}
        <nav class="sidebar-nav" aria-label="Main navigation">
          <button type="button" class="sidebar-item ${currentTab === 'overview' ? 'active' : ''}" data-owner-tab="overview">${this.icon('home')}<span>Home</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'members' ? 'active' : ''}" data-owner-tab="members">${this.icon('users')}<span>Members</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'attendance' ? 'active' : ''}" data-owner-tab="attendance">${this.icon('calendar')}<span>Attendance</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'payments' ? 'active' : ''}" data-owner-tab="payments">${this.icon('card')}<span>Payments</span></button>
          <div class="sidebar-group-label">More</div>
          <button type="button" class="sidebar-item ${currentTab === 'plans' ? 'active' : ''}" data-owner-tab="plans">${this.icon('layers')}<span>Plans</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'reports' ? 'active' : ''}" data-owner-tab="reports">${this.icon('chart')}<span>Reports</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'announcements' ? 'active' : ''}" data-owner-tab="announcements">${this.icon('bell')}<span>Announcements</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'devices' ? 'active' : ''}" data-owner-tab="devices">${this.icon('fingerprint')}<span>Devices</span></button>
          <button type="button" class="sidebar-item ${currentTab === 'settings' ? 'active' : ''}" data-owner-tab="settings">${this.icon('settings')}<span>Settings</span></button>
          <a href="profile.html" class="sidebar-item ${page === 'profile.html' ? 'active' : ''}">${this.icon('user')}<span>Profile</span></a>
        </nav>
        <div class="sidebar-footer">
          <a href="index.html" class="sidebar-item">${this.icon('globe')}<span>Public Site</span></a>
          ${user.is_demo ? `<button type="button" class="sidebar-item" id="sb-reset-demo">${this.icon('refresh')}<span>Reset Demo</span></button>` : ''}
          <button type="button" class="sidebar-item" data-theme-toggle="true" data-theme-text="true"></button>
          <button type="button" class="sidebar-item danger" id="sb-logout">${this.icon('logout')}<span>Logout</span></button>
        </div>
      `;
      sidebar.querySelectorAll('[data-owner-tab]').forEach((btn) => {
        btn.addEventListener('click', () => this.goOwnerTab(btn.dataset.ownerTab));
      });
    } else {
      sidebar.innerHTML = `
        <a href="member-dashboard.html" class="sidebar-brand">
          <img src="${this.escapeHtml(logoSrc)}" alt="Logo" data-gym-logo>
          <span data-gym-name>${this.escapeHtml(gymName)}</span>
        </a>
        <nav class="sidebar-nav" aria-label="Member navigation">
          <a href="member-dashboard.html" class="sidebar-item ${page === 'member-dashboard.html' ? 'active' : ''}">${this.icon('home')}<span>Home</span></a>
          <a href="attendance.html" class="sidebar-item ${page === 'attendance.html' ? 'active' : ''}">${this.icon('calendar')}<span>Attendance</span></a>
          <a href="membership.html" class="sidebar-item ${page === 'membership.html' ? 'active' : ''}">${this.icon('layers')}<span>Membership</span></a>
          <a href="payments.html" class="sidebar-item ${page === 'payments.html' ? 'active' : ''}">${this.icon('card')}<span>Payments</span></a>
          <a href="profile.html" class="sidebar-item ${page === 'profile.html' ? 'active' : ''}">${this.icon('user')}<span>Profile</span></a>
        </nav>
        <div class="sidebar-footer">
          <a href="index.html" class="sidebar-item">${this.icon('globe')}<span>Public Site</span></a>
          <button type="button" class="sidebar-item" data-theme-toggle="true" data-theme-text="true"></button>
          <button type="button" class="sidebar-item danger" id="sb-logout">${this.icon('logout')}<span>Logout</span></button>
        </div>
      `;
    }

    document.body.prepend(sidebar);
    sidebar.querySelector('#sb-logout')?.addEventListener('click', () => this.logout());
    sidebar.querySelector('#sb-reset-demo')?.addEventListener('click', () => this.confirmResetDemo());
    sidebar.querySelector('[data-theme-toggle]')?.addEventListener('click', () => this.toggleTheme());

    // 2. Mobile Fixed Bottom Navigation (5 items)
    const bottomNav = document.createElement('nav');
    bottomNav.id = 'sgm-bottom-nav';
    bottomNav.className = 'bottom-nav no-print';
    bottomNav.setAttribute('aria-label', 'Bottom navigation');

    if (isOwner) {
      bottomNav.innerHTML = `
        <button type="button" class="bottom-nav-item" data-bottom-key="overview">${this.icon('home')}<span>Home</span></button>
        <button type="button" class="bottom-nav-item" data-bottom-key="members">${this.icon('users')}<span>Members</span></button>
        <button type="button" class="bottom-nav-item" data-bottom-key="attendance">${this.icon('calendar')}<span>Attendance</span></button>
        <button type="button" class="bottom-nav-item" data-bottom-key="payments">${this.icon('card')}<span>Payments</span></button>
        <button type="button" class="bottom-nav-item" data-bottom-key="more">${this.icon('menu')}<span>More</span></button>
      `;
      bottomNav.querySelectorAll('[data-bottom-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.bottomKey;
          if (key === 'more') this.openOwnerMoreSheet(user);
          else this.goOwnerTab(key);
        });
      });
      document.body.appendChild(bottomNav);

      const initialTab = page === 'owner-dashboard.html'
        ? (window.location.hash.replace('#', '') || 'overview')
        : (page === 'attendance.html' ? 'attendance' : page === 'payments.html' ? 'payments' : page === 'membership.html' ? 'plans' : 'settings');
      this.setOwnerTabActive(initialTab);
    } else {
      const act = (p) => (page === p ? 'active' : '');
      bottomNav.innerHTML = `
        <a href="member-dashboard.html" class="bottom-nav-item ${act('member-dashboard.html')}">${this.icon('home')}<span>Home</span></a>
        <a href="attendance.html" class="bottom-nav-item ${act('attendance.html')}">${this.icon('calendar')}<span>Attendance</span></a>
        <a href="membership.html" class="bottom-nav-item ${act('membership.html')}">${this.icon('layers')}<span>Membership</span></a>
        <a href="payments.html" class="bottom-nav-item ${act('payments.html')}">${this.icon('card')}<span>Payments</span></a>
        <a href="profile.html" class="bottom-nav-item ${act('profile.html')}">${this.icon('user')}<span>Profile</span></a>
      `;
      document.body.appendChild(bottomNav);
    }

    this.syncThemeButtons();
  },

  openOwnerMoreSheet(user) {
    const page = this._currentPage();
    const tab = page === 'owner-dashboard.html' ? (window.location.hash.replace('#', '') || 'overview') : '';
    const isDark = this.getTheme() === 'dark';

    const html = `
      <div class="sheet-list">
        <button type="button" class="sheet-item ${tab === 'plans' ? 'active' : ''}" data-sheet-tab="plans">${this.icon('layers')}<span>Plans &amp; Memberships</span></button>
        <button type="button" class="sheet-item ${tab === 'reports' ? 'active' : ''}" data-sheet-tab="reports">${this.icon('chart')}<span>Reports &amp; CSV</span></button>
        <button type="button" class="sheet-item ${tab === 'announcements' ? 'active' : ''}" data-sheet-tab="announcements">${this.icon('bell')}<span>Announcements</span></button>
        <button type="button" class="sheet-item ${tab === 'devices' ? 'active' : ''}" data-sheet-tab="devices">${this.icon('fingerprint')}<span>Fingerprint Devices</span></button>
        <button type="button" class="sheet-item ${tab === 'settings' ? 'active' : ''}" data-sheet-tab="settings">${this.icon('settings')}<span>Gym Settings</span></button>
        <div class="sheet-divider"></div>
        <a href="profile.html" class="sheet-item ${page === 'profile.html' ? 'active' : ''}">${this.icon('user')}<span>Profile</span></a>
        <a href="index.html" class="sheet-item">${this.icon('globe')}<span>Public Website</span></a>
        <button type="button" class="sheet-item" id="sheet-theme-toggle">${this.icon(isDark ? 'sun' : 'moon')}<span>${isDark ? 'Light Theme' : 'Dark Theme'}</span></button>
        ${user.is_demo ? `<button type="button" class="sheet-item" id="sheet-reset-demo">${this.icon('refresh')}<span>Reset Demo Data</span></button>` : ''}
        <div class="sheet-divider"></div>
        <button type="button" class="sheet-item danger" id="sheet-logout">${this.icon('logout')}<span>Logout</span></button>
      </div>
    `;
    this.openSheet('More', html);
    const sheet = document.getElementById('app-sheet');
    sheet.querySelectorAll('[data-sheet-tab]').forEach((b) => {
      b.addEventListener('click', () => this.goOwnerTab(b.dataset.sheetTab));
    });
    sheet.querySelector('#sheet-theme-toggle')?.addEventListener('click', () => {
      this.toggleTheme();
      this.closeSheet();
    });
    sheet.querySelector('#sheet-reset-demo')?.addEventListener('click', () => {
      this.closeSheet();
      this.confirmResetDemo();
    });
    sheet.querySelector('#sheet-logout')?.addEventListener('click', () => {
      this.closeSheet();
      this.logout();
    });
  },

  async confirmResetDemo() {
    const ok = await this.confirm('Reset all demo data back to the original sample showcase?', {
      title: 'Reset Demo Data',
      confirmText: 'Reset',
      danger: true
    });
    if (!ok) return;
    try {
      const res = await this.request('/owner/demo/reset', { method: 'POST' });
      this.toast(res.message || 'Demo data reset!', 'success');
      window.dispatchEvent(new CustomEvent('sgm:demo-reset'));
      if (this._currentPage() !== 'owner-dashboard.html') {
        setTimeout(() => window.location.reload(), 400);
      }
    } catch (err) {
      this.toast(err.message, 'error');
    }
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

  // ---------- Slide-Up Sheet ----------
  openSheet(title, html) {
    let backdrop = document.getElementById('app-sheet');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'app-sheet';
      backdrop.className = 'sheet-backdrop';
      backdrop.innerHTML = `
        <div class="sheet" role="dialog" aria-modal="true">
          <div class="sheet-handle"></div>
          <div class="sheet-title">
            <span id="app-sheet-title"></span>
            <button type="button" class="modal-close" id="app-sheet-close" aria-label="Close">&times;</button>
          </div>
          <div id="app-sheet-body"></div>
        </div>`;
      document.body.appendChild(backdrop);
      backdrop.querySelector('#app-sheet-close').addEventListener('click', () => this.closeSheet());
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.closeSheet();
      });
    }
    backdrop.querySelector('#app-sheet-title').textContent = title;
    backdrop.querySelector('#app-sheet-body').innerHTML = html;
    backdrop.classList.add('open');
  },

  closeSheet() {
    document.getElementById('app-sheet')?.classList.remove('open');
  },

  // ---------- Modal & Styled Confirm Dialog ----------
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
    document.getElementById('app-modal')?.classList.remove('open');
  },

  confirm(message, { title = 'Confirm', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
    return new Promise((resolve) => {
      const done = (val) => {
        this.closeModal();
        resolve(val);
      };
      this.openModal(
        title,
        `<p style="margin-bottom:1.1rem;color:var(--text-secondary)">${this.escapeHtml(message)}</p>
         <div style="display:flex;gap:0.5rem;justify-content:flex-end">
           <button type="button" class="btn btn-outline" id="sgm-confirm-no">${this.escapeHtml(cancelText)}</button>
           <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="sgm-confirm-yes">${this.escapeHtml(confirmText)}</button>
         </div>`
      );
      document.getElementById('sgm-confirm-no').addEventListener('click', () => done(false));
      document.getElementById('sgm-confirm-yes').addEventListener('click', () => done(true));
    });
  },

  // ---------- Receipt Modal ----------
  async showReceipt(paymentId) {
    try {
      const { receipt } = await this.request(`/payments/${paymentId}/receipt`);
      const html = `
        <div class="receipt-box">
          ${receipt.is_demo ? `<div class="alert alert-warning" style="margin-bottom:0.75rem"><strong>DEMO RECEIPT</strong> — Not a real transaction.</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;margin-bottom:0.75rem;border-bottom:2px solid var(--border-strong);padding-bottom:0.65rem;flex-wrap:wrap">
            <div>
              <h3 style="margin:0">${this.escapeHtml(receipt.gym?.gym_name || 'Gym')}</h3>
              <div class="text-sm muted">${this.escapeHtml(receipt.gym?.phone || '')}</div>
            </div>
            <span class="code-pill">${this.escapeHtml(receipt.receipt_number)}</span>
          </div>
          <div class="receipt-row"><span>Status</span><span>${this.badge(receipt.status)}</span></div>
          <div class="receipt-row"><span>Member</span><span>${this.escapeHtml(receipt.member?.full_name)}</span></div>
          <div class="receipt-row"><span>Plan</span><span>${this.escapeHtml(receipt.plan?.name)}</span></div>
          ${receipt.membership ? `<div class="receipt-row"><span>Validity</span><span>${this.formatDate(receipt.membership.start_date)} – ${this.formatDate(receipt.membership.expiry_date)}</span></div>` : ''}
          <div class="receipt-row"><span>Date</span><span>${this.formatDate(receipt.payment_date)}</span></div>
          <div class="receipt-row"><span>Method</span><span style="text-transform:uppercase">${this.escapeHtml(receipt.method)}</span></div>
          ${receipt.razorpay_payment_id ? `<div class="receipt-row"><span>Txn ID</span><span class="code-pill">${this.escapeHtml(receipt.razorpay_payment_id)}</span></div>` : ''}
          <div class="receipt-row" style="font-size:1.05rem;font-weight:800">
            <span>Amount</span><span>${this.formatMoney(receipt.amount)}</span>
          </div>
        </div>
        <div class="mt-2 no-print" style="display:flex;gap:0.5rem;justify-content:flex-end">
          <button type="button" class="btn btn-dark" onclick="window.print()">Print / PDF</button>
          <button type="button" class="btn btn-outline" onclick="GymApp.closeModal()">Close</button>
        </div>
      `;
      this.openModal('Receipt', html);
    } catch (err) {
      this.toast(err.message, 'error');
    }
  },

  // ---------- Razorpay Online Checkout ----------
  loadRazorpayScript() {
    return new Promise((resolve, reject) => {
      if (window.Razorpay) return resolve();
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load Razorpay checkout.'));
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
  GymApp.mountTopThemeButton();
  GymApp.observeTables();
});
