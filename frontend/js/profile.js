// Powers profile.html (shared for member and owner)
document.addEventListener('DOMContentLoaded', async () => {
  GymApp.loadBranding();
  const user = await GymApp.requireSession();
  if (!user) return;

  document.getElementById('profile-role').textContent = user.is_demo ? `${user.role} (DEMO)` : user.role;
  document.getElementById('prof-email').value = user.email || '';
  document.getElementById('prof-code').value = user.member_code || (user.role === 'owner' ? 'OWNER' : '—');
  document.getElementById('prof-name').value = user.full_name || '';
  document.getElementById('prof-phone').value = user.phone || '';
  document.getElementById('prof-gender').value = user.gender || '';
  document.getElementById('prof-dob').value = user.date_of_birth || '';
  document.getElementById('prof-address').value = user.address || '';
  document.getElementById('prof-emergency').value = user.emergency_contact || '';

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        full_name: document.getElementById('prof-name').value.trim(),
        phone: document.getElementById('prof-phone').value.trim(),
        gender: document.getElementById('prof-gender').value,
        date_of_birth: document.getElementById('prof-dob').value || null,
        address: document.getElementById('prof-address').value.trim(),
        emergency_contact: document.getElementById('prof-emergency').value.trim()
      };
      const res = await GymApp.request('/member/profile', { method: 'PUT', body: payload });
      localStorage.setItem('sgm_user', JSON.stringify(res.profile));
      GymApp.toast('Profile saved!', 'success');
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });

  const pwForm = document.getElementById('password-form');
  if (user.is_demo && pwForm) {
    const notice = document.createElement('div');
    notice.className = 'alert alert-warning';
    notice.textContent = 'Password changes are disabled for the shared Demo Admin account.';
    pwForm.insertAdjacentElement('beforebegin', notice);
    pwForm.querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
  }

  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (user.is_demo) return;
    const p1 = document.getElementById('new-password').value;
    const p2 = document.getElementById('confirm-password').value;
    if (p1 !== p2) return GymApp.toast('Passwords do not match.', 'error');
    try {
      await GymApp.request('/auth/update-password', { method: 'POST', body: { new_password: p1 } });
      e.target.reset();
      GymApp.toast('Password updated successfully!', 'success');
    } catch (err) {
      GymApp.toast(err.message, 'error');
    }
  });
});
