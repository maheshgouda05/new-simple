// Powers member-dashboard.html (clean mobile-first overview)
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession({ role: 'member' });
  if (!user) return;

  try {
    const data = await GymApp.request('/member/dashboard');
    const firstName = (data.profile.full_name || 'Member').split(' ')[0];
    document.getElementById('welcome-title').textContent = `Hi, ${firstName}`;
    document.getElementById('member-code').textContent = data.profile.member_code || '—';

    document.getElementById('stat-status').innerHTML = GymApp.badge(data.membershipStatus);

    if (data.currentMembership) {
      document.getElementById('stat-plan').textContent = data.currentMembership.membership_plans?.name || 'Active Plan';
      document.getElementById('stat-expiry').textContent = GymApp.formatDate(data.currentMembership.expiry_date);
      document.getElementById('stat-start').textContent = GymApp.formatDate(data.currentMembership.start_date);
    } else {
      document.getElementById('stat-plan').textContent = 'No active plan';
      document.getElementById('stat-expiry').textContent = '—';
      document.getElementById('stat-start').textContent = '—';
    }

    document.getElementById('stat-visits').textContent = data.totalVisits;
    document.getElementById('stat-pending-count').textContent = data.pendingPayments.length;
    GymApp.updateOccupancyUI('member-live-occupancy', data.liveOccupancy);
    GymApp.startOccupancyPolling('member-live-occupancy', 15000);

    if (data.membershipStatus === 'expired') {
      document.getElementById('member-alert').innerHTML =
        `<div class="alert alert-danger">Membership expired. <a href="membership.html" style="text-decoration:underline;font-weight:700">Renew</a></div>`;
    } else if (data.pendingPayments.length > 0) {
      document.getElementById('member-alert').innerHTML =
        `<div class="alert alert-warning">${data.pendingPayments.length} pending payment(s). <a href="payments.html" style="text-decoration:underline;font-weight:700">View</a></div>`;
    }

    // Recent attendance
    const attBox = document.getElementById('recent-attendance');
    attBox.innerHTML = data.recentAttendance.length
      ? `<table>
          <thead><tr><th>Date</th><th>Time</th><th>Source</th></tr></thead>
          <tbody>
            ${data.recentAttendance
              .slice(0, 6)
              .map(
                (a) => `<tr>
                  <td><strong>${GymApp.formatDate(a.attendance_date)}</strong></td>
                  <td>${GymApp.formatDateTime(a.check_in_at)}</td>
                  <td>${GymApp.badge(a.source)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`
      : '<div class="empty-state">No check-ins yet.</div>';

    // Recent payments
    const payBox = document.getElementById('recent-payments');
    payBox.innerHTML = data.payments.length
      ? `<table>
          <thead><tr><th>Plan</th><th>Date</th><th>Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${data.payments
              .slice(0, 5)
              .map(
                (p) => `<tr>
                  <td><strong>${GymApp.escapeHtml(p.membership_plans?.name || '-')}</strong></td>
                  <td>${GymApp.formatDate(p.payment_date)}</td>
                  <td>${GymApp.formatMoney(p.amount)}</td>
                  <td>${GymApp.badge(p.status)}</td>
                  <td><button type="button" class="btn btn-sm btn-outline" onclick="GymApp.showReceipt('${p.id}')">Receipt</button></td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`
      : '<div class="empty-state">No payments yet.</div>';

    // Announcements
    const annBox = document.getElementById('member-announcements');
    annBox.innerHTML = data.announcements.length
      ? data.announcements
          .map(
            (a) => `
            <div class="announcement-item">
              <strong>${GymApp.escapeHtml(a.title)}</strong>
              <div class="text-sm muted">${GymApp.formatDate(a.created_at)}</div>
              <p class="mt-1" style="font-size:0.86rem">${GymApp.escapeHtml(a.body)}</p>
            </div>`
          )
          .join('')
      : '<div class="empty-state">No announcements.</div>';
  } catch (err) {
    GymApp.toast(err.message, 'error');
  }
});
