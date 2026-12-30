// Powers membership.html (works for both Member & Owner)
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession();
  if (!user) return;

  if (user.role === 'owner') {
    document.getElementById('ms-page-title').textContent = 'Memberships & Plans Overview';
    document.getElementById('ms-page-sub').textContent = 'View all plans and member subscription expiry dates.';
    document.getElementById('ms-owner-view').classList.remove('hidden');
    loadOwnerView();
  } else {
    document.getElementById('ms-member-view').classList.remove('hidden');
    loadMemberView();
  }

  async function loadMemberView() {
    try {
      const [dash, plansRes] = await Promise.all([
        GymApp.request('/member/dashboard'),
        GymApp.request('/public/plans', { auth: false })
      ]);

      const infoEl = document.getElementById('current-plan-info');
      if (dash.currentMembership) {
        infoEl.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;gap:1.5rem;align-items:center;margin-top:0.5rem">
            <div><span class="muted text-sm">Plan</span><br><strong>${GymApp.escapeHtml(dash.currentMembership.membership_plans?.name)}</strong></div>
            <div><span class="muted text-sm">Status</span><br>${GymApp.badge(dash.membershipStatus)}</div>
            <div><span class="muted text-sm">Start Date</span><br><strong>${GymApp.formatDate(dash.currentMembership.start_date)}</strong></div>
            <div><span class="muted text-sm">Expiry Date</span><br><strong>${GymApp.formatDate(dash.currentMembership.expiry_date)}</strong></div>
          </div>`;
      } else {
        infoEl.innerHTML = '<p class="muted">You do not have an active membership plan yet. Choose a plan below to get started.</p>';
      }

      const onlineEnabled = Boolean(plansRes.onlinePaymentsEnabled);
      const noteEl = document.getElementById('online-payment-note');
      if (!onlineEnabled) {
        noteEl.textContent = 'Online Razorpay checkout is not configured yet. You can submit a Cash Renewal request and pay at the front desk.';
        noteEl.classList.remove('hidden');
      }

      const grid = document.getElementById('member-plans-grid');
      if (!plansRes.plans.length) {
        grid.innerHTML = '<div class="empty-state">No plans available right now.</div>';
      } else {
        grid.innerHTML = plansRes.plans
          .map((p) => {
            const features = Array.isArray(p.features) ? p.features : [];
            return `
              <div class="card plan-card">
                <h3>${GymApp.escapeHtml(p.name)}</h3>
                <div class="plan-price">${GymApp.formatMoney(p.price)} <span>/ ${p.duration_months} mo</span></div>
                <p class="muted text-sm">${GymApp.escapeHtml(p.description || '')}</p>
                <ul class="plan-features">${features.map((f) => `<li>${GymApp.escapeHtml(f)}</li>`).join('')}</ul>
                <div style="display:flex;flex-direction:column;gap:0.45rem">
                  ${onlineEnabled ? `<button type="button" class="btn btn-primary btn-block" data-pay-online="${p.id}">Pay Online (Razorpay)</button>` : ''}
                  <button type="button" class="btn ${onlineEnabled ? 'btn-outline' : 'btn-primary'} btn-block" data-pay-cash="${p.id}">Request Cash Payment</button>
                </div>
              </div>`;
          })
          .join('');

        grid.querySelectorAll('[data-pay-online]').forEach((btn) => {
          btn.addEventListener('click', () => {
            GymApp.startOnlinePayment(btn.dataset.payOnline, () => loadMemberView());
          });
        });

        grid.querySelectorAll('[data-pay-cash]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
              const res = await GymApp.request('/payments/cash-request', {
                method: 'POST',
                body: { plan_id: btn.dataset.payCash }
              });
              GymApp.toast(res.message, 'success');
              loadMemberView();
            } catch (err) {
              GymApp.toast(err.message, 'error');
            } finally {
              btn.disabled = false;
            }
          });
        });
      }

      const hist = document.getElementById('member-ms-history');
      if (!dash.memberships.length) {
        hist.innerHTML = '<div class="empty-state">No membership history yet.</div>';
      } else {
        hist.innerHTML = `
          <table>
            <thead><tr><th>Plan</th><th>Start</th><th>Expiry</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              ${dash.memberships
                .map(
                  (m) => `<tr>
                    <td>${GymApp.escapeHtml(m.membership_plans?.name || '-')}</td>
                    <td>${GymApp.formatDate(m.start_date)}</td>
                    <td>${GymApp.formatDate(m.expiry_date)}</td>
                    <td>${GymApp.formatMoney(m.amount_paid)}</td>
                    <td>${GymApp.badge(m.status)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`;
      }
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }

  async function loadOwnerView() {
    try {
      const [plansRes, msRes] = await Promise.all([
        GymApp.request('/owner/plans'),
        GymApp.request('/owner/memberships')
      ]);

      document.getElementById('owner-ms-plans').innerHTML = plansRes.plans.length
        ? `<table><thead><tr><th>Name</th><th>Duration</th><th>Price</th><th>Used</th><th>Status</th></tr></thead><tbody>
            ${plansRes.plans
              .map(
                (p) => `<tr>
                  <td><strong>${GymApp.escapeHtml(p.name)}</strong></td>
                  <td>${p.duration_months} month(s)</td>
                  <td>${GymApp.formatMoney(p.price)}</td>
                  <td>${p.usage_count}</td>
                  <td>${GymApp.badge(p.is_active ? 'active' : 'inactive')}</td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No plans created yet.</div>';

      document.getElementById('owner-ms-list').innerHTML = msRes.memberships.length
        ? `<table><thead><tr><th>Member</th><th>Plan</th><th>Start</th><th>Expiry</th><th>Amount</th><th>Status</th></tr></thead><tbody>
            ${msRes.memberships
              .map(
                (m) => `<tr>
                  <td>${GymApp.escapeHtml(m.profiles?.full_name || '-')}<br><span class="text-sm muted">${GymApp.escapeHtml(m.profiles?.member_code || '')}</span></td>
                  <td>${GymApp.escapeHtml(m.membership_plans?.name || '-')}</td>
                  <td>${GymApp.formatDate(m.start_date)}</td>
                  <td>${GymApp.formatDate(m.expiry_date)}</td>
                  <td>${GymApp.formatMoney(m.amount_paid)}</td>
                  <td>${GymApp.badge(m.effective_status)}</td>
                </tr>`
              )
              .join('')}
          </tbody></table>`
        : '<div class="empty-state">No memberships assigned yet.</div>';
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  }
});
