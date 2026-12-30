const { supabaseAdmin, isValidDateStr, logActivity } = require('../config/supabase');

async function getProfile(req, res) {
  res.json({ profile: req.profile });
}

// Members can ONLY update permitted personal fields — NEVER role, is_active, email, or member_code
async function updateProfile(req, res, next) {
  try {
    const allowed = {};

    if (req.body.full_name !== undefined) {
      const fullName = String(req.body.full_name).trim();
      if (!fullName || fullName.length > 120) {
        return res.status(400).json({ error: 'Full name must be between 1 and 120 characters.' });
      }
      allowed.full_name = fullName;
    }

    if (req.body.phone !== undefined) {
      const phone = String(req.body.phone).trim();
      if (phone.length > 30) return res.status(400).json({ error: 'Phone number is too long.' });
      allowed.phone = phone;
    }

    if (req.body.gender !== undefined) {
      const gender = String(req.body.gender).trim();
      if (gender.length > 20) return res.status(400).json({ error: 'Invalid gender value.' });
      allowed.gender = gender;
    }

    if (req.body.date_of_birth !== undefined) {
      const dob = req.body.date_of_birth ? String(req.body.date_of_birth).trim() : null;
      if (dob !== null && !isValidDateStr(dob)) {
        return res.status(400).json({ error: 'Date of birth must be YYYY-MM-DD.' });
      }
      allowed.date_of_birth = dob;
    }

    if (req.body.address !== undefined) {
      const address = String(req.body.address).trim();
      if (address.length > 300) return res.status(400).json({ error: 'Address is too long (max 300 chars).' });
      allowed.address = address;
    }

    if (req.body.emergency_contact !== undefined) {
      const ec = String(req.body.emergency_contact).trim();
      if (ec.length > 120) return res.status(400).json({ error: 'Emergency contact is too long.' });
      allowed.emergency_contact = ec;
    }

    if (Object.keys(allowed).length === 0) {
      return res.status(400).json({ error: 'No permitted profile fields provided.' });
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update(allowed)
      .eq('id', req.user.id)
      .select('id, email, full_name, phone, role, member_code, gender, date_of_birth, address, emergency_contact, avatar_url, is_active, created_at, updated_at')
      .single();

    if (error) throw error;

    await logActivity(req.user.id, 'PROFILE_UPDATED', 'profile', req.user.id, { fields: Object.keys(allowed) });
    res.json({ message: 'Profile updated successfully.', profile: data });
  } catch (err) {
    next(err);
  }
}

module.exports = { getProfile, updateProfile };
