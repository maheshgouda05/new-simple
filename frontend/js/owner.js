// Powers owner-dashboard.html (Full single-gym owner administration)
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession({ roles: ['owner', 'admin'] });
  if (!user) return;
  const isOwnerOnly = user.role === 'owner';

  let cachedMembers = [];
  let cachedPlans = [];
  let cachedDevices = [];

  // ---------- Tab Navigation (Synced with Sidebar & Mobile Bottom Nav) ----------
  const TAB_TITLES = {
    overview: 'Overview',
    members: 'Members',
    plans: 'Plans',
    attendance: 'Attendance',
    payments: 'Payments',
    reports: 'Reports',
    admins: 'Owners & Admins',
    settings: 'Settings',
    announcements: 'Announcements',
    devices: 'Devices'
  };

  const OWNER_ONLY_TABS = new Set(['admins', 'settings']);

  const switchTab = (tabName) => {
    let valid = TAB_TITLES[tabName] ? tabName : 'overview';
    if (OWNER_ONLY_TABS.has(valid) && !isOwnerOnly) {
      GymApp.toast('Owner access required.', 'error');
      valid = 'overview';
    }
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${valid}`);
    });
    const titleEl = document.getElementById('owner-page-title');
    if (titleEl) {
      titleEl.textContent = TAB_TITLES[valid];
    }
    GymApp.setOwnerTabActive(valid);
    history.replaceState(null, '', `#${valid}`);
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (valid === 'overview') loadOverview();
    if (valid === 'members') loadMembers();
    if (valid === 'plans') { loadPlans(); loadMemberships(); }
    if (valid === 'attendance') { populateMemberSelects(); loadAttendance(); }
    if (valid === 'payments') { populateMemberSelects(); populatePlanSelects(); loadPayments(); }
    if (valid === 'admins' && isOwnerOnly) { loadOwners(); loadAdmins(); }
    if (valid === 'settings' && isOwnerOnly) loadSettings();
    if (valid === 'announcements') loadAnnouncements();
    if (valid === 'devices') { populateMemberSelects(); loadDevices(); }
  };

  GymApp._onOwnerTabSelect = switchTab;

  document.querySelectorAll('[data-switch-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.switchTab));
  });

  // Mobile FAB Quick Actions Slide-Up Sheet
  document.getElementById('owner-fab')?.addEventListener('click', () => {
    GymApp.openSheet(
      'Quick Actions',
      `<div class="sheet-list">
        <button type="button" class="sheet-item" id="qa-add-member">${GymApp.icon('userPlus')}<span>Add Member</span></button>
        <button type="button" class="sheet-item" id="qa-attendance">${GymApp.icon('calendar')}<span>Mark Attendance</span></button>
        <button type="button" class="sheet-item" id="qa-payment">${GymApp.icon('card')}<span>Record Cash Payment</span></button>
        <button type="button" class="sheet-item" id="qa-assign">${GymApp.icon('layers')}<span>Assign / Renew Plan</span></button>
        <button type="button" class="sheet-item" id="qa-announcement">${GymApp.icon('bell')}<span>Post Announcement</span></button>
      </div>`
    );
    document.getElementById('qa-add-member').addEventListener('click', () => { GymApp.closeSheet(); openAddMemberModal(); });
    document.getElementById('qa-attendance').addEventListener('click', () => { GymApp.closeSheet(); switchTab('attendance'); });
    document.getElementById('qa-payment').addEventListener('click', () => { GymApp.closeSheet(); switchTab('payments'); });
    document.getElementById('qa-assign').addEventListener('click', () => { GymApp.closeSheet(); openAssignMembershipModal(); });
    document.getElementById('qa-announcement').addEventListener('click', () => { GymApp.closeSheet(); switchTab('announcements'); });
  });

  // Set default dates
  document.getElementById('att-date').value = GymApp.todayISO();
  document.getElementById('att-filter-date').value = GymApp.todayISO();
  document.getElementById('att-filter-month').value = '';
  document.getElementById('pay-date').value = GymApp.todayISO();
  document.getElementById('report-month').value = GymApp.currentMonth();

  // Quick action buttons
  document.getElementById('quick-add-member').addEventListener('click', () => openAddMemberModal());
  document.getElementById('btn-add-member').addEventListener('click', () => openAddMemberModal());
  document.getElementById('quick-mark-attendance').addEventListener('click', () => switchTab('attendance'));
  document.getElementById('quick-record-payment').addEventListener('click', () => switchTab('payments'));
  document.getElementById('btn-add-plan').addEventListener('click', () => openPlanModal());
  document.getElementById('btn-assign-membership').addEventListener('click', () => openAssignMembershipModal());

  // ---------- Helpers ----------
  async function ensureMembersLoaded() {
    if (!cachedMembers.length) {
      const { members } = await GymApp.request('/owner/members');
      cachedMembers = members;
    }
    return cachedMembers;
  }

  async function ensurePlansLoaded() {
    if (!cachedPlans.length) {
      const { plans } = await GymApp.request('/owner/plans');
      cachedPlans = plans;
    }
    return cachedPlans;
  }

  async function populateMemberSelects() {
    const members = await ensureMembersLoaded();
    const opts = members.length
      ? members.map((m) => `<option value="${m.id}">${GymApp.escapeHtml(m.full_name)} (${GymApp.escapeHtml(m.member_code || m.email)})</option>`).join('')
      : '<option value="">No members yet</option>';
    ['att-member', 'pay-member', 'enr-member'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = opts;
    });
  }

  async function populatePlanSelects() {
    const plans = await ensurePlansLoaded();
    const opts = plans.length
      ? plans.map((p) => `<option value="${p.id}" data-price="${p.price}">${GymApp.escapeHtml(p.name)} — ${GymApp.formatMoney(p.price)} (${p.duration_months} mo)</option>`).join('')
      : '<option value="">No plans yet</option>';
    const payPlan = document.getElementById('pay-plan');
    if (payPlan) {
      payPlan.innerHTML = opts;
      const first = payPlan.options[0];
      if (first?.dataset.price) document.getElementById('pay-amount').value = first.dataset.price;
    }
  }

  document.getElementById('pay-plan').addEventListener('change', (e) => {
    const opt = e.target.selectedOptions[0];
    if (opt?.dataset.price) document.getElementById('pay-amount').value = opt.dataset.price;
  });

  // ---------- 1. OVERVIEW & CHARTS ----------
  function renderRevenueChart(series = []) {
    const el = document.getElementById('chart-revenue');
    if (!el) return;
    if (!series.length) {
      el.innerHTML = '<div class="empty-state">No revenue data yet.</div>';
      return;
    }
    const maxVal = Math.max(1000, ...series.map((d) => Number(d.total || 0)));
    const w = 520;
    const h = 210;
    const padL = 52;
    const padB = 30;
    const padT = 16;
    const chartH = h - padB - padT;
    const step = (w - padL - 12) / series.length;
    const barW = Math.min(44, step * 0.62);

    const gridLines = [0, 0.5, 1].map((f) => {
      const y = padT + chartH - chartH * f;
      const val = Math.round(maxVal * f);
      const label = val >= 1000 ? `₹${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : `₹${val}`;
      return `<line x1="${padL}" y1="${y}" x2="${w - 8}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="3,3" />
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-muted)">${label}</text>`;
    }).join('');

    const bars = series.map((d, i) => {
      const cx = padL + step * i + step / 2;
      const x = cx - barW / 2;
      const cashH = (Number(d.cash || 0) / maxVal) * chartH;
      const onlineH = (Number(d.online || 0) / maxVal) * chartH;
      const cashY = padT + chartH - cashH;
      const onlineY = cashY - onlineH;
      return `
        <g>
          <title>${GymApp.escapeHtml(d.label)}: ${GymApp.formatMoney(d.total)} (Cash ${GymApp.formatMoney(d.cash)}, Online ${GymApp.formatMoney(d.online)})</title>
          <rect x="${x}" y="${cashY}" width="${barW}" height="${Math.max(0, cashH)}" rx="3" fill="var(--chart-cash)" />
          <rect x="${x}" y="${onlineY}" width="${barW}" height="${Math.max(0, onlineH)}" rx="3" fill="var(--chart-online)" />
          <text x="${cx}" y="${h - 10}" text-anchor="middle" font-size="11" fill="var(--text-muted)">${GymApp.escapeHtml(d.label)}</text>
        </g>`;
    }).join('');

    el.innerHTML = `<svg class="svg-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly Revenue Trend">${gridLines}${bars}</svg>`;
  }

  function renderStatusDonut(breakdown = {}) {
    const el = document.getElementById('chart-status');
    if (!el) return;
    const segments = [
      { key: 'Active', val: Number(breakdown.active || 0), color: 'var(--success)' },
      { key: 'Pending', val: Number(breakdown.pending || 0), color: 'var(--warning)' },
      { key: 'Expired', val: Number(breakdown.expired || 0), color: 'var(--danger)' },
      { key: 'No Plan', val: Number(breakdown.none || 0), color: 'var(--text-muted)' }
    ];
    const total = segments.reduce((s, x) => s + x.val, 0);
    if (!total) {
      el.innerHTML = '<div class="empty-state">No members yet.</div>';
      return;
    }

    const r = 56;
    const c = 2 * Math.PI * r;
    let offset = 0;
    const arcs = segments.map((s) => {
      if (!s.val) return '';
      const dash = (s.val / total) * c;
      const svg = `<circle cx="75" cy="75" r="${r}" fill="none" stroke="${s.color}" stroke-width="20" stroke-dasharray="${dash} ${c - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 75 75)"><title>${s.key}: ${s.val}</title></circle>`;
      offset += dash;
      return svg;
    }).join('');

    const legend = segments.map((s) => `
      <div class="donut-item">
        <span class="donut-item-left"><i class="legend-dot" style="background:${s.color};margin:0"></i>${s.key}</span>
        <strong>${s.val}</strong>
      </div>`).join('');

    el.innerHTML = `
      <div class="donut-wrap">
        <svg width="150" height="150" viewBox="0 0 150 150" role="img" aria-label="Membership Status Breakdown">
          <circle cx="75" cy="75" r="${r}" fill="none" stroke="var(--chart-track)" stroke-width="20" />
          ${arcs}
          <text x="75" y="72" text-anchor="middle" font-size="22" font-weight="800" fill="var(--text)">${total}</text>
          <text x="75" y="90" text-anchor="middle" font-size="11" fill="var(--text-muted)">Members</text>
        </svg>
        <div class="donut-list">${legend}</div>
      </div>`;
  }

  function renderAttendanceChart(series = []) {
    const el = document.getElementById('chart-attendance');
    if (!el) return;
    if (!series.length) {
      el.innerHTML = '<div class="empty-state">No recent attendance yet.</div>';
      return;
    }
    const maxVal = Math.max(5, ...series.map((d) => Number(d.count || 0)));
    const w = 780;
    const h = 185;
    const padL = 34;
    const padB = 28;
    const padT = 14;
    const chartH = h - padB - padT;
    const step = (w - padL - 10) / series.length;
    const barW = Math.min(30, step * 0.62);

    const gridLines = [0, 0.5, 1].map((f) => {
      const y = padT + chartH - chartH * f;
      return `<line x1="${padL}" y1="${y}" x2="${w - 8}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="3,3" />
              <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${Math.round(maxVal * f)}</text>`;
    }).join('');

    const bars = series.map((d, i) => {
      const cx = padL + step * i + step / 2;
      const x = cx - barW / 2;
      const devH = (Number(d.device || 0) / maxVal) * chartH;
      const manH = (Number(d.manual || 0) / maxVal) * chartH;
      const devY = padT + chartH - devH;
      const manY = devY - manH;
      const shortLbl = i % 2 === 0 || i === series.length - 1 ? d.label : '';
      return `
        <g>
          <title>${GymApp.escapeHtml(d.label)}: ${d.count} check-ins (Device ${d.device}, Manual ${d.manual})</title>
          <rect x="${x}" y="${devY}" width="${barW}" height="${Math.max(0, devH)}" rx="2" fill="var(--chart-device)" />
          <rect x="${x}" y="${manY}" width="${barW}" height="${Math.max(0, manH)}" rx="2" fill="var(--chart-manual)" />
          ${shortLbl ? `<text x="${cx}" y="${h - 8}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${GymApp.escapeHtml(shortLbl)}</text>` : ''}
        </g>`;
    }).join('');

    el.innerHTML = `<svg class="svg-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily Attendance Trend">${gridLines}${bars}</svg>`;
  }

  async function loadOverview() {
    try {
      const { stats, charts, recentMembers } = await GymApp.request('/owner/overview');
      GymApp.updateOccupancyUI('ov-live-occupancy', stats.liveOccupancy);
      document.getElementById('ov-total').textContent = stats.totalMembers;
      document.getElementById('ov-active').textContent = stats.activeMembers;
      document.getElementById('ov-expired').textContent = stats.expiredMembers;
      document.getElementById('ov-today-att').textContent = stats.todayAttendance;
      document.getElementById('ov-revenue').textContent = GymApp.formatMoney(stats.monthlyRevenue);
      document.getElementById('ov-pending').textContent = stats.pendingPaymentsCount;
      document.getElementById('ov-pending-amt').textContent = `${GymApp.formatMoney(stats.pendingPaymentsAmount)} pending`;

      renderRevenueChart(charts?.revenueTrend || []);
      renderStatusDonut(charts?.membershipBreakdown || {});
      renderAttendanceChart(charts?.attendanceTrend || []);

      document.getElementById('ov-recent-members').innerHTML = recentMembers.length
        ? `<table><thead><tr><th>Name</th><th>Plan</th><th>Status</th><th>Joined</th></tr></thead><tbody>
            ${recentMembers
              .map(
                (m) => `<tr>
                  <td><strong>${GymApp.escapeHtml(m.full_name)}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(m.phone || m.email)}</span></td>
                  <td>${GymApp.escapeHtml(m.plan_name || '—')}</td>
                  <td>${GymApp.badge(m.membership_status)}</td>
                  <td>${GymApp.formatDate(m.created_at)}</td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No members registered yet. Click "+ Add Member" to get started.</div>';
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  // ---------- 2. MEMBERS ----------
  async function loadMembers() {
    try {
      const search = document.getElementById('members-search').value.trim();
      const status = document.getElementById('members-status-filter').value;
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (status && status !== 'all') params.set('status', status);
      const { members } = await GymApp.request(`/owner/members?${params.toString()}`);
      if (!search && status === 'all') cachedMembers = members;

      const box = document.getElementById('members-table');
      if (!members.length) {
        box.innerHTML = '<div class="empty-state">No members match your search.</div>';
        return;
      }

      box.innerHTML = `
        <table>
          <thead><tr><th>Member</th><th>Contact</th><th>Plan / Expiry</th><th>Membership</th><th>Account</th><th>Actions</th></tr></thead>
          <tbody>
            ${members
              .map(
                (m) => `<tr>
                  <td><strong>${GymApp.escapeHtml(m.full_name)}</strong><br><span class="code-pill">${GymApp.escapeHtml(m.member_code || '')}</span></td>
                  <td>${GymApp.escapeHtml(m.email)}<br><span class="text-sm muted">${GymApp.escapeHtml(m.phone || '')}</span></td>
                  <td>${m.current_membership ? `${GymApp.escapeHtml(m.current_membership.membership_plans?.name || '')}<br><span class="text-sm muted">Exp: ${GymApp.formatDate(m.current_membership.expiry_date)}</span>` : '—'}</td>
                  <td>${GymApp.badge(m.membership_status)}</td>
                  <td>${GymApp.badge(m.is_active ? 'active' : 'inactive')}</td>
                  <td>
                    <div class="actions-cell">
                      <button type="button" class="btn btn-sm btn-outline" data-view-member="${m.id}">View</button>
                      <button type="button" class="btn btn-sm btn-outline" data-edit-member="${m.id}">Edit</button>
                      <button type="button" class="btn btn-sm ${m.is_active ? 'btn-danger' : 'btn-success'}" data-toggle-member="${m.id}" data-active="${m.is_active}">${m.is_active ? 'Deactivate' : 'Activate'}</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

      box.querySelectorAll('[data-view-member]').forEach((b) => b.addEventListener('click', () => viewMemberDetails(b.dataset.viewMember)));
      box.querySelectorAll('[data-edit-member]').forEach((b) => b.addEventListener('click', () => {
        const m = members.find((x) => x.id === b.dataset.editMember);
        if (m) openEditMemberModal(m);
      }));
      box.querySelectorAll('[data-toggle-member]').forEach((b) => b.addEventListener('click', async () => {
        const nextActive = b.dataset.active !== 'true';
        try {
          await GymApp.request(`/owner/members/${b.dataset.toggleMember}`, {
            method: 'PUT',
            body: { is_active: nextActive }
          });
          GymApp.toast(`Member account ${nextActive ? 'activated' : 'deactivated'}.`, 'success');
          cachedMembers = [];
          loadMembers();
          loadOverview();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('members-filter-btn').addEventListener('click', loadMembers);
  document.getElementById('members-search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadMembers();
  });

  function openAddMemberModal() {
    GymApp.openModal(
      'Add New Member',
      `<form id="modal-add-member" class="form-grid">
        <div class="form-group"><label>Full Name *</label><input name="full_name" class="form-control" required></div>
        <div class="form-group"><label>Email *</label><input type="email" name="email" class="form-control" required></div>
        <div class="form-group"><label>Phone</label><input name="phone" class="form-control"></div>
        <div class="form-group"><label>Temporary Password (optional)</label><input type="password" name="password" class="form-control" minlength="8" placeholder="Leave blank so member sets via Forgot Password"></div>
        <div class="form-grid form-grid-2">
          <div class="form-group"><label>Gender</label><select name="gender" class="form-control"><option value="">—</option><option>Male</option><option>Female</option><option>Other</option></select></div>
          <div class="form-group"><label>Date of Birth</label><input type="date" name="date_of_birth" class="form-control"></div>
        </div>
        <div class="form-group"><label>Emergency Contact</label><input name="emergency_contact" class="form-control"></div>
        <div class="form-group"><label>Address</label><textarea name="address" class="form-control"></textarea></div>
        <div class="form-group"><label>Notes</label><input name="notes" class="form-control"></div>
        <button type="submit" class="btn btn-primary btn-block">Create Member</button>
      </form>`
    );

    document.getElementById('modal-add-member').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = Object.fromEntries(fd.entries());
      if (!body.date_of_birth) delete body.date_of_birth;
      try {
        const res = await GymApp.request('/owner/members', { method: 'POST', body });
        GymApp.toast(res.message, 'success');
        GymApp.closeModal();
        cachedMembers = [];
        loadMembers();
        loadOverview();
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    });
  }

  function openEditMemberModal(m) {
    GymApp.openModal(
      `Edit Member: ${m.full_name}`,
      `<form id="modal-edit-member" class="form-grid">
        <div class="form-group"><label>Full Name *</label><input name="full_name" class="form-control" value="${GymApp.escapeHtml(m.full_name)}" required></div>
        <div class="form-group"><label>Phone</label><input name="phone" class="form-control" value="${GymApp.escapeHtml(m.phone || '')}"></div>
        <div class="form-grid form-grid-2">
          <div class="form-group"><label>Gender</label><select name="gender" class="form-control">
            <option value="">—</option>
            <option ${m.gender === 'Male' ? 'selected' : ''}>Male</option>
            <option ${m.gender === 'Female' ? 'selected' : ''}>Female</option>
            <option ${m.gender === 'Other' ? 'selected' : ''}>Other</option>
          </select></div>
          <div class="form-group"><label>Date of Birth</label><input type="date" name="date_of_birth" class="form-control" value="${GymApp.escapeHtml(m.date_of_birth || '')}"></div>
        </div>
        <div class="form-group"><label>Emergency Contact</label><input name="emergency_contact" class="form-control" value="${GymApp.escapeHtml(m.emergency_contact || '')}"></div>
        <div class="form-group"><label>Address</label><textarea name="address" class="form-control">${GymApp.escapeHtml(m.address || '')}</textarea></div>
        <div class="form-group"><label>Owner Notes</label><input name="notes" class="form-control" value="${GymApp.escapeHtml(m.notes || '')}"></div>
        <button type="submit" class="btn btn-primary btn-block">Save Changes</button>
      </form>`
    );

    document.getElementById('modal-edit-member').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      if (!body.date_of_birth) body.date_of_birth = null;
      try {
        await GymApp.request(`/owner/members/${m.id}`, { method: 'PUT', body });
        GymApp.toast('Member updated.', 'success');
        GymApp.closeModal();
        cachedMembers = [];
        loadMembers();
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    });
  }

  async function viewMemberDetails(id) {
    try {
      const data = await GymApp.request(`/owner/members/${id}`);
      const m = data.member;
      const html = `
        <div class="receipt-row"><span>Code</span><span class="code-pill">${GymApp.escapeHtml(m.member_code || '')}</span></div>
        <div class="receipt-row"><span>Email</span><span>${GymApp.escapeHtml(m.email)}</span></div>
        <div class="receipt-row"><span>Phone</span><span>${GymApp.escapeHtml(m.phone || '—')}</span></div>
        <div class="receipt-row"><span>Emergency Contact</span><span>${GymApp.escapeHtml(m.emergency_contact || '—')}</span></div>
        <div class="receipt-row"><span>Address</span><span>${GymApp.escapeHtml(m.address || '—')}</span></div>
        <div class="receipt-row"><span>Status</span>${GymApp.badge(m.is_active ? 'active' : 'inactive')}</div>
        <h4 class="mt-2">Membership History (${data.memberships.length})</h4>
        ${data.memberships.length
          ? data.memberships.map((ms) => `<div class="receipt-row"><span>${GymApp.escapeHtml(ms.membership_plans?.name)}</span><span>${GymApp.formatDate(ms.start_date)} → ${GymApp.formatDate(ms.expiry_date)} ${GymApp.badge(ms.status)}</span></div>`).join('')
          : '<div class="muted text-sm">No memberships yet.</div>'}
        <h4 class="mt-2">Recent Attendance (${data.attendance.length})</h4>
        ${data.attendance.length
          ? data.attendance.slice(0, 8).map((a) => `<div class="receipt-row"><span>${GymApp.formatDate(a.attendance_date)}</span><span>${GymApp.formatDateTime(a.check_in_at)} ${GymApp.badge(a.source)}</span></div>`).join('')
          : '<div class="muted text-sm">No attendance yet.</div>'}
        <h4 class="mt-2">Payments (${data.payments.length})</h4>
        ${data.payments.length
          ? data.payments.map((p) => `<div class="receipt-row"><span>${GymApp.formatDate(p.payment_date)} · ${GymApp.escapeHtml(p.membership_plans?.name)}</span><span>${GymApp.formatMoney(p.amount)} ${GymApp.badge(p.status)}</span></div>`).join('')
          : '<div class="muted text-sm">No payments yet.</div>'}
      `;
      GymApp.openModal(m.full_name, html);
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  // ---------- 3. PLANS & MEMBERSHIPS ----------
  async function loadPlans() {
    try {
      const { plans } = await GymApp.request('/owner/plans');
      cachedPlans = plans;
      populatePlanSelects();
      const box = document.getElementById('plans-table');
      if (!plans.length) {
        box.innerHTML = '<div class="empty-state">No plans created yet.</div>';
        return;
      }
      box.innerHTML = `
        <table>
          <thead><tr><th>Name</th><th>Duration</th><th>Price</th><th>Members Using</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${plans
              .map(
                (p) => `<tr>
                  <td><strong>${GymApp.escapeHtml(p.name)}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(p.description || '')}</span></td>
                  <td>${p.duration_months} month(s)</td>
                  <td><strong>${GymApp.formatMoney(p.price)}</strong></td>
                  <td>${p.usage_count}</td>
                  <td>${GymApp.badge(p.is_active ? 'active' : 'inactive')}</td>
                  <td>
                    <div class="actions-cell">
                      <button type="button" class="btn btn-sm btn-outline" data-edit-plan="${p.id}">Edit</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-plan="${p.id}">Delete</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

      box.querySelectorAll('[data-edit-plan]').forEach((b) => b.addEventListener('click', () => {
        const p = plans.find((x) => x.id === b.dataset.editPlan);
        if (p) openPlanModal(p);
      }));
      box.querySelectorAll('[data-del-plan]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await GymApp.confirm('Delete this unused plan?', { title: 'Delete Plan', confirmText: 'Delete', danger: true });
        if (!ok) return;
        try {
          await GymApp.request(`/owner/plans/${b.dataset.delPlan}`, { method: 'DELETE' });
          GymApp.toast('Plan deleted.', 'success');
          cachedPlans = [];
          loadPlans();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  function openPlanModal(plan = null) {
    GymApp.openModal(
      plan ? 'Edit Membership Plan' : 'Create Membership Plan',
      `<form id="modal-plan-form" class="form-grid">
        <div class="form-group"><label>Plan Name *</label><input name="name" class="form-control" value="${GymApp.escapeHtml(plan?.name || '')}" required></div>
        <div class="form-grid form-grid-2">
          <div class="form-group"><label>Duration (Months) *</label><input type="number" name="duration_months" min="1" max="36" class="form-control" value="${plan?.duration_months || 1}" required></div>
          <div class="form-group"><label>Price (INR) *</label><input type="number" name="price" min="0" step="0.01" class="form-control" value="${plan?.price ?? ''}" required></div>
        </div>
        <div class="form-group"><label>Description</label><textarea name="description" class="form-control">${GymApp.escapeHtml(plan?.description || '')}</textarea></div>
        <div class="form-group"><label>Features (one per line)</label><textarea name="features" class="form-control">${GymApp.escapeHtml((plan?.features || []).join('\n'))}</textarea></div>
        <div class="form-group">
          <label><input type="checkbox" name="is_active" ${plan?.is_active !== false ? 'checked' : ''}> Active (visible on public website)</label>
        </div>
        <button type="submit" class="btn btn-primary btn-block">${plan ? 'Update Plan' : 'Create Plan'}</button>
      </form>`
    );

    document.getElementById('modal-plan-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = {
        name: fd.get('name'),
        duration_months: Number(fd.get('duration_months')),
        price: Number(fd.get('price')),
        description: fd.get('description'),
        features: String(fd.get('features') || '').split('\n').map((s) => s.trim()).filter(Boolean),
        is_active: fd.get('is_active') === 'on'
      };
      try {
        await GymApp.request(plan ? `/owner/plans/${plan.id}` : '/owner/plans', {
          method: plan ? 'PUT' : 'POST',
          body
        });
        GymApp.toast(plan ? 'Plan updated.' : 'Plan created.', 'success');
        GymApp.closeModal();
        cachedPlans = [];
        loadPlans();
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    });
  }

  async function loadMemberships() {
    try {
      const filter = document.getElementById('ms-filter').value;
      const { memberships } = await GymApp.request(`/owner/memberships?status=${encodeURIComponent(filter)}`);
      document.getElementById('memberships-table').innerHTML = memberships.length
        ? `<table><thead><tr><th>Member</th><th>Plan</th><th>Start</th><th>Expiry</th><th>Amount</th><th>Status</th></tr></thead><tbody>
            ${memberships
              .map(
                (m) => `<tr>
                  <td><strong>${GymApp.escapeHtml(m.profiles?.full_name || '-')}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(m.profiles?.member_code || '')}</span></td>
                  <td>${GymApp.escapeHtml(m.membership_plans?.name || '-')}</td>
                  <td>${GymApp.formatDate(m.start_date)}</td>
                  <td>${GymApp.formatDate(m.expiry_date)}</td>
                  <td>${GymApp.formatMoney(m.amount_paid)}</td>
                  <td>${GymApp.badge(m.effective_status)}</td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No memberships found for this filter.</div>';
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }
  document.getElementById('ms-filter').addEventListener('change', loadMemberships);

  async function openAssignMembershipModal() {
    const [members, plans] = await Promise.all([ensureMembersLoaded(), ensurePlansLoaded()]);
    GymApp.openModal(
      'Assign / Renew Membership',
      `<form id="modal-assign-ms" class="form-grid">
        <div class="form-group"><label>Member *</label><select name="member_id" class="form-control" required>
          ${members.map((m) => `<option value="${m.id}">${GymApp.escapeHtml(m.full_name)} (${GymApp.escapeHtml(m.member_code || '')})</option>`).join('')}
        </select></div>
        <div class="form-group"><label>Plan *</label><select name="plan_id" class="form-control" required>
          ${plans.map((p) => `<option value="${p.id}">${GymApp.escapeHtml(p.name)} — ${GymApp.formatMoney(p.price)} (${p.duration_months} mo)</option>`).join('')}
        </select></div>
        <div class="form-group"><label>Start Date (leave blank to auto-start today or after current expiry)</label><input type="date" name="start_date" class="form-control"></div>
        <div class="form-group"><label>Amount Paid (optional override)</label><input type="number" name="amount_paid" min="0" step="0.01" class="form-control"></div>
        <div class="form-group"><label>Notes</label><input name="notes" class="form-control"></div>
        <button type="submit" class="btn btn-primary btn-block">Assign / Renew Plan</button>
      </form>`
    );

    document.getElementById('modal-assign-ms').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      if (!body.start_date) delete body.start_date;
      if (body.amount_paid === '') delete body.amount_paid;
      try {
        const res = await GymApp.request('/owner/memberships/assign', { method: 'POST', body });
        GymApp.toast(res.message, 'success');
        GymApp.closeModal();
        loadMemberships();
        loadOverview();
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    });
  }

  // ---------- 4. ATTENDANCE ----------
  async function loadAttendance() {
    try {
      const date = document.getElementById('att-filter-date').value;
      const month = document.getElementById('att-filter-month').value;
      const search = document.getElementById('att-filter-search').value.trim();
      const params = new URLSearchParams();
      if (date) params.set('date', date);
      else if (month) params.set('month', month);
      if (search) params.set('search', search);

      const { attendance } = await GymApp.request(`/owner/attendance?${params.toString()}`);
      const box = document.getElementById('owner-att-table');
      if (!attendance.length) {
        box.innerHTML = '<div class="empty-state">No attendance records found.</div>';
        return;
      }

      box.innerHTML = `
        <table>
          <thead><tr><th>Date</th><th>Member</th><th>Check-In</th><th>Check-Out</th><th>Source</th><th>Notes</th><th>Actions</th></tr></thead>
          <tbody>
            ${attendance
              .map(
                (a) => `<tr>
                  <td>${GymApp.formatDate(a.attendance_date)}</td>
                  <td><strong>${GymApp.escapeHtml(a.profiles?.full_name || '-')}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(a.profiles?.member_code || '')}</span></td>
                  <td>${GymApp.formatDateTime(a.check_in_at)}</td>
                  <td>${a.check_out_at ? GymApp.formatDateTime(a.check_out_at) : '—'}</td>
                  <td>${GymApp.badge(a.source)}</td>
                  <td>${GymApp.escapeHtml(a.notes || '')}</td>
                  <td>
                    <div class="actions-cell">
                      <button type="button" class="btn btn-sm btn-outline" data-checkout="${a.id}">Check Out</button>
                      <button type="button" class="btn btn-sm btn-outline" data-edit-att="${a.id}">Note</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-att="${a.id}">Remove</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

      box.querySelectorAll('[data-checkout]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await GymApp.request(`/owner/attendance/${b.dataset.checkout}`, {
            method: 'PUT',
            body: { check_out_at: new Date().toISOString() }
          });
          GymApp.toast('Check-out recorded.', 'success');
          loadAttendance();
          GymApp.refreshOccupancy('ov-live-occupancy');
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));

      box.querySelectorAll('[data-edit-att]').forEach((b) => b.addEventListener('click', async () => {
        const note = prompt('Update attendance note / correction reason:');
        if (note === null) return;
        try {
          await GymApp.request(`/owner/attendance/${b.dataset.editAtt}`, { method: 'PUT', body: { notes: note } });
          GymApp.toast('Attendance updated.', 'success');
          loadAttendance();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));

      box.querySelectorAll('[data-del-att]').forEach((b) => b.addEventListener('click', async () => {
        const ok = await GymApp.confirm('Remove this attendance entry?', { title: 'Remove Attendance', confirmText: 'Remove', danger: true });
        if (!ok) return;
        try {
          await GymApp.request(`/owner/attendance/${b.dataset.delAtt}`, { method: 'DELETE' });
          GymApp.toast('Attendance entry removed.', 'success');
          loadAttendance();
          loadOverview();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('owner-att-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await GymApp.request('/owner/attendance', {
        method: 'POST',
        body: {
          member_id: document.getElementById('att-member').value,
          attendance_date: document.getElementById('att-date').value,
          notes: document.getElementById('att-notes').value.trim()
        }
      });
      GymApp.toast(res.message, 'success');
      document.getElementById('att-notes').value = '';
      loadAttendance();
      loadOverview();
      GymApp.refreshOccupancy('ov-live-occupancy');
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  document.getElementById('att-filter-btn').addEventListener('click', loadAttendance);
  document.getElementById('att-filter-month').addEventListener('change', () => {
    if (document.getElementById('att-filter-month').value) {
      document.getElementById('att-filter-date').value = '';
    }
  });
  document.getElementById('att-summary-btn').addEventListener('click', async () => {
    const month = document.getElementById('att-filter-month').value || GymApp.currentMonth();
    try {
      const res = await GymApp.request(`/owner/attendance/summary?month=${encodeURIComponent(month)}`);
      const el = document.getElementById('att-summary-box');
      el.textContent = `Month ${res.month}: ${res.totalCheckIns} total check-ins across ${res.uniqueMembers} unique member(s).`;
      el.classList.remove('hidden');
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  // ---------- 5. PAYMENTS ----------
  async function loadPayments() {
    try {
      const params = new URLSearchParams();
      const s = document.getElementById('pay-search').value.trim();
      const st = document.getElementById('pay-filter-status').value;
      const m = document.getElementById('pay-filter-method').value;
      const from = document.getElementById('pay-filter-from').value;
      const to = document.getElementById('pay-filter-to').value;
      if (s) params.set('search', s);
      if (st !== 'all') params.set('status', st);
      if (m !== 'all') params.set('method', m);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      const { payments } = await GymApp.request(`/owner/payments?${params.toString()}`);
      const box = document.getElementById('owner-payments-table');
      if (!payments.length) {
        box.innerHTML = '<div class="empty-state">No payments match your filter.</div>';
        return;
      }

      box.innerHTML = `
        <table>
          <thead><tr><th>Date</th><th>Member</th><th>Plan</th><th>Method</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${payments
              .map(
                (p) => `<tr>
                  <td>${GymApp.formatDate(p.payment_date)}</td>
                  <td><strong>${GymApp.escapeHtml(p.profiles?.full_name || '-')}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(p.receipt_number || p.razorpay_payment_id || '')}</span></td>
                  <td>${GymApp.escapeHtml(p.membership_plans?.name || '-')}</td>
                  <td>${GymApp.badge(p.method)}</td>
                  <td><strong>${GymApp.formatMoney(p.amount)}</strong></td>
                  <td>${GymApp.badge(p.status)}</td>
                  <td>
                    <div class="actions-cell">
                      <button type="button" class="btn btn-sm btn-outline" onclick="GymApp.showReceipt('${p.id}')">Receipt</button>
                      ${p.status === 'pending' ? `<button type="button" class="btn btn-sm btn-success" data-mark-paid="${p.id}">Mark Paid</button><button type="button" class="btn btn-sm btn-danger" data-mark-failed="${p.id}">Fail</button>` : ''}
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

      box.querySelectorAll('[data-mark-paid]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await GymApp.request(`/owner/payments/${b.dataset.markPaid}/status`, { method: 'PUT', body: { status: 'completed' } });
          GymApp.toast('Payment marked completed & membership activated.', 'success');
          loadPayments();
          loadOverview();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
      box.querySelectorAll('[data-mark-failed]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await GymApp.request(`/owner/payments/${b.dataset.markFailed}/status`, { method: 'PUT', body: { status: 'failed' } });
          GymApp.toast('Payment marked failed.', 'success');
          loadPayments();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('cash-payment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await GymApp.request('/owner/payments/cash', {
        method: 'POST',
        body: {
          member_id: document.getElementById('pay-member').value,
          plan_id: document.getElementById('pay-plan').value,
          amount: Number(document.getElementById('pay-amount').value),
          payment_date: document.getElementById('pay-date').value,
          status: document.getElementById('pay-status').value,
          notes: document.getElementById('pay-notes').value.trim()
        }
      });
      GymApp.toast(res.message, 'success');
      document.getElementById('pay-notes').value = '';
      loadPayments();
      loadOverview();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });
  document.getElementById('pay-filter-btn').addEventListener('click', loadPayments);

  // ---------- 6. REPORTS & CSV ----------
  async function runReport() {
    const type = document.getElementById('report-type').value;
    const month = document.getElementById('report-month').value || GymApp.currentMonth();
    try {
      const report = await GymApp.request(`/owner/reports?type=${encodeURIComponent(type)}&month=${encodeURIComponent(month)}&format=json`);
      const summaryHtml = Object.entries(report.summary || {})
        .map(([k, v]) => `<div class="stat-card"><div class="stat-label">${GymApp.escapeHtml(k.replace(/([A-Z])/g, ' $1'))}</div><div class="stat-value" style="font-size:1.3rem">${GymApp.escapeHtml(String(v))}</div></div>`)
        .join('');
      document.getElementById('report-summary').innerHTML = `<div class="stat-grid stat-grid-3">${summaryHtml}</div>`;

      document.getElementById('report-table').innerHTML = report.rows.length
        ? `<table><thead><tr>${report.headers.map((h) => `<th>${GymApp.escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>
            ${report.rows.map((r) => `<tr>${r.map((c) => `<td>${GymApp.escapeHtml(c)}</td>`).join('')}</tr>`).join('')}
          </tbody></table>`
        : '<div class="empty-state">No records found for this report period.</div>';
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('btn-run-report').addEventListener('click', runReport);
  document.getElementById('btn-download-csv').addEventListener('click', async () => {
    const type = document.getElementById('report-type').value;
    const month = document.getElementById('report-month').value || GymApp.currentMonth();
    try {
      await GymApp.downloadFile(`/owner/reports?type=${encodeURIComponent(type)}&month=${encodeURIComponent(month)}&format=csv`, `gym-report-${type}-${month}.csv`);
      GymApp.toast('CSV report downloaded.', 'success');
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  // ---------- 6B. OWNERS & ADMIN MANAGEMENT (OWNER ONLY) ----------
  async function loadOwners() {
    if (!isOwnerOnly) return;
    try {
      const { owners } = await GymApp.request('/owner/owners');
      const box = document.getElementById('owners-table');
      if (!box) return;
      if (!owners.length) {
        box.innerHTML = '<div class="empty-state">No owners found.</div>';
        return;
      }
      box.innerHTML = `
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Status</th><th>Added</th></tr></thead>
          <tbody>
            ${owners
              .map(
                (o) => `<tr>
                  <td><strong>${GymApp.escapeHtml(o.full_name)}</strong>${o.id === user.id ? ' <span class="badge badge-info">You</span>' : ''}</td>
                  <td>${GymApp.escapeHtml(o.email)}</td>
                  <td>${GymApp.escapeHtml(o.phone || '—')}</td>
                  <td>${GymApp.badge(o.is_active ? 'active' : 'inactive')}</td>
                  <td>${GymApp.formatDate(o.created_at)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('owner-create-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isOwnerOnly) return;
    const btn = document.getElementById('own-submit');
    btn.disabled = true;
    btn.textContent = 'Creating...';
    try {
      const res = await GymApp.request('/owner/owners', {
        method: 'POST',
        body: {
          full_name: document.getElementById('own-name').value.trim(),
          phone: document.getElementById('own-phone').value.trim(),
          email: document.getElementById('own-email').value.trim(),
          password: document.getElementById('own-password').value
        }
      });
      e.target.reset();
      GymApp.toast(res.message, 'success');
      loadOwners();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create Owner';
    }
  });

  async function loadAdmins() {
    if (!isOwnerOnly) return;
    try {
      const { admins } = await GymApp.request('/owner/admins');
      const box = document.getElementById('admins-table');
      if (!box) return;
      if (!admins.length) {
        box.innerHTML = '<div class="empty-state">No admin accounts created yet.</div>';
        return;
      }

      box.innerHTML = `
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Status</th><th>Added</th><th>Actions</th></tr></thead>
          <tbody>
            ${admins
              .map(
                (a) => `<tr>
                  <td><strong>${GymApp.escapeHtml(a.full_name)}</strong></td>
                  <td>${GymApp.escapeHtml(a.email)}</td>
                  <td>${GymApp.escapeHtml(a.phone || '—')}</td>
                  <td>${GymApp.badge(a.is_active ? 'active' : 'inactive')}</td>
                  <td>${GymApp.formatDate(a.created_at)}</td>
                  <td>
                    <div class="actions-cell">
                      <button type="button" class="btn btn-sm ${a.is_active ? 'btn-outline' : 'btn-success'}" data-toggle-admin="${a.id}" data-active="${a.is_active}">${a.is_active ? 'Deactivate' : 'Reactivate'}</button>
                      <button type="button" class="btn btn-sm btn-danger" data-del-admin="${a.id}" data-name="${GymApp.escapeHtml(a.full_name)}">Remove</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

      box.querySelectorAll('[data-toggle-admin]').forEach((b) =>
        b.addEventListener('click', async () => {
          const nextActive = b.dataset.active !== 'true';
          try {
            const res = await GymApp.request(`/owner/admins/${b.dataset.toggleAdmin}`, {
              method: 'PUT',
              body: { is_active: nextActive }
            });
            GymApp.toast(res.message, 'success');
            loadAdmins();
          } catch (err) {
            GymApp.toast(err.message, 'error');
          }
        })
      );

      box.querySelectorAll('[data-del-admin]').forEach((b) =>
        b.addEventListener('click', async () => {
          const ok = await GymApp.confirm(`Permanently remove admin account "${b.dataset.name}"?`, {
            title: 'Remove Admin',
            confirmText: 'Remove',
            danger: true
          });
          if (!ok) return;
          try {
            const res = await GymApp.request(`/owner/admins/${b.dataset.delAdmin}`, { method: 'DELETE' });
            GymApp.toast(res.message, 'success');
            loadAdmins();
          } catch (err) {
            GymApp.toast(err.message, 'error');
          }
        })
      );
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('admin-create-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isOwnerOnly) return;
    const btn = document.getElementById('adm-submit');
    btn.disabled = true;
    btn.textContent = 'Creating...';
    try {
      const res = await GymApp.request('/owner/admins', {
        method: 'POST',
        body: {
          full_name: document.getElementById('adm-name').value.trim(),
          phone: document.getElementById('adm-phone').value.trim(),
          email: document.getElementById('adm-email').value.trim(),
          password: document.getElementById('adm-password').value
        }
      });
      e.target.reset();
      GymApp.toast(res.message, 'success');
      loadAdmins();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create Admin';
    }
  });

  // ---------- 7. GYM SETTINGS ----------
  async function loadSettings() {
    try {
      const { settings } = await GymApp.request('/owner/settings');
      document.getElementById('set-name').value = settings.gym_name || '';
      document.getElementById('set-tagline').value = settings.tagline || '';
      document.getElementById('set-phone').value = settings.phone || '';
      document.getElementById('set-email').value = settings.email || '';
      document.getElementById('set-open').value = settings.opening_hours || '';
      document.getElementById('set-close').value = settings.closing_hours || '';
      document.getElementById('set-logo').value = settings.logo_url || '';
      document.getElementById('set-hero').value = settings.hero_image_url || '';
      document.getElementById('set-timings-note').value = settings.timings_note || '';
      document.getElementById('set-address').value = settings.address || '';
      document.getElementById('set-maps').value = settings.maps_url || '';
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await GymApp.request('/owner/settings', {
        method: 'PUT',
        body: {
          gym_name: document.getElementById('set-name').value.trim(),
          tagline: document.getElementById('set-tagline').value.trim(),
          phone: document.getElementById('set-phone').value.trim(),
          email: document.getElementById('set-email').value.trim(),
          opening_hours: document.getElementById('set-open').value,
          closing_hours: document.getElementById('set-close').value,
          logo_url: document.getElementById('set-logo').value.trim(),
          hero_image_url: document.getElementById('set-hero').value.trim(),
          timings_note: document.getElementById('set-timings-note').value.trim(),
          address: document.getElementById('set-address').value.trim(),
          maps_url: document.getElementById('set-maps').value.trim()
        }
      });
      GymApp.toast(res.message, 'success');
      GymApp.loadBranding();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  // ---------- 8. ANNOUNCEMENTS ----------
  async function loadAnnouncements() {
    try {
      const { announcements } = await GymApp.request('/owner/announcements');
      const box = document.getElementById('owner-announcements');
      box.innerHTML = announcements.length
        ? announcements
            .map(
              (a) => `<div class="announcement-item" style="display:flex;justify-content:space-between;gap:1rem;align-items:flex-start">
                <div>
                  <strong>${GymApp.escapeHtml(a.title)}</strong>
                  <div class="text-sm muted">${GymApp.formatDateTime(a.created_at)}</div>
                  <p class="mt-1" style="margin-bottom:0">${GymApp.escapeHtml(a.body)}</p>
                </div>
                <button type="button" class="btn btn-sm btn-danger" data-del-ann="${a.id}">Delete</button>
              </div>`
            )
            .join('')
        : '<div class="empty-state">No announcements posted yet.</div>';

      box.querySelectorAll('[data-del-ann]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await GymApp.request(`/owner/announcements/${b.dataset.delAnn}`, { method: 'DELETE' });
          GymApp.toast('Announcement deleted.', 'success');
          loadAnnouncements();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('announcement-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await GymApp.request('/owner/announcements', {
        method: 'POST',
        body: {
          title: document.getElementById('ann-title').value.trim(),
          body: document.getElementById('ann-body').value.trim()
        }
      });
      e.target.reset();
      GymApp.toast('Announcement published!', 'success');
      loadAnnouncements();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  // ---------- 9. FINGERPRINT DEVICES ----------
  async function loadDevices() {
    try {
      const { devices, enrollments } = await GymApp.request('/owner/devices');
      cachedDevices = devices;
      document.getElementById('enr-device').innerHTML = devices.length
        ? devices.map((d) => `<option value="${d.id}">${GymApp.escapeHtml(d.device_name)} (${GymApp.escapeHtml(d.device_code)})</option>`).join('')
        : '<option value="">Register a device first</option>';

      const dBox = document.getElementById('devices-table');
      dBox.innerHTML = devices.length
        ? `<table><thead><tr><th>Name</th><th>Code</th><th>Model</th><th>Location</th><th>Status</th><th>Last Seen</th><th>Action</th></tr></thead><tbody>
            ${devices
              .map(
                (d) => `<tr>
                  <td><strong>${GymApp.escapeHtml(d.device_name)}</strong></td>
                  <td><span class="code-pill">${GymApp.escapeHtml(d.device_code)}</span></td>
                  <td>${GymApp.escapeHtml(`${d.manufacturer || ''} ${d.model || ''}`.trim() || '—')}</td>
                  <td>${GymApp.escapeHtml(d.location || '')}</td>
                  <td>${GymApp.badge(d.status)}</td>
                  <td>${d.last_seen_at ? GymApp.formatDateTime(d.last_seen_at) : 'Never'}</td>
                  <td>
                    <button type="button" class="btn btn-sm ${d.status === 'active' ? 'btn-outline' : 'btn-success'}" data-dev-toggle="${d.id}" data-next="${d.status === 'active' ? 'inactive' : 'active'}">
                      ${d.status === 'active' ? 'Set Inactive' : 'Activate'}
                    </button>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No fingerprint devices registered yet.</div>';

      dBox.querySelectorAll('[data-dev-toggle]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await GymApp.request(`/owner/devices/${b.dataset.devToggle}/status`, {
            method: 'PUT',
            body: { status: b.dataset.next }
          });
          GymApp.toast('Device status updated.', 'success');
          loadDevices();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));

      const eBox = document.getElementById('enrollments-table');
      eBox.innerHTML = enrollments.length
        ? `<table><thead><tr><th>Member</th><th>Device</th><th>Scanner User ID</th><th>Status</th><th>Notes</th><th></th></tr></thead><tbody>
            ${enrollments
              .map(
                (en) => `<tr>
                  <td><strong>${GymApp.escapeHtml(en.profiles?.full_name || '-')}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(en.profiles?.member_code || '')}</span></td>
                  <td>${GymApp.escapeHtml(en.fingerprint_devices?.device_name || '-')} (${GymApp.escapeHtml(en.fingerprint_devices?.device_code || '')})</td>
                  <td><span class="code-pill">${GymApp.escapeHtml(en.device_user_id)}</span></td>
                  <td>${GymApp.badge(en.status)}</td>
                  <td>${GymApp.escapeHtml(en.notes || '')}</td>
                  <td><button type="button" class="btn btn-sm btn-danger" data-del-enr="${en.id}">Remove</button></td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No fingerprint enrollments yet.</div>';

      eBox.querySelectorAll('[data-del-enr]').forEach((b) => b.addEventListener('click', async () => {
        try {
          await GymApp.request(`/owner/devices/enrollments/${b.dataset.delEnr}`, { method: 'DELETE' });
          GymApp.toast('Enrollment removed.', 'success');
          loadDevices();
        } catch (err) {
          GymApp.toast(err.message, 'error');
        }
      }));
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  document.getElementById('device-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await GymApp.request('/owner/devices', {
        method: 'POST',
        body: {
          device_name: document.getElementById('dev-name').value.trim(),
          device_code: document.getElementById('dev-code').value.trim(),
          manufacturer: document.getElementById('dev-mfr').value.trim(),
          model: document.getElementById('dev-model').value.trim(),
          location: document.getElementById('dev-location').value.trim()
        }
      });
      e.target.reset();
      GymApp.openModal(
        'Save Your Device API Key (Shown Once)',
        `<p>Copy this key into your scanner bridge configuration right now. For security, it is stored hashed in the database and will <strong>not</strong> be displayed again.</p>
         <div class="alert alert-warning" style="word-break:break-all;font-family:monospace">
           <strong>x-device-code:</strong> ${GymApp.escapeHtml(res.device.device_code)}<br>
           <strong>x-device-key:</strong> ${GymApp.escapeHtml(res.apiKey)}
         </div>
         <p class="text-sm muted">Once your bridge is configured, click <strong>Activate</strong> on the device row so it can post attendance events.</p>
         <button type="button" class="btn btn-dark btn-block" onclick="GymApp.closeModal()">Done</button>`
      );
      loadDevices();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  document.getElementById('enroll-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await GymApp.request('/owner/devices/enrollments', {
        method: 'POST',
        body: {
          member_id: document.getElementById('enr-member').value,
          device_id: document.getElementById('enr-device').value,
          device_user_id: document.getElementById('enr-uid').value.trim(),
          notes: document.getElementById('enr-notes').value.trim()
        }
      });
      e.target.reset();
      GymApp.toast('Fingerprint enrollment saved.', 'success');
      loadDevices();
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  // Load initial tab based on URL hash
  const initialHash = window.location.hash.replace('#', '');
  switchTab(TAB_TITLES[initialHash] ? initialHash : 'overview');

  // Keep live gym occupancy count fresh automatically
  GymApp.startOccupancyPolling('ov-live-occupancy', 15000);
});
