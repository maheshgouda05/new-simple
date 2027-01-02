const { supabaseAdmin, isValidEmail, isValidUUID, logActivity } = require('../config/supabase');

// All endpoints in this controller are strictly protected by requireAuth + requireOwner.
// Admins and Members can NEVER call these routes.

// GET /api/owner/admins — list all admin accounts
async function listAdmins(_req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, phone, role, is_active, created_at, updated_at')
      .eq('role', 'admin')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ admins: data || [] });
  } catch (err) {
    next(err);
  }
}

// POST /api/owner/admins — owner manually creates a new admin account
async function createAdmin(req, res, next) {
  try {
    const fullName = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (!fullName || fullName.length > 120) {
      return res.status(400).json({ error: 'Full name is required (max 120 characters).' });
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

    // Create user in Supabase Auth (email pre-confirmed so admin can log in right away)
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone }
    });

    if (createErr) {
      const msg = /already/i.test(createErr.message)
        ? 'An account with this email already exists.'
        : createErr.message;
      return res.status(400).json({ error: msg });
    }

    // Always force role = 'admin' server-side (never trusts client role)
    const { data: profile, error: updateErr } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: created.user.id,
        email,
        full_name: fullName,
        phone,
        role: 'admin',
        is_active: true
      })
      .select('id, email, full_name, phone, role, is_active, created_at')
      .single();

    if (updateErr) {
      // Roll back Auth user if profile update fails so no orphan login exists
      await supabaseAdmin.auth.admin.deleteUser(created.user.id).catch(() => {});
      throw updateErr;
    }

    await logActivity(req.user.id, 'ADMIN_CREATED', 'profile', profile.id, { email, full_name: fullName });
    res.status(201).json({
      message: `Admin account created for ${fullName}.`,
      admin: profile
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/owner/admins/:id — deactivate/reactivate or edit an admin account (never owner or self)
async function updateAdmin(req, res, next) {
  try {
    const adminId = req.params.id;
    if (!isValidUUID(adminId)) {
      return res.status(400).json({ error: 'Invalid admin ID.' });
    }
    if (adminId === req.user.id) {
      return res.status(400).json({ error: 'You cannot modify your own owner account here.' });
    }

    const updates = {};
    if (req.body?.full_name !== undefined) {
      const v = String(req.body.full_name).trim();
      if (!v || v.length > 120) return res.status(400).json({ error: 'Invalid full name.' });
      updates.full_name = v;
    }
    if (req.body?.phone !== undefined) {
      updates.phone = String(req.body.phone).trim().slice(0, 30);
    }
    if (req.body?.is_active !== undefined) {
      updates.is_active = Boolean(req.body.is_active);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No fields provided to update.' });
    }

    // Strictly target role = 'admin' so Owner or Member accounts can never be affected
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', adminId)
      .eq('role', 'admin')
      .select('id, email, full_name, phone, role, is_active, created_at, updated_at')
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    await logActivity(req.user.id, 'ADMIN_UPDATED', 'profile', adminId, { fields: Object.keys(updates), is_active: data.is_active });
    res.json({
      message: updates.is_active !== undefined
        ? `Admin account ${data.is_active ? 'reactivated' : 'deactivated'}.`
        : 'Admin account updated.',
      admin: data
    });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/owner/admins/:id — permanently remove an admin account (never owner or self)
async function deleteAdmin(req, res, next) {
  try {
    const adminId = req.params.id;
    if (!isValidUUID(adminId)) {
      return res.status(400).json({ error: 'Invalid admin ID.' });
    }
    if (adminId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own owner account.' });
    }

    // Verify target is strictly an 'admin' (never delete owner or member via this endpoint)
    const { data: target, error: findErr } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, role')
      .eq('id', adminId)
      .eq('role', 'admin')
      .single();

    if (findErr || !target) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    // Delete from Supabase Auth (cascades deletion of profiles row via FK ON DELETE CASCADE)
    const { error: delAuthErr } = await supabaseAdmin.auth.admin.deleteUser(adminId);
    if (delAuthErr) {
      return res.status(400).json({ error: delAuthErr.message });
    }

    await logActivity(req.user.id, 'ADMIN_DELETED', 'profile', adminId, { email: target.email, full_name: target.full_name });
    res.json({ message: `Admin account ${target.full_name} removed.` });
  } catch (err) {
    next(err);
  }
}

// GET /api/owner/owners — list all owner accounts (Owner only)
async function listOwners(_req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, phone, role, is_active, created_at, updated_at')
      .eq('role', 'owner')
      .order('created_at', { ascending: true });

    if (error) throw error;
    res.json({ owners: data || [] });
  } catch (err) {
    next(err);
  }
}

// POST /api/owner/owners — strictly existing Owner creates an additional Owner account
async function createOwner(req, res, next) {
  try {
    const fullName = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (!fullName || fullName.length > 120) {
      return res.status(400).json({ error: 'Full name is required (max 120 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (phone.length > 30) {
      return res.status(400).json({ error: 'Phone number is too long.' });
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
      const msg = /already/i.test(createErr.message)
        ? 'An account with this email already exists.'
        : createErr.message;
      return res.status(400).json({ error: msg });
    }

    const { data: profile, error: updateErr } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: created.user.id,
        email,
        full_name: fullName,
        phone,
        role: 'owner',
        is_active: true
      })
      .select('id, email, full_name, phone, role, is_active, created_at')
      .single();

    if (updateErr) {
      // Roll back Auth user if DB profile upsert fails (e.g., if migration not yet run)
      await supabaseAdmin.auth.admin.deleteUser(created.user.id).catch(() => {});
      if (updateErr.code === '23505') {
        return res.status(409).json({
          error: 'Database still has single-owner constraint. Run database/migration_allow_multiple_owners.sql in Supabase SQL Editor first.'
        });
      }
      throw updateErr;
    }

    await logActivity(req.user.id, 'OWNER_CREATED', 'profile', profile.id, { email, full_name: fullName });
    res.status(201).json({
      message: `Owner account created for ${fullName}.`,
      owner: profile
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listOwners,
  createOwner,
  listAdmins,
  createAdmin,
  updateAdmin,
  deleteAdmin
};
