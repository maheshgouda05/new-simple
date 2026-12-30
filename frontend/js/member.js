// Powers member-dashboard.html
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession({ role: 'member' });
  if (!user) return;

  try {
    const data = await GymApp.request('/member/dashboard');
    document.getElementById('welcome-title').textContent = `Welcome, ${data.profile.full_name}!`;
    document.getElementById('member-code').textContent = data.profile.member_code || '—';

    const statusEl = document.getElementById('stat-status');
    statusEl.innerHTML = GymApp.badge(data.membershipStatus);

    if (data.currentMembership) {
      document.getElementById('stat-plan').textContent = data.currentMembership.membership_plans?.name || 'Membership Plan';
      document.getElementById('stat-expiry').textContent = GymApp.formatDate(data.currentMembership.expiry_date);
      document.getElementById('stat-start').textContent = `Started: ${GymApp.formatDate(data.currentMembership.start_date)}`;
    } else {
      document.getElementById('stat-plan').textContent = 'No plan assigned yet';
      document.getElementById('stat-expiry').textContent = '—';
      document.getElementById('stat-start').textContent = 'Choose a plan to get started';
    }

    document.getElementById('stat-visits').textContent = data.totalVisits;
    document.getElementById('stat-pending').textContent = `Pending payments: ${data.pendingPayments.length}`;

    if (data.membershipStatus === 'expired') {
      document.getElementById('member-alert').innerHTML =
        `<div class="alert alert-danger">Your membership has expired. <a href="membership.html" style="text-decoration:underline;font-weight:700">Renew now</a> to keep training.</div>`;
    } else if (data.pendingPayments.length > 0) {
      document.getElementById('member-alert').innerHTML =
        `<div class="alert alert-warning">You have ${data.pendingPayments.length} pending payment(s). Visit <a href="payments.html" style="text-decoration:underline;font-weight:700">Payments</a> to view details.</div>`;
    }

    // Recent attendance
    const attBox = document.getElementById('recent-attendance');
    if (!data.recentAttendance.length) {
      attBox.innerHTML = '<div class="empty-state">No attendance records yet.</div>';
    } else {
      attBox.innerHTML = `
        <table>
          <thead><tr><th>Date</th><th>Check-In</th><th>Source</th></tr></thead>
          <tbody>
            ${data.recentAttendance
              .map(
                (a) => `<tr>
                  <td>${GymApp.formatDate(a.attendance_date)}</td>
                  <td>${GymApp.formatDateTime(a.check_in_at)}</td>
                  <td>${GymApp.badge(a.source)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
    }

    // Recent payments
    const payBox = document.getElementById('recent-payments');
    if (!data.payments.length) {
      payBox.innerHTML = '<div class="empty-state">No payment history yet.</div>';
    } else {
      payBox.innerHTML = `
        <table>
          <thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${data.payments
              .slice(0, 6)
              .map(
                (p) => `<tr>
                  <td>${GymApp.formatDate(p.payment_date)}</td>
                  <td>${GymApp.escapeHtml(p.membership_plans?.name || '-')}</td>
                  <td>${GymApp.formatMoney(p.amount)}</td>
                  <td>${GymApp.badge(p.status)}</td>
                  <td><button type="button" class="btn btn-sm btn-outline" onclick="GymApp.showReceipt('${p.id}')">Receipt</button></td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
    }

    // Announcements
    const annBox = document.getElementById('member-announcements');
    if (!data.announcements.length) {
      annBox.innerHTML = '<div class="empty-state">No announcements right now.</div>';
    } else {
      annBox.innerHTML = data.announcements
        .map(
          (a) => `
          <div class="announcement-item">
            <strong>${GymApp.escapeHtml(a.title)}</strong>
            <div class="text-sm muted">${GymApp.formatDate(a.created_at)}</div>
            <p class="mt-1" style="margin-bottom:0">${GymApp.escapeHtml(a.body)}</p>
          </div>`
        )
        .join('');
    }

    // Profile summary
    document.getElementById('profile-summary').innerHTML = `
      <div class="receipt-row"><span>Full Name</span><strong>${GymApp.escapeHtml(data.profile.full_name)}</strong></div>
      <div class="receipt-row"><span>Email</span><span>${GymApp.escapeHtml(data.profile.email)}</span></div>
      <div class="receipt-row"><span>Phone</span><span>${GymApp.escapeHtml(data.profile.phone || 'Not added')}</span></div>
      <div class="receipt-row"><span>Emergency Contact</span><span>${GymApp.escapeHtml(data.profile.emergency_contact || 'Not added')}</span></div>
      <div class="receipt-row"><span>Address</span><span>${GymApp.escapeHtml(data.profile.address || 'Not added')}</span></div>
    `;
  } catch (err) {
    GymApp.toast(err.message, 'error');
  }
});
