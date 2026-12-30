// Powers index.html (Public Gym Website)
document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('footer-year').textContent = new Date().getFullYear();

  // If user is already logged in, update navbar nicely
  const storedUser = GymApp.getStoredUser();
  if (GymApp.getToken() && storedUser) {
    const nav = document.getElementById('nav-links');
    const dashUrl = storedUser.role === 'owner' ? 'owner-dashboard.html' : 'member-dashboard.html';
    const existingLogin = nav.querySelector('a[href="login.html"]');
    if (existingLogin) {
      existingLogin.href = dashUrl;
      existingLogin.textContent = 'Dashboard';
    }
  }

  try {
    const { gym, plans, announcements } = await GymApp.request('/public/gym', { auth: false });

    document.title = `${gym.gym_name || 'Simple Gym'} – Official Website`;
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

    document.getElementById('hero-title').textContent = gym.gym_name || 'Build Strength. Stay Consistent.';
    document.getElementById('hero-tagline').textContent = gym.tagline || 'Modern equipment, supportive trainers, and simple membership management.';
    document.getElementById('hero-hours').textContent =
      gym.opening_hours && gym.closing_hours
        ? `Open ${gym.opening_hours} – ${gym.closing_hours}`
        : 'Open Daily';

    document.getElementById('about-text').textContent = gym.about_text || '';
    document.getElementById('timings-note').textContent = gym.timings_note || 'Check front desk for holiday hours.';
    document.getElementById('hours-range').textContent =
      gym.opening_hours && gym.closing_hours ? `${gym.opening_hours} to ${gym.closing_hours}` : '—';
    document.getElementById('membership-info').textContent =
      gym.membership_info || 'Flexible plans with online and cash payment options.';

    document.getElementById('contact-address').textContent = gym.address || '—';
    const phoneEl = document.getElementById('contact-phone');
    phoneEl.textContent = gym.phone || '—';
    phoneEl.href = gym.phone ? `tel:${gym.phone.replace(/\s+/g, '')}` : '#';
    const emailEl = document.getElementById('contact-email');
    emailEl.textContent = gym.email || '—';
    emailEl.href = gym.email ? `mailto:${gym.email}` : '#';
    document.getElementById('contact-timings').textContent = gym.timings_note || `${gym.opening_hours || ''} – ${gym.closing_hours || ''}`;
    document.getElementById('maps-link').href = GymApp.safeUrl(gym.maps_url, 'https://maps.google.com');

    // Facilities
    const facilities = Array.isArray(gym.facilities) ? gym.facilities : [];
    const facGrid = document.getElementById('facilities-grid');
    if (facilities.length === 0) {
      facGrid.innerHTML = '<div class="empty-state">Facilities list will be updated soon.</div>';
    } else {
      facGrid.innerHTML = facilities
        .map((f) => `<div class="facility-item"><span class="facility-dot"></span><span>${GymApp.escapeHtml(f)}</span></div>`)
        .join('');
    }

    // Plans
    const plansGrid = document.getElementById('plans-grid');
    if (!plans || plans.length === 0) {
      plansGrid.innerHTML = '<div class="empty-state">No membership plans published yet.</div>';
    } else {
      plansGrid.innerHTML = plans
        .map((p) => {
          const features = Array.isArray(p.features) ? p.features : [];
          return `
            <div class="card plan-card">
              <h3>${GymApp.escapeHtml(p.name)}</h3>
              <div class="plan-price">${GymApp.formatMoney(p.price)} <span>/ ${p.duration_months} month${p.duration_months > 1 ? 's' : ''}</span></div>
              <p class="muted text-sm">${GymApp.escapeHtml(p.description || '')}</p>
              <ul class="plan-features">
                ${features.map((f) => `<li>${GymApp.escapeHtml(f)}</li>`).join('')}
              </ul>
              <a href="register.html" class="btn btn-primary btn-block">Join Now</a>
            </div>`;
        })
        .join('');
    }

    // Trainers
    const trainers = Array.isArray(gym.trainers) ? gym.trainers : [];
    const trainersGrid = document.getElementById('trainers-grid');
    if (trainers.length === 0) {
      trainersGrid.innerHTML = '<div class="empty-state">Trainer profiles will be added soon.</div>';
    } else {
      trainersGrid.innerHTML = trainers
        .map((t) => {
          const photo = GymApp.safeUrl(t.photo_url, 'assets/logo.svg');
          return `
            <div class="card trainer-card">
              <img src="${GymApp.escapeHtml(photo)}" alt="${GymApp.escapeHtml(t.name)}" loading="lazy">
              <h3>${GymApp.escapeHtml(t.name)}</h3>
              <div class="trainer-role">${GymApp.escapeHtml(t.specialty || 'Certified Coach')}${t.experience ? ` · ${GymApp.escapeHtml(t.experience)}` : ''}</div>
              <p class="muted text-sm">${GymApp.escapeHtml(t.bio || '')}</p>
            </div>`;
        })
        .join('');
    }

    // Announcements
    if (Array.isArray(announcements) && announcements.length > 0) {
      document.getElementById('announcements-section').classList.remove('hidden');
      document.getElementById('public-announcements').innerHTML = announcements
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
  } catch (err) {
    document.getElementById('public-setup-warning').classList.remove('hidden');
    document.getElementById('facilities-grid').innerHTML = '<div class="empty-state">Connect the backend API to load facilities.</div>';
    document.getElementById('plans-grid').innerHTML = '<div class="empty-state">Connect the backend API to load membership plans.</div>';
    document.getElementById('trainers-grid').innerHTML = '<div class="empty-state">Connect the backend API to load trainers.</div>';
    document.getElementById('about-text').textContent = 'Connect the backend server and Supabase database to display live gym information.';
    document.getElementById('timings-note').textContent = 'Not loaded yet';
  }
});
