const crypto = require('crypto');
const {
  supabaseAdmin,
  getTodayISO,
  isValidEmail,
  isValidUUID,
  isValidDateStr,
  logActivity
} = require('../config/supabase');
const { buildOverviewCharts } = require('./chartHelper');

// Helper to determine each member's current effective membership status
function computeMemberStatus(memberMemberships, today) {
  const valid = (memberMemberships || []).filter((m) => m.status !== 'cancelled');
  if (valid.length === 0) return { status: 'none', latest: null };
  valid.sort((a, b) => (a.expiry_date < b.expiry_date ? 1 : -1));
  const latest = valid[0];
  if (latest.status === 'active' && latest.expiry_date >= today) {
    return { status: 'active', latest };
  }
  return { status: 'expired', latest };
}

async function getOverview(_req, res, next) {
  try {
    const today = getTodayISO();
    const monthStart = `${today.slice(0, 7)}-01`;
    const [ty, tm, td] = today.split('-').map(Number);
    const sixMonthsStart = new Date(Date.UTC(ty, tm - 6, 1)).toISOString().slice(0, 10);
    const fourteenDaysStart = new Date(Date.UTC(ty, tm - 1, td - 13)).toISOString().slice(0, 10);

    const [membersRes, membershipsRes, todayAttRes, liveOccRes, recentAttRes, monthPayRes, sixMonthPayRes, pendingPayRes, announcementsRes, logsRes] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, full_name, email, phone, member_code, is_active, created_at')
        .eq('role', 'member')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('memberships')
        .select('id, member_id, plan_id, start_date, expiry_date, status, membership_plans(name)'),
      supabaseAdmin
        .from('attendance')
        .select('id', { count: 'exact', head: true })
        .eq('attendance_date', today),
      supabaseAdmin
        .from('attendance')
        .select('id', { count: 'exact', head: true })
        .eq('attendance_date', today)
        .not('check_in_at', 'is', null)
        .is('check_out_at', null),
      supabaseAdmin
        .from('attendance')
        .select('attendance_date, source')
        .gte('attendance_date', fourteenDaysStart)
        .lte('attendance_date', today),
      supabaseAdmin
        .from('payments')
        .select('amount')
        .eq('status', 'completed')
        .gte('payment_date', monthStart)
        .lte('payment_date', today),
      supabaseAdmin
        .from('payments')
        .select('amount, method, status, payment_date')
        .eq('status', 'completed')
        .gte('payment_date', sixMonthsStart)
        .lte('payment_date', today),
      supabaseAdmin
        .from('payments')
        .select('id, amount, member_id')
        .eq('status', 'pending'),
      supabaseAdmin
        .from('announcements')
        .select('id, title, body, is_published, created_at')
        .order('created_at', { ascending: false })
        .limit(5),
      supabaseAdmin
        .from('activity_logs')
        .select('id, action, entity_type, details, created_at')
        .order('created_at', { ascending: false })
        .limit(10)
    ]);

    if (membersRes.error) throw membersRes.error;
    if (membershipsRes.error) throw membershipsRes.error;
    if (todayAttRes.error) throw todayAttRes.error;
    if (liveOccRes.error) throw liveOccRes.error;
    if (recentAttRes.error) throw recentAttRes.error;
    if (monthPayRes.error) throw monthPayRes.error;
    if (sixMonthPayRes.error) throw sixMonthPayRes.error;
    if (pendingPayRes.error) throw pendingPayRes.error;

    const members = membersRes.data || [];
    const byMember = new Map();
    for (const ms of membershipsRes.data || []) {
      if (!byMember.has(ms.member_id)) byMember.set(ms.member_id, []);
      byMember.get(ms.member_id).push(ms);
    }

    const pendingMemberIds = new Set((pendingPayRes.data || []).map((p) => p.member_id));

    let activeMembers = 0;
    let expiredMembers = 0;
    let pendingMembers = 0;
    const memberStatusMap = new Map();

    const recentMembers = members.slice(0, 6).map((m) => {
      const info = computeMemberStatus(byMember.get(m.id), today);
      const effectiveStatus = info.status !== 'active' && pendingMemberIds.has(m.id) ? 'pending' : info.status;
      return {
        ...m,
        membership_status: effectiveStatus,
        plan_name: info.latest?.membership_plans?.name || null,
        expiry_date: info.latest?.expiry_date || null
      };
    });

    for (const m of members) {
      const info = computeMemberStatus(byMember.get(m.id), today);
      const effectiveStatus = info.status !== 'active' && pendingMemberIds.has(m.id) ? 'pending' : info.status;
      memberStatusMap.set(m.id, effectiveStatus);
      if (m.is_active && effectiveStatus === 'active') activeMembers += 1;
      else if (effectiveStatus === 'expired') expiredMembers += 1;
      else if (effectiveStatus === 'pending') pendingMembers += 1;
    }

    const monthlyRevenue = (monthPayRes.data || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const pendingAmount = (pendingPayRes.data || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const charts = buildOverviewCharts({
      memberships: membershipsRes.data || [],
      memberStatusMap,
      attendance: recentAttRes.data || [],
      payments: sixMonthPayRes.data || [],
      today
    });

    res.json({
      isDemo: false,
      stats: {
        totalMembers: members.length,
        activeMembers,
        expiredMembers,
        pendingMembers,
        todayAttendance: todayAttRes.count || 0,
        liveOccupancy: liveOccRes.count || 0,
        monthlyRevenue: Number(monthlyRevenue.toFixed(2)),
        pendingPaymentsCount: (pendingPayRes.data || []).length,
        pendingPaymentsAmount: Number(pendingAmount.toFixed(2))
      },
      charts,
      recentMembers,
      announcements: announcementsRes.data || [],
      recentActivity: logsRes.data || []
    });
  } catch (err) {
    next(err);
  }
}

async function listMembers(req, res, next) {
  try {
    const today = getTodayISO();
    const search = String(req.query.search || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase();

    const [membersRes, membershipsRes] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name, phone, member_code, gender, date_of_birth, address, emergency_contact, notes, is_active, created_at')
        .eq('role', 'member')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('memberships')
        .select('id, member_id, plan_id, start_date, expiry_date, status, membership_plans(name, duration_months)')
    ]);

    if (membersRes.error) throw membersRes.error;
    if (membershipsRes.error) throw membershipsRes.error;

    const byMember = new Map();
    for (const ms of membershipsRes.data || []) {
      if (!byMember.has(ms.member_id)) byMember.set(ms.member_id, []);
      byMember.get(ms.member_id).push(ms);
    }

    let list = (membersRes.data || []).map((m) => {
      const info = computeMemberStatus(byMember.get(m.id), today);
      return {
        ...m,
        membership_status: info.status,
        current_membership: info.latest
      };
    });

    if (search) {
      list = list.filter(
        (m) =>
          (m.full_name || '').toLowerCase().includes(search) ||
          (m.email || '').toLowerCase().includes(search) ||
          (m.phone || '').toLowerCase().includes(search) ||
          (m.member_code || '').toLowerCase().includes(search)
      );
    }

    if (statusFilter === 'active') list = list.filter((m) => m.membership_status === 'active' && m.is_active);
    else if (statusFilter === 'expired') list = list.filter((m) => m.membership_status === 'expired');
    else if (statusFilter === 'none') list = list.filter((m) => m.membership_status === 'none');
    else if (statusFilter === 'inactive') list = list.filter((m) => !m.is_active);

    res.json({ members: list });
  } catch (err) {
    next(err);
  }
}

async function getMemberDetails(req, res, next) {
  try {
    const memberId = req.params.id;
    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Invalid member ID.' });

    const [profileRes, membershipsRes, attendanceRes, paymentsRes, enrollRes] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name, phone, member_code, gender, date_of_birth, address, emergency_contact, notes, is_active, created_at')
        .eq('id', memberId)
        .eq('role', 'member')
        .single(),
      supabaseAdmin
        .from('memberships')
        .select('id, start_date, expiry_date, status, amount_paid, notes, created_at, membership_plans(id, name, duration_months, price)')
        .eq('member_id', memberId)
        .order('expiry_date', { ascending: false }),
      supabaseAdmin
        .from('attendance')
        .select('id, attendance_date, check_in_at, check_out_at, source, notes')
        .eq('member_id', memberId)
        .order('attendance_date', { ascending: false })
        .limit(30),
      supabaseAdmin
        .from('payments')
        .select('id, amount, method, status, payment_date, receipt_number, notes, membership_plans(name)')
        .eq('member_id', memberId)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('fingerprint_enrollments')
        .select('id, device_id, device_user_id, status, enrolled_at, fingerprint_devices(device_name, device_code)')
        .eq('member_id', memberId)
    ]);

    if (profileRes.error || !profileRes.data) {
      return res.status(404).json({ error: 'Member not found.' });
    }

    res.json({
      member: profileRes.data,
      memberships: membershipsRes.data || [],
      attendance: attendanceRes.data || [],
      payments: paymentsRes.data || [],
      fingerprintEnrollments: enrollRes.data || []
    });
  } catch (err) {
    next(err);
  }
}

async function createMember(req, res, next) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const gender = String(req.body.gender || '').trim();
    const address = String(req.body.address || '').trim();
    const emergencyContact = String(req.body.emergency_contact || '').trim();
    const dob = req.body.date_of_birth ? String(req.body.date_of_birth).trim() : null;
    const notes = String(req.body.notes || '').trim();
    // If owner does not provide a password, generate a strong random one (member can use Forgot Password to set their own)
    const suppliedPassword = String(req.body.password || '');
    const password = suppliedPassword || `Gym-${crypto.randomBytes(8).toString('hex')}!`;

    if (!fullName || fullName.length > 120) return res.status(400).json({ error: 'Full name is required.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Valid email is required.' });
    if (suppliedPassword && (suppliedPassword.length < 8 || suppliedPassword.length > 72)) {
      return res.status(400).json({ error: 'Password must be 8–72 characters.' });
    }
    if (dob !== null && !isValidDateStr(dob)) return res.status(400).json({ error: 'Invalid date of birth (use YYYY-MM-DD).' });

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone }
    });

    if (createErr) {
      return res.status(400).json({ error: createErr.message });
    }

    const { data: profile, error: updateErr } = await supabaseAdmin
      .from('profiles')
      .update({
        full_name: fullName,
        phone,
        gender,
        date_of_birth: dob,
        address,
        emergency_contact: emergencyContact,
        notes,
        role: 'member',
        is_active: true
      })
      .eq('id', created.user.id)
      .select('*')
      .single();

    if (updateErr) throw updateErr;

    await logActivity(req.user.id, 'MEMBER_CREATED', 'profile', profile.id, { email, full_name: fullName });
    res.status(201).json({
      message: suppliedPassword
        ? 'Member added successfully.'
        : 'Member added successfully. They can set their password using "Forgot Password" on the login page.',
      member: profile
    });
  } catch (err) {
    next(err);
  }
}

async function updateMember(req, res, next) {
  try {
    const memberId = req.params.id;
    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Invalid member ID.' });

    const updates = {};
    if (req.body.full_name !== undefined) {
      const v = String(req.body.full_name).trim();
      if (!v || v.length > 120) return res.status(400).json({ error: 'Invalid full name.' });
      updates.full_name = v;
    }
    if (req.body.phone !== undefined) updates.phone = String(req.body.phone).trim().slice(0, 30);
    if (req.body.gender !== undefined) updates.gender = String(req.body.gender).trim().slice(0, 20);
    if (req.body.address !== undefined) updates.address = String(req.body.address).trim().slice(0, 300);
    if (req.body.emergency_contact !== undefined) updates.emergency_contact = String(req.body.emergency_contact).trim().slice(0, 120);
    if (req.body.notes !== undefined) updates.notes = String(req.body.notes).trim().slice(0, 500);
    if (req.body.date_of_birth !== undefined) {
      const dob = req.body.date_of_birth ? String(req.body.date_of_birth).trim() : null;
      if (dob !== null && !isValidDateStr(dob)) return res.status(400).json({ error: 'Invalid date of birth.' });
      updates.date_of_birth = dob;
    }
    if (req.body.is_active !== undefined) {
      updates.is_active = Boolean(req.body.is_active);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No fields to update.' });
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', memberId)
      .eq('role', 'member')
      .select('*')
      .single();

    if (error || !data) return res.status(404).json({ error: 'Member not found.' });

    await logActivity(req.user.id, 'MEMBER_UPDATED', 'profile', memberId, { fields: Object.keys(updates) });
    res.json({ message: 'Member updated successfully.', member: data });
  } catch (err) {
    next(err);
  }
}

async function getSettings(_req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('gym_settings')
      .select('*')
      .eq('singleton_key', 1)
      .single();
    if (error) throw error;
    res.json({ settings: data });
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const b = req.body || {};
    const updates = {};
    const stringFields = [
      'gym_name', 'tagline', 'about_text', 'logo_url', 'hero_image_url',
      'phone', 'email', 'address', 'maps_url', 'opening_hours', 'closing_hours',
      'timings_note', 'membership_info'
    ];
    for (const f of stringFields) {
      if (b[f] !== undefined) updates[f] = String(b[f]).trim();
    }
    if (updates.gym_name !== undefined && (!updates.gym_name || updates.gym_name.length > 120)) {
      return res.status(400).json({ error: 'Gym name must be 1–120 characters.' });
    }
    if (Array.isArray(b.facilities)) {
      updates.facilities = b.facilities.map((x) => String(x).trim()).filter(Boolean);
    }
    if (Array.isArray(b.trainers)) {
      updates.trainers = b.trainers
        .filter((t) => t && String(t.name || '').trim())
        .map((t) => ({
          name: String(t.name || '').trim().slice(0, 100),
          specialty: String(t.specialty || '').trim().slice(0, 120),
          experience: String(t.experience || '').trim().slice(0, 40),
          bio: String(t.bio || '').trim().slice(0, 400),
          photo_url: String(t.photo_url || '').trim().slice(0, 500)
        }));
    }

    const { data, error } = await supabaseAdmin
      .from('gym_settings')
      .update(updates)
      .eq('singleton_key', 1)
      .select('*')
      .single();

    if (error) throw error;

    await logActivity(req.user.id, 'GYM_SETTINGS_UPDATED', 'gym_settings', data.id, { fields: Object.keys(updates) });
    res.json({ message: 'Gym settings saved successfully.', settings: data });
  } catch (err) {
    next(err);
  }
}

async function listAnnouncements(_req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ announcements: data || [] });
  } catch (err) {
    next(err);
  }
}

async function createAnnouncement(req, res, next) {
  try {
    const title = String(req.body.title || '').trim();
    const body = String(req.body.body || '').trim();
    const isPublished = req.body.is_published !== false;
    if (!title || title.length > 150) return res.status(400).json({ error: 'Title is required (max 150 chars).' });
    if (!body || body.length > 2000) return res.status(400).json({ error: 'Message is required (max 2000 chars).' });

    const { data, error } = await supabaseAdmin
      .from('announcements')
      .insert({ title, body, is_published: isPublished, created_by: req.user.id })
      .select('*')
      .single();
    if (error) throw error;

    await logActivity(req.user.id, 'ANNOUNCEMENT_CREATED', 'announcement', data.id, { title });
    res.status(201).json({ message: 'Announcement posted.', announcement: data });
  } catch (err) {
    next(err);
  }
}

async function deleteAnnouncement(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid announcement ID.' });
    const { error } = await supabaseAdmin.from('announcements').delete().eq('id', id);
    if (error) throw error;
    await logActivity(req.user.id, 'ANNOUNCEMENT_DELETED', 'announcement', id, {});
    res.json({ message: 'Announcement deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getOverview,
  listMembers,
  getMemberDetails,
  createMember,
  updateMember,
  getSettings,
  updateSettings,
  listAnnouncements,
  createAnnouncement,
  deleteAnnouncement
};
