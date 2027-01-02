// Powers index.html (Public Gym Website — minimal & mobile-first)
document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('footer-year').textContent = new Date().getFullYear();

  // If user is already logged in, update navbar link to Dashboard
  const storedUser = GymApp.getStoredUser();
  if (GymApp.getToken() && storedUser) {
    const dashUrl = storedUser.role === 'owner' ? 'owner-dashboard.html' : 'member-dashboard.html';
    document.querySelectorAll('a[href="login.html"]').forEach((a) => {
      if (a.closest('.navbar')) {
        a.href = dashUrl;
        a.textContent = 'Dashboard';
      }
    });
  }

  try {
    const { gym, plans, announcements } = await GymApp.request('/public/gym', { auth: false });

    document.title = gym.gym_name || 'Simple Gym';
    document.querySelectorAll('[data-gym-name]').forEach((el) => {
      el.textContent = gym.gym_name || 'Simple Gym';
    });
    document.querySelectorAll('[data-gym-logo]').forEach((el) => {
      el.src = GymApp.safeUrl(gym.logo_url, 'assets/logo.svg');
    });

    if (gym.hero_image_url) {
      document.getElementById('hero-image').src = GymApp.safeUrl(
        gym.hero_image_url,
        'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80'
      );
    }

    document.getElementById('hero-title').textContent = gym.gym_name || 'Simple Gym';
    document.getElementById('hero-tagline').textContent = gym.tagline || 'Strength, cardio, and coaching.';
    document.getElementById('hero-hours').textContent =
      gym.opening_hours && gym.closing_hours
        ? `Open ${gym.opening_hours} – ${gym.closing_hours}`
        : 'Open Daily';

    document.getElementById('timings-note').textContent = gym.timings_note || '—';
    document.getElementById('hours-range').textContent =
      gym.opening_hours && gym.closing_hours ? `${gym.opening_hours} – ${gym.closing_hours}` : '—';

    document.getElementById('contact-address').textContent = gym.address || '—';
    const phoneEl = document.getElementById('contact-phone');
    phoneEl.textContent = gym.phone || '—';
    phoneEl.href = gym.phone ? `tel:${gym.phone.replace(/\s+/g, '')}` : '#';
    const emailEl = document.getElementById('contact-email');
    emailEl.textContent = gym.email || '—';
    emailEl.href = gym.email ? `mailto:${gym.email}` : '#';
    document.getElementById('contact-timings').textContent = gym.timings_note || '—';
    document.getElementById('maps-link').href = GymApp.safeUrl(gym.maps_url, 'https://maps.google.com');

    // Facilities (clean rounded chips)
    const facilities = Array.isArray(gym.facilities) ? gym.facilities : [];
    const facGrid = document.getElementById('facilities-grid');
    facGrid.innerHTML = facilities.length
      ? facilities.map((f) => `<span class="chip"><span class="chip-dot"></span>${GymApp.escapeHtml(f)}</span>`).join('')
      : '<div class="empty-state">No facilities listed yet.</div>';

    // Plans
    const plansGrid = document.getElementById('plans-grid');
    plansGrid.innerHTML = plans?.length
      ? plans
          .map((p) => {
            const features = Array.isArray(p.features) ? p.features : [];
            return `
              <div class="card plan-card">
                <h3>${GymApp.escapeHtml(p.name)}</h3>
                <div class="plan-price">${GymApp.formatMoney(p.price)} <span>/ ${p.duration_months} mo</span></div>
                <ul class="plan-features">${features.map((f) => `<li>${GymApp.escapeHtml(f)}</li>`).join('')}</ul>
                <a href="register.html" class="btn btn-primary btn-block">Join</a>
              </div>`;
          })
          .join('')
      : '<div class="empty-state">No plans published yet.</div>';

    // Trainers
    const trainers = Array.isArray(gym.trainers) ? gym.trainers : [];
    const trainersGrid = document.getElementById('trainers-grid');
    trainersGrid.innerHTML = trainers.length
      ? trainers
          .map((t) => {
            const photo = GymApp.safeUrl(t.photo_url, 'assets/logo.svg');
            return `
              <div class="card trainer-card">
                <img src="${GymApp.escapeHtml(photo)}" alt="${GymApp.escapeHtml(t.name)}" loading="lazy">
                <h3>${GymApp.escapeHtml(t.name)}</h3>
                <div class="trainer-role">${GymApp.escapeHtml(t.specialty || 'Coach')}${t.experience ? ` · ${GymApp.escapeHtml(t.experience)}` : ''}</div>
              </div>`;
          })
          .join('')
      : '<div class="empty-state">No trainers listed yet.</div>';

    // Announcements
    if (Array.isArray(announcements) && announcements.length > 0) {
      document.getElementById('announcements-section').classList.remove('hidden');
      document.getElementById('public-announcements').innerHTML = announcements
        .slice(0, 3)
        .map(
          (a) => `
          <div class="announcement-item">
            <strong>${GymApp.escapeHtml(a.title)}</strong>
            <div class="text-sm muted">${GymApp.formatDate(a.created_at)}</div>
            <p class="mt-1" style="font-size:0.86rem">${GymApp.escapeHtml(a.body)}</p>
          </div>`
        )
        .join('');
    }
  } catch {
    document.getElementById('public-setup-warning').classList.remove('hidden');
    document.getElementById('facilities-grid').innerHTML = '<div class="empty-state">Backend offline.</div>';
    document.getElementById('plans-grid').innerHTML = '<div class="empty-state">Backend offline.</div>';
    document.getElementById('trainers-grid').innerHTML = '<div class="empty-state">Backend offline.</div>';
  }
});
