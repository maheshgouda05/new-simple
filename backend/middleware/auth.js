const { supabaseAdmin, isSupabaseConfigured, hashApiKey, safeEqual } = require('../config/supabase');

function ensureSupabase(req, res, next) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return res.status(503).json({
      error: 'Database is not configured yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in backend/.env.'
    });
  }
  next();
}

// Verify Supabase JWT from Authorization: Bearer <token> and load authoritative profile from PostgreSQL
async function requireAuth(req, res, next) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return res.status(503).json({ error: 'Database is not configured yet.' });
  }

  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  const token = header.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing access token.' });
  }

  try {
    const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !userData?.user) {
      return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', userData.user.id)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'User profile not found. Contact the gym owner.' });
    }

    if (!profile.is_active) {
      return res.status(403).json({ error: 'Your account has been deactivated. Contact the gym owner.' });
    }

    req.user = userData.user;
    req.profile = profile;
    req.accessToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

// Must be used AFTER requireAuth. NEVER trusts role from request body/headers.
// Strictly allows ONLY the main gym owner (blocks admins and members).
function requireOwner(req, res, next) {
  if (!req.profile || req.profile.role !== 'owner') {
    return res.status(403).json({ error: 'Owner access required.' });
  }
  next();
}

// Allows active 'owner' OR 'admin' staff accounts (blocks members).
function requireAdminOrOwner(req, res, next) {
  if (!req.profile || !['owner', 'admin'].includes(req.profile.role)) {
    return res.status(403).json({ error: 'Admin or owner access required.' });
  }
  next();
}

// Authenticate fingerprint scanner bridge requests using x-device-code + x-device-key headers
async function requireDeviceKey(req, res, next) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return res.status(503).json({ error: 'Database is not configured yet.' });
  }

  const deviceCode = String(req.headers['x-device-code'] || req.body?.device_code || '').trim();
  const deviceKey = String(req.headers['x-device-key'] || '').trim();

  if (!deviceCode || !deviceKey) {
    return res.status(401).json({ error: 'Missing x-device-code or x-device-key header.' });
  }

  try {
    const { data: device, error } = await supabaseAdmin
      .from('fingerprint_devices')
      .select('*')
      .eq('device_code', deviceCode)
      .single();

    if (error || !device) {
      return res.status(401).json({ error: 'Unknown fingerprint device.' });
    }

    if (device.status !== 'active') {
      return res.status(403).json({ error: `Device is currently '${device.status}'. Activate it in the Owner Dashboard.` });
    }

    const incomingHash = hashApiKey(deviceKey);
    if (!safeEqual(incomingHash, device.api_key_hash)) {
      return res.status(401).json({ error: 'Invalid device API key.' });
    }

    req.device = device;
    next();
  } catch (err) {
    next(err);
  }
}

function errorHandler(err, req, res, _next) {
  console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err.message);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  if (err.message === 'CORS origin not allowed') {
    return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
  }
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: status >= 500 ? 'Internal server error. Please try again.' : err.message
  });
}

module.exports = { ensureSupabase, requireAuth, requireOwner, requireAdminOrOwner, requireDeviceKey, errorHandler };
