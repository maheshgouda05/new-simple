// ============================================================================
// Frontend Configuration
// Edit API_BASE_URL after deploying the backend to Render.
// SECURITY: NEVER put SUPABASE_SERVICE_ROLE_KEY or Razorpay secret keys here!
// ============================================================================
window.APP_CONFIG = {
  API_BASE_URL:
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? 'http://localhost:5001/api'
      : 'https://YOUR-RENDER-BACKEND.onrender.com/api'
};
