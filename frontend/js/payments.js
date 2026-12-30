// Powers payments.html (Member own payments OR Owner ledger)
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession();
  if (!user) return;

  if (user.role === 'owner') {
    document.getElementById('pay-renew-cta').classList.add('hidden');
    document.getElementById('pay-owner-toolbar').classList.remove('hidden');

    const loadOwnerPayments = async () => {
      try {
        const params = new URLSearchParams();
        const s = document.getElementById('p-pay-search').value.trim();
        const st = document.getElementById('p-pay-status').value;
        if (s) params.set('search', s);
        if (st && st !== 'all') params.set('status', st);
        const { payments } = await GymApp.request(`/owner/payments?${params.toString()}`);

        document.getElementById('payments-list').innerHTML = payments.length
          ? `<table><thead><tr><th>Date</th><th>Member</th><th>Plan</th><th>Method</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead><tbody>
              ${payments
                .map(
                  (p) => `<tr>
                    <td>${GymApp.formatDate(p.payment_date)}</td>
                    <td><strong>${GymApp.escapeHtml(p.profiles?.full_name || '-')}</strong><br><span class="text-sm muted">${GymApp.escapeHtml(p.profiles?.member_code || '')}</span></td>
                    <td>${GymApp.escapeHtml(p.membership_plans?.name || '-')}</td>
                    <td>${GymApp.badge(p.method)}</td>
                    <td><strong>${GymApp.formatMoney(p.amount)}</strong></td>
                    <td>${GymApp.badge(p.status)}</td>
                    <td><button type="button" class="btn btn-sm btn-outline" onclick="GymApp.showReceipt('${p.id}')">View</button></td>
                  </tr>`
                )
                .join('')}
            </tbody></table>`
          : '<div class="empty-state">No payments found.</div>';
      } catch (err) {
        GymApp.toast(err.message, 'error');
      }
    };

    document.getElementById('p-pay-filter-btn').addEventListener('click', loadOwnerPayments);
    loadOwnerPayments();
  } else {
    try {
      const { payments } = await GymApp.request('/member/payments');
      document.getElementById('payments-list').innerHTML = payments.length
        ? `<table><thead><tr><th>Date</th><th>Plan</th><th>Method</th><th>Amount</th><th>Status</th><th>Txn / Receipt</th><th></th></tr></thead><tbody>
            ${payments
              .map(
                (p) => `<tr>
                  <td>${GymApp.formatDate(p.payment_date)}</td>
                  <td>${GymApp.escapeHtml(p.membership_plans?.name || '-')}</td>
                  <td>${GymApp.badge(p.method)}</td>
                  <td><strong>${GymApp.formatMoney(p.amount)}</strong></td>
                  <td>${GymApp.badge(p.status)}</td>
                  <td><span class="code-pill">${GymApp.escapeHtml(p.receipt_number || p.razorpay_payment_id || 'Pending')}</span></td>
                  <td><button type="button" class="btn btn-sm btn-outline" onclick="GymApp.showReceipt('${p.id}')">Receipt</button></td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No payments recorded yet.</div>';
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }
});
