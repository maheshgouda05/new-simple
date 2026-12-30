const {
  supabaseAdmin,
  getTodayISO,
  isValidDateStr,
  isValidUUID,
  logActivity
} = require('../config/supabase');

async function listAttendance(req, res, next) {
  try {
    const date = req.query.date ? String(req.query.date).trim() : null;
    const month = req.query.month ? String(req.query.month).trim() : null;
    const memberId = req.query.member_id ? String(req.query.member_id).trim() : null;
    const search = String(req.query.search || '').trim().toLowerCase();

    let query = supabaseAdmin
      .from('attendance')
      .select('id, member_id, attendance_date, check_in_at, check_out_at, source, device_id, notes, profiles!attendance_member_id_fkey(id, full_name, email, phone, member_code)')
      .order('attendance_date', { ascending: false })
      .order('check_in_at', { ascending: false });

    if (date && isValidDateStr(date)) {
      query = query.eq('attendance_date', date);
    } else if (month && /^\d{4}-\d{2}$/.test(month)) {
      const start = `${month}-01`;
      const [y, m] = month.split('-').map(Number);
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      query = query.gte('attendance_date', start).lte('attendance_date', end);
    }

    if (memberId && isValidUUID(memberId)) {
      query = query.eq('member_id', memberId);
    }

    const { data, error } = await query.limit(500);
    if (error) throw error;

    let records = data || [];
    if (search) {
      records = records.filter((r) => {
        const p = r.profiles || {};
        return (
          (p.full_name || '').toLowerCase().includes(search) ||
          (p.email || '').toLowerCase().includes(search) ||
          (p.member_code || '').toLowerCase().includes(search) ||
          (r.notes || '').toLowerCase().includes(search)
        );
      });
    }

    res.json({ attendance: records });
  } catch (err) {
    next(err);
  }
}

async function markAttendance(req, res, next) {
  try {
    const memberId = String(req.body.member_id || '').trim();
    const attendanceDate = req.body.attendance_date ? String(req.body.attendance_date).trim() : getTodayISO();
    const notes = String(req.body.notes || '').trim();

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidDateStr(attendanceDate)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD.' });

    const { data: member } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, is_active')
      .eq('id', memberId)
      .eq('role', 'member')
      .single();

    if (!member) return res.status(404).json({ error: 'Member not found.' });

    let checkInAt = new Date().toISOString();
    if (req.body.check_in_at) {
      const parsed = new Date(req.body.check_in_at);
      if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid check-in timestamp.' });
      checkInAt = parsed.toISOString();
    }

    const { data, error } = await supabaseAdmin
      .from('attendance')
      .insert({
        member_id: memberId,
        attendance_date: attendanceDate,
        check_in_at: checkInAt,
        source: 'manual',
        recorded_by: req.user.id,
        notes
      })
      .select('*, profiles!attendance_member_id_fkey(full_name, member_code)')
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          error: `${member.full_name} is already marked present on ${attendanceDate}.`
        });
      }
      throw error;
    }

    await logActivity(req.user.id, 'ATTENDANCE_MARKED', 'attendance', data.id, {
      member_id: memberId,
      attendance_date: attendanceDate,
      source: 'manual'
    });

    res.status(201).json({ message: `Attendance marked for ${member.full_name}.`, attendance: data });
  } catch (err) {
    next(err);
  }
}

async function updateAttendance(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid attendance ID.' });

    const updates = {};
    if (req.body.check_in_at) {
      const d = new Date(req.body.check_in_at);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'Invalid check-in time.' });
      updates.check_in_at = d.toISOString();
    }
    if (req.body.check_out_at !== undefined) {
      if (req.body.check_out_at === null || req.body.check_out_at === '') {
        updates.check_out_at = null;
      } else {
        const d = new Date(req.body.check_out_at);
        if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'Invalid check-out time.' });
        updates.check_out_at = d.toISOString();
      }
    }
    if (req.body.notes !== undefined) updates.notes = String(req.body.notes).trim().slice(0, 300);

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No fields provided to update.' });
    }

    const { data, error } = await supabaseAdmin
      .from('attendance')
      .update(updates)
      .eq('id', id)
      .select('*, profiles!attendance_member_id_fkey(full_name, member_code)')
      .single();

    if (error) {
      if (error.code === '23514') return res.status(400).json({ error: 'Check-out time cannot be before check-in time.' });
      if (error.code === 'PGRST116') return res.status(404).json({ error: 'Attendance record not found.' });
      throw error;
    }

    await logActivity(req.user.id, 'ATTENDANCE_CORRECTED', 'attendance', id, updates);
    res.json({ message: 'Attendance updated.', attendance: data });
  } catch (err) {
    next(err);
  }
}

async function deleteAttendance(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid attendance ID.' });

    const { error } = await supabaseAdmin.from('attendance').delete().eq('id', id);
    if (error) throw error;

    await logActivity(req.user.id, 'ATTENDANCE_DELETED', 'attendance', id, {});
    res.json({ message: 'Attendance entry removed.' });
  } catch (err) {
    next(err);
  }
}

async function monthlySummary(req, res, next) {
  try {
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
      ? String(req.query.month)
      : getTodayISO().slice(0, 7);
    const start = `${month}-01`;
    const [y, m] = month.split('-').map(Number);
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

    const { data, error } = await supabaseAdmin
      .from('attendance')
      .select('attendance_date, member_id, source')
      .gte('attendance_date', start)
      .lte('attendance_date', end);

    if (error) throw error;

    const byDate = new Map();
    const uniqueMembers = new Set();
    for (const r of data || []) {
      uniqueMembers.add(r.member_id);
      byDate.set(r.attendance_date, (byDate.get(r.attendance_date) || 0) + 1);
    }

    const daily = Array.from(byDate.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, count]) => ({ date, count }));

    res.json({
      month,
      totalCheckIns: (data || []).length,
      uniqueMembers: uniqueMembers.size,
      daily
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listAttendance,
  markAttendance,
  updateAttendance,
  deleteAttendance,
  monthlySummary
};
