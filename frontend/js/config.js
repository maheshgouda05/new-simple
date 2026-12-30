
// ============================================================================
// Frontend Configuration
// Simple Gym Management
// Backend hosted on Render
// ============================================================================

window.APP_CONFIG = {
  API_BASE_URL:
    window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
      ? 'http://localhost:5001/api'
      : 'https://new-simple.onrender.com/api'
};
