const {
  supabaseAdmin,
  createAuthClient,
  isSupabaseConfigured,
  safeEqual,
  isValidEmail,
  logActivity
} = require('../config/supabase');
const {
  isDemoEnabled,
  getDemoCredentials,
  isDemoEmail,
  verifyDemoCredentials,
  getDemoUserProfile,
  createDemoSession
} = require('../demo/demoAuth');
const { getStore, deleteStore } = require('../demo/demoStore');

// Open registration creates MEMBER accounts only. Never accepts role from client.
async function register(req, res, next) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const password = String(req.body.password || '');

    if (!fullName || fullName.length > 120) {
      return res.status(400).json({ error: 'Please enter your full name (max 120 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (phone.length > 30) {
      return res.status(400).json({ error: 'Phone number is too long.' });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be between 8 and 72 characters.' });
    }

    const authClient = createAuthClient();
    const { data, error } = await authClient.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, phone }
      }
    });

    if (error) {
      const msg = /already/i.test(error.message)
        ? 'An account with this email already exists.'
        : error.message;
      return res.status(400).json({ error: msg });
    }

    // If email confirmation is disabled in Supabase, session is returned immediately
    let profile = null;
    if (data.user) {
      const { data: p } = await supabaseAdmin
        .from('profiles')
        .select('id, email, full_name, phone, role, member_code, is_active')
        .eq('id', data.user.id)
        .single();
      profile = p;
    }

    res.status(201).json({
      message: data.session
        ? 'Registration successful!'
        : 'Registration successful! Please check your email to confirm your account before logging in.',
      session: data.session
        ? {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at
          }
        : null,
      user: profile
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Please enter both email and password.' });
    }

    // Intercept dedicated Demo Admin account strictly on the backend —
    // never touches real Supabase auth or production tables.
    if (isDemoEmail(email)) {
      if (!verifyDemoCredentials(email, password)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      const { sessionId, session } = createDemoSession();
      const store = getStore(sessionId);
      return res.json({
        session,
        user: getDemoUserProfile(store.demoProfile),
        isDemo: true
      });
    }

    if (!isSupabaseConfigured || !supabaseAdmin) {
      return res.status(503).json({
        error: 'Database is not configured yet for real accounts. You can still use Demo Admin Login to explore the MVP.'
      });
    }

    const authClient = createAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });

    if (error || !data?.session || !data?.user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, phone, role, member_code, gender, date_of_birth, address, emergency_contact, avatar_url, is_active')
      .eq('id', data.user.id)
      .single();

    if (profileErr || !profile) {
      return res.status(403).json({ error: 'Profile record not found. Contact the gym owner.' });
    }

    if (!profile.is_active) {
      return res.status(403).json({ error: 'Your account is deactivated. Contact the gym owner.' });
    }

    res.json({
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at
      },
      user: profile,
      isDemo: false
    });
  } catch (err) {
    next(err);
  }
}

// Public metadata for displaying safe Demo Admin credentials on login.html
function getDemoInfo(_req, res) {
  if (!isDemoEnabled()) {
    return res.json({ enabled: false });
  }
  const creds = getDemoCredentials();
  res.json({
    enabled: true,
    email: creds.email,
    password: creds.password,
    label: 'Demo Admin (Read/Write Isolated Sandbox)'
  });
}

// Dedicated backend authentication endpoint for the "Demo Admin Login" button
function demoLogin(_req, res) {
  if (!isDemoEnabled()) {
    return res.status(403).json({ error: 'Demo Admin Login is currently disabled.' });
  }
  const { sessionId, session } = createDemoSession();
  const store = getStore(sessionId);
  res.json({
    message: 'Signed in to isolated Demo Admin sandbox.',
    session,
    user: getDemoUserProfile(store.demoProfile),
    isDemo: true
  });
}

async function logout(req, res) {
  if (req.isDemo) {
    deleteStore(req.demoSessionId);
    return res.json({ message: 'Demo session ended and sandbox cleared.' });
  }
  // Supabase JWTs are stateless on the API; client clears stored tokens.
  try {
    if (req.accessToken && supabaseAdmin) {
      await supabaseAdmin.auth.admin.signOut(req.accessToken);
    }
  } catch (_err) {
    // Ignore sign-out errors so client always completes logout cleanly
  }
  res.json({ message: 'Logged out successfully.' });
}

async function me(req, res) {
  res.json({ user: req.profile, isDemo: Boolean(req.isDemo) });
}

async function forgotPassword(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5500').replace(/\/$/, '');
    const authClient = createAuthClient();
    await authClient.auth.resetPasswordForEmail(email, {
      redirectTo: `${frontendUrl}/login.html?mode=reset`
    });

    // Always return generic success message to prevent email enumeration
    res.json({
      message: 'If an account exists for that email, a password reset link has been sent.'
    });
  } catch (err) {
    next(err);
  }
}

async function updatePassword(req, res, next) {
  try {
    if (req.isDemo) {
      return res.status(403).json({
        error: 'Password changes are disabled for the shared Demo Admin account.'
      });
    }

    const newPassword = String(req.body.new_password || '');
    if (newPassword.length < 8 || newPassword.length > 72) {
      return res.status(400).json({ error: 'New password must be between 8 and 72 characters.' });
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
      password: newPassword
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    await logActivity(req.user.id, 'PASSWORD_UPDATED', 'profile', req.user.id, {});
    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}

// Secure one-time first-owner setup.
// Requires OWNER_SETUP_SECRET env var AND refuses if an owner already exists.
async function setupOwner(req, res, next) {
  try {
    const configuredSecret = process.env.OWNER_SETUP_SECRET || '';
    if (!configuredSecret || configuredSecret.startsWith('replace-') || configuredSecret.length < 16) {
      return res.status(403).json({
        error: 'First-owner setup via API is disabled. Set a strong OWNER_SETUP_SECRET in backend/.env or promote the owner in Supabase SQL Editor.'
      });
    }

    const providedSecret = String(req.headers['x-setup-secret'] || req.body.setup_secret || '');
    if (!safeEqual(providedSecret, configuredSecret)) {
      return res.status(403).json({ error: 'Invalid setup secret.' });
    }

    // Refuse if ANY owner already exists
    const { data: existingOwners, error: checkErr } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('role', 'owner')
      .limit(1);

    if (checkErr) throw checkErr;
    if (existingOwners && existingOwners.length > 0) {
      return res.status(409).json({
        error: 'Gym owner account already exists. Only one owner is allowed.'
      });
    }

    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const fullName = String(req.body.full_name || 'Gym Owner').trim();
    const phone = String(req.body.phone || '').trim();

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid owner email.' });
    }
    if (password.length < 10 || password.length > 72) {
      return res.status(400).json({ error: 'Owner password must be between 10 and 72 characters.' });
    }

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone }
    });

    if (createErr) {
      return res.status(400).json({ error: createErr.message });
    }

    const userId = created.user.id;
    const { data: profile, error: updateErr } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: userId,
        email,
        full_name: fullName,
        phone,
        role: 'owner',
        is_active: true
      })
      .select('id, email, full_name, phone, role, is_active')
      .single();

    if (updateErr) throw updateErr;

    await logActivity(userId, 'OWNER_SETUP_COMPLETED', 'profile', userId, { email });
    res.status(201).json({
      message: 'First gym owner account created! You can now log in and remove OWNER_SETUP_SECRET from backend/.env.',
      owner: profile
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, demoLogin, getDemoInfo, logout, me, forgotPassword, updatePassword, setupOwner };
