const crypto = require('crypto');
const { safeEqual } = require('../config/supabase');

const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_TOKEN_TYP = 'sgm_demo';
const DEMO_TOKEN_ISS = 'sgm-demo-auth';
const DEMO_TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12 hours

// Use an explicit env var if provided, otherwise derive a stable internal secret
// from the server-only key (hashed with domain separation — never exposed),
// or fall back to an ephemeral CSPRNG secret for local runs without env vars.
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getDemoSigningSecret() {
  if (process.env.DEMO_JWT_SECRET && process.env.DEMO_JWT_SECRET.length >= 16) {
    return crypto.createHash('sha256').update(`sgm-demo-env-v1:${process.env.DEMO_JWT_SECRET}`).digest();
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return crypto.createHash('sha256').update(`sgm-demo-derived-v1:${process.env.SUPABASE_SERVICE_ROLE_KEY}`).digest();
  }
  return crypto.createHash('sha256').update(`sgm-demo-ephemeral-v1:${EPHEMERAL_SECRET}`).digest();
}

function isDemoEnabled() {
  return String(process.env.DEMO_MODE_ENABLED || 'true').toLowerCase() !== 'false';
}

function getDemoCredentials() {
  return {
    email: String(process.env.DEMO_ADMIN_EMAIL || 'demo.admin@ironpeakdemo.com').trim().toLowerCase(),
    password: String(process.env.DEMO_ADMIN_PASSWORD || 'DemoGym@2026!')
  };
}

function isDemoEmail(email) {
  if (!isDemoEnabled()) return false;
  const creds = getDemoCredentials();
  return String(email || '').trim().toLowerCase() === creds.email;
}

function verifyDemoCredentials(email, password) {
  if (!isDemoEnabled()) return false;
  const creds = getDemoCredentials();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const emailOk = safeEqual(normalizedEmail, creds.email);
  const passwordOk = safeEqual(String(password || ''), creds.password);
  return emailOk && passwordOk;
}

function getDemoUserProfile(overrides = {}) {
  const creds = getDemoCredentials();
  return {
    id: DEMO_USER_ID,
    email: creds.email,
    full_name: overrides.full_name || 'Demo Gym Owner',
    phone: overrides.phone ?? '+91 98000 00000',
    role: 'owner',
    member_code: 'DEMO-OWNER',
    gender: overrides.gender || 'Prefer not to say',
    date_of_birth: overrides.date_of_birth || null,
    address: overrides.address ?? 'Demo Showcase Branch, 100 Feet Road, Indiranagar, Bengaluru',
    emergency_contact: overrides.emergency_contact ?? 'Demo Desk (+91 98000 00001)',
    avatar_url: '',
    is_active: true,
    is_demo: true
  };
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) base64 += '=';
  return Buffer.from(base64, 'base64').toString('utf8');
}

function createDemoSession(sessionId = null) {
  const sid = sessionId || crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const exp = now + DEMO_TOKEN_TTL_SECONDS;

  const header = { alg: 'HS256', typ: DEMO_TOKEN_TYP };
  const payload = {
    sub: DEMO_USER_ID,
    email: getDemoCredentials().email,
    role: 'owner',
    is_demo: true,
    typ: DEMO_TOKEN_TYP,
    iss: DEMO_TOKEN_ISS,
    sid,
    iat: now,
    exp
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const sig = crypto
    .createHmac('sha256', getDemoSigningSecret())
    .update(signingInput)
    .digest();
  const encodedSig = base64UrlEncode(sig);

  return {
    sessionId: sid,
    session: {
      access_token: `${signingInput}.${encodedSig}`,
      refresh_token: null,
      expires_at: exp
    }
  };
}

// Returns:
//   { isDemoToken: false } when token is NOT a demo token (so caller falls back to Supabase auth)
//   { isDemoToken: true, valid: true, payload } when verified demo JWT
//   { isDemoToken: true, valid: false, error } when forged/expired/disabled demo JWT
function inspectDemoToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return { isDemoToken: false };

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]));
    payload = JSON.parse(base64UrlDecode(parts[1]));
  } catch {
    return { isDemoToken: false };
  }

  // Only claim tokens explicitly tagged with our demo header/issuer
  if (header?.typ !== DEMO_TOKEN_TYP && payload?.iss !== DEMO_TOKEN_ISS && payload?.typ !== DEMO_TOKEN_TYP) {
    return { isDemoToken: false };
  }

  if (!isDemoEnabled()) {
    return { isDemoToken: true, valid: false, error: 'Demo mode is currently disabled.' };
  }

  if (header?.alg !== 'HS256' || header?.typ !== DEMO_TOKEN_TYP || payload?.iss !== DEMO_TOKEN_ISS) {
    return { isDemoToken: true, valid: false, error: 'Invalid demo session token.' };
  }

  const signingInput = `${parts[0]}.${parts[1]}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getDemoSigningSecret()).update(signingInput).digest()
  );

  if (!safeEqual(parts[2], expectedSig)) {
    return { isDemoToken: true, valid: false, error: 'Invalid demo session signature.' };
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= now) {
    return { isDemoToken: true, valid: false, error: 'Demo session expired. Please click Demo Admin Login again.' };
  }

  if (!payload.sid || typeof payload.sid !== 'string') {
    return { isDemoToken: true, valid: false, error: 'Malformed demo session.' };
  }

  return { isDemoToken: true, valid: true, payload };
}

module.exports = {
  DEMO_USER_ID,
  isDemoEnabled,
  getDemoCredentials,
  isDemoEmail,
  verifyDemoCredentials,
  getDemoUserProfile,
  createDemoSession,
  inspectDemoToken
};
