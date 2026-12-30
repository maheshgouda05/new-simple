const { supabaseAdmin, getTodayISO, isRazorpayConfigured } = require('../config/supabase');

async function getDashboard(req, res, next) {
  try {
    const memberId = req.user.id;
    const today = getTodayISO();

    const [membershipsRes, attendanceRes, paymentsRes, announcementsRes] = await Promise.all([
      supabaseAdmin
        .from('memberships')
        .select('id, start_date, expiry_date, status, amount_paid, membership_plans(id, name, duration_months, price)')
        .eq('member_id', memberId)
        .order('expiry_date', { ascending: false }),
      supabaseAdmin
        .from('attendance')
        .select('id, attendance_date, check_in_at, check_out_at, source, notes')
        .eq('member_id', memberId)
        .order('attendance_date', { ascending: false })
        .limit(60),
      supabaseAdmin
        .from('payments')
        .select('id, amount, currency, method, status, payment_date, receipt_number, notes, razorpay_payment_id, membership_plans(id, name, duration_months)')
        .eq('member_id', memberId)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('announcements')
        .select('id, title, body, created_at')
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(5)
    ]);

    if (membershipsRes.error) throw membershipsRes.error;
    if (attendanceRes.error) throw attendanceRes.error;
    if (paymentsRes.error) throw paymentsRes.error;
    if (announcementsRes.error) throw announcementsRes.error;

    const memberships = membershipsRes.data || [];
    const currentMembership = memberships.find((m) => m.status !== 'cancelled') || null;
    const isActive = Boolean(currentMembership && currentMembership.expiry_date >= today && currentMembership.status === 'active');
    const computedStatus = !currentMembership
      ? 'none'
      : isActive
      ? 'active'
      : 'expired';

    // Exact total visit count
    const { count: totalVisits, error: countErr } = await supabaseAdmin
      .from('attendance')
      .select('id', { count: 'exact', head: true })
      .eq('member_id', memberId);
    if (countErr) throw countErr;

    const payments = paymentsRes.data || [];
    const pendingPayments = payments.filter((p) => p.status === 'pending');

    res.json({
      profile: req.profile,
      membershipStatus: computedStatus,
      currentMembership,
      memberships,
      totalVisits: totalVisits || 0,
      recentAttendance: (attendanceRes.data || []).slice(0, 10),
      attendance: attendanceRes.data || [],
      payments,
      pendingPayments,
      announcements: announcementsRes.data || [],
      onlinePaymentsEnabled: isRazorpayConfigured
    });
  } catch (err) {
    next(err);
  }
}

async function getMyMemberships(req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('memberships')
      .select('id, start_date, expiry_date, status, amount_paid, notes, created_at, membership_plans(id, name, duration_months, price)')
      .eq('member_id', req.user.id)
      .order('expiry_date', { ascending: false });

    if (error) throw error;
    res.json({ memberships: data || [] });
  } catch (err) {
    next(err);
  }
}

async function getMyAttendance(req, res, next) {
  try {
    const month = req.query.month; // optional YYYY-MM
    let query = supabaseAdmin
      .from('attendance')
      .select('id, attendance_date, check_in_at, check_out_at, source, notes')
      .eq('member_id', req.user.id)
      .order('attendance_date', { ascending: false });

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const start = `${month}-01`;
      const [y, m] = month.split('-').map(Number);
      const endDate = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      query = query.gte('attendance_date', start).lte('attendance_date', endDate);
    }

    const { data, error } = await query;
    if (error) throw error;
    res.json({ attendance: data || [], totalVisits: (data || []).length });
  } catch (err) {
    next(err);
  }
}

async function getMyPayments(req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('payments')
      .select('id, amount, currency, method, status, payment_date, receipt_number, razorpay_order_id, razorpay_payment_id, notes, created_at, membership_plans(id, name, duration_months)')
      .eq('member_id', req.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({ payments: data || [] });
  } catch (err) {
    next(err);
  }
}

module.exports = { getDashboard, getMyMemberships, getMyAttendance, getMyPayments };
