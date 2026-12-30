const { supabaseAdmin, getTodayISO, toCSV } = require('../config/supabase');

function monthBounds(monthParam) {
  const month = /^\d{4}-\d{2}$/.test(String(monthParam || ''))
    ? String(monthParam)
    : getTodayISO().slice(0, 7);
  const start = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { month, start, end };
}

async function generateReport(req, res, next) {
  try {
    const type = String(req.query.type || 'monthly-revenue').toLowerCase();
    const format = String(req.query.format || 'json').toLowerCase();
    const { month, start, end } = monthBounds(req.query.month);
    const today = getTodayISO();

    let title = '';
    let headers = [];
    let rows = [];
    let summary = {};

    if (type === 'monthly-revenue' || type === 'payment-collection') {
      title = `Payment Collection & Revenue (${month})`;
      const { data, error } = await supabaseAdmin
        .from('payments')
        .select('payment_date, amount, method, status, receipt_number, razorpay_payment_id, profiles!payments_member_id_fkey(full_name, member_code), membership_plans(name)')
        .gte('payment_date', start)
        .lte('payment_date', end)
        .order('payment_date', { ascending: false });
      if (error) throw error;

      const list = data || [];
      const totalCompleted = list.filter((p) => p.status === 'completed').reduce((s, p) => s + Number(p.amount), 0);
      const cashTotal = list.filter((p) => p.status === 'completed' && p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0);
      const onlineTotal = list.filter((p) => p.status === 'completed' && p.method === 'online').reduce((s, p) => s + Number(p.amount), 0);
      const pendingTotal = list.filter((p) => p.status === 'pending').reduce((s, p) => s + Number(p.amount), 0);

      summary = {
        month,
        totalCompleted: Number(totalCompleted.toFixed(2)),
        cashTotal: Number(cashTotal.toFixed(2)),
        onlineTotal: Number(onlineTotal.toFixed(2)),
        pendingTotal: Number(pendingTotal.toFixed(2)),
        transactionCount: list.length
      };
      headers = ['Date', 'Member Code', 'Member Name', 'Plan', 'Method', 'Status', 'Amount (INR)', 'Receipt / Txn ID'];
      rows = list.map((p) => [
        p.payment_date,
        p.profiles?.member_code || '',
        p.profiles?.full_name || '',
        p.membership_plans?.name || '',
        p.method,
        p.status,
        Number(p.amount).toFixed(2),
        p.receipt_number || p.razorpay_payment_id || ''
      ]);
    } else if (type === 'daily-attendance') {
      title = `Daily Attendance Report (${month})`;
      const { data, error } = await supabaseAdmin
        .from('attendance')
        .select('attendance_date, check_in_at, check_out_at, source, notes, profiles!attendance_member_id_fkey(full_name, member_code)')
        .gte('attendance_date', start)
        .lte('attendance_date', end)
        .order('attendance_date', { ascending: false })
        .order('check_in_at', { ascending: false });
      if (error) throw error;

      const list = data || [];
      summary = {
        month,
        totalCheckIns: list.length,
        manualCheckIns: list.filter((r) => r.source === 'manual').length,
        deviceCheckIns: list.filter((r) => r.source === 'device').length
      };
      headers = ['Date', 'Member Code', 'Member Name', 'Check-In', 'Check-Out', 'Source', 'Notes'];
      rows = list.map((r) => [
        r.attendance_date,
        r.profiles?.member_code || '',
        r.profiles?.full_name || '',
        r.check_in_at ? new Date(r.check_in_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
        r.check_out_at ? new Date(r.check_out_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
        r.source,
        r.notes || ''
      ]);
    } else if (type === 'members') {
      title = `Active & Expired Members Report (as of ${today})`;
      const [mRes, msRes] = await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('id, member_code, full_name, email, phone, is_active, created_at')
          .eq('role', 'member')
          .order('full_name', { ascending: true }),
        supabaseAdmin
          .from('memberships')
          .select('member_id, start_date, expiry_date, status, membership_plans(name)')
      ]);
      if (mRes.error) throw mRes.error;
      if (msRes.error) throw msRes.error;

      const byMember = new Map();
      for (const ms of msRes.data || []) {
        if (ms.status === 'cancelled') continue;
        if (!byMember.has(ms.member_id)) byMember.set(ms.member_id, []);
        byMember.get(ms.member_id).push(ms);
      }

      let activeCount = 0;
      let expiredCount = 0;
      let noneCount = 0;

      headers = ['Member Code', 'Full Name', 'Email', 'Phone', 'Account Active', 'Plan', 'Start Date', 'Expiry Date', 'Membership Status'];
      rows = (mRes.data || []).map((m) => {
        const list = (byMember.get(m.id) || []).sort((a, b) => (a.expiry_date < b.expiry_date ? 1 : -1));
        const latest = list[0];
        let status = 'none';
        if (latest) {
          status = latest.status === 'active' && latest.expiry_date >= today ? 'active' : 'expired';
        }
        if (status === 'active') activeCount += 1;
        else if (status === 'expired') expiredCount += 1;
        else noneCount += 1;

        return [
          m.member_code || '',
          m.full_name,
          m.email,
          m.phone,
          m.is_active ? 'Yes' : 'No',
          latest?.membership_plans?.name || '-',
          latest?.start_date || '-',
          latest?.expiry_date || '-',
          status
        ];
      });
      summary = { totalMembers: rows.length, activeCount, expiredCount, noPlanCount: noneCount };
    } else if (type === 'renewals') {
      title = `Membership Renewals (${month})`;
      const { data, error } = await supabaseAdmin
        .from('memberships')
        .select('created_at, start_date, expiry_date, amount_paid, status, profiles!memberships_member_id_fkey(full_name, member_code), membership_plans(name, duration_months)')
        .gte('start_date', start)
        .lte('start_date', end)
        .order('start_date', { ascending: false });
      if (error) throw error;

      const list = data || [];
      summary = {
        month,
        totalRenewals: list.length,
        totalValue: Number(list.reduce((s, x) => s + Number(x.amount_paid || 0), 0).toFixed(2))
      };
      headers = ['Member Code', 'Member Name', 'Plan', 'Duration (Months)', 'Start Date', 'Expiry Date', 'Amount Paid (INR)', 'Status'];
      rows = list.map((x) => [
        x.profiles?.member_code || '',
        x.profiles?.full_name || '',
        x.membership_plans?.name || '',
        x.membership_plans?.duration_months || '',
        x.start_date,
        x.expiry_date,
        Number(x.amount_paid || 0).toFixed(2),
        x.status
      ]);
    } else {
      return res.status(400).json({ error: 'Unknown report type.' });
    }

    if (format === 'csv') {
      const csv = toCSV(headers, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="gym-report-${type}-${month}.csv"`);
      return res.send(csv);
    }

    res.json({ type, title, summary, headers, rows });
  } catch (err) {
    next(err);
  }
}

module.exports = { generateReport };
