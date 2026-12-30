// Powers attendance.html (Member own history OR Owner daily view)
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession();
  if (!user) return;

  if (user.role === 'owner') {
    document.getElementById('att-page-title').textContent = 'Attendance Management';
    document.getElementById('att-page-sub').textContent = 'Mark daily attendance and inspect member check-ins.';
    document.getElementById('att-owner-view').classList.remove('hidden');
    document.getElementById('p-att-date').value = GymApp.todayISO();
    document.getElementById('p-att-filter-date').value = GymApp.todayISO();

    const loadOwnerAttendance = async () => {
      try {
        const d = document.getElementById('p-att-filter-date').value;
        const s = document.getElementById('p-att-search').value.trim();
        const params = new URLSearchParams();
        if (d) params.set('date', d);
        if (s) params.set('search', s);
        const { attendance } = await GymApp.request(`/owner/attendance?${params.toString()}`);
        document.getElementById('owner-att-list').innerHTML = attendance.length
          ? `<table><thead><tr><th>Date</th><th>Member</th><th>Check-In</th><th>Source</th><th>Notes</th></tr></thead><tbody>
              ${attendance
                .map(
                  (a) => `<tr>
                    <td>${GymApp.formatDate(a.attendance_date)}</td>
                    <td><strong>${GymApp.escapeHtml(a.profiles?.full_name || '-')}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(a.profiles?.member_code || '')}</span></td>
                    <td>${GymApp.formatDateTime(a.check_in_at)}</td>
                    <td>${GymApp.badge(a.source)}</td>
                    <td>${GymApp.escapeHtml(a.notes || '')}</td>
                  </tr>`
                )
                .join('')}
            </tbody></table>`
          : '<div class="empty-state">No attendance records match this filter.</div>';
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    };

    try {
      const { members } = await GymApp.request('/owner/members');
      const sel = document.getElementById('p-att-member');
      sel.innerHTML = members.map((m) => `<option value="${m.id}">${GymApp.escapeHtml(m.full_name)} (${GymApp.escapeHtml(m.member_code || '')})</option>`).join('');
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }

    document.getElementById('page-att-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await GymApp.request('/owner/attendance', {
          method: 'POST',
          body: {
            member_id: document.getElementById('p-att-member').value,
            attendance_date: document.getElementById('p-att-date').value,
            notes: document.getElementById('p-att-notes').value.trim()
          }
        });
        GymApp.toast(res.message, 'success');
        document.getElementById('p-att-notes').value = '';
        loadOwnerAttendance();
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    });

    document.getElementById('p-att-filter-btn').addEventListener('click', loadOwnerAttendance);
    loadOwnerAttendance();
  } else {
    document.getElementById('att-member-view').classList.remove('hidden');
    const monthInput = document.getElementById('member-att-month');
    monthInput.value = GymApp.currentMonth();

    const loadMemberAttendance = async () => {
      try {
        const q = monthInput.value ? `?month=${encodeURIComponent(monthInput.value)}` : '';
        const { attendance, totalVisits } = await GymApp.request(`/member/attendance${q}`);
        document.getElementById('member-att-count').textContent = totalVisits;
        document.getElementById('member-att-table').innerHTML = attendance.length
          ? `<table><thead><tr><th>Date</th><th>Check-In</th><th>Check-Out</th><th>Source</th><th>Notes</th></tr></thead><tbody>
              ${attendance
                .map(
                  (a) => `<tr>
                    <td>${GymApp.formatDate(a.attendance_date)}</td>
                    <td>${GymApp.formatDateTime(a.check_in_at)}</td>
                    <td>${a.check_out_at ? GymApp.formatDateTime(a.check_out_at) : '—'}</td>
                    <td>${GymApp.badge(a.source)}</td>
                    <td>${GymApp.escapeHtml(a.notes || '')}</td>
                  </tr>`
                )
                .join('')}
            </tbody></table>`
          : '<div class="empty-state">No attendance records for this month.</div>';
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    };

    monthInput.addEventListener('change', loadMemberAttendance);
    loadMemberAttendance();
  }
});
