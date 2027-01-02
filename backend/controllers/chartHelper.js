const { getTodayISO } = require('../config/supabase');

function buildOverviewCharts({ memberships, memberStatusMap, attendance, payments, today = getTodayISO() }) {
  // 1. Membership Status Breakdown (active, expired, pending, none)
  let active = 0;
  let expired = 0;
  let pending = 0;
  let none = 0;
  for (const status of memberStatusMap.values()) {
    if (status === 'active') active += 1;
    else if (status === 'expired') expired += 1;
    else if (status === 'pending') pending += 1;
    else none += 1;
  }

  // 2. Last 6 Months Revenue Trend (Cash vs Online, completed only)
  const [ty, tm] = today.split('-').map(Number);
  const monthBuckets = [];
  const monthMap = new Map();
  for (let offset = 5; offset >= 0; offset--) {
    const dt = new Date(Date.UTC(ty, tm - 1 - offset, 1));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
    const bucket = { month: key, label, cash: 0, online: 0, total: 0 };
    monthBuckets.push(bucket);
    monthMap.set(key, bucket);
  }
  for (const p of payments || []) {
    if (p.status !== 'completed' || !p.payment_date) continue;
    const key = String(p.payment_date).slice(0, 7);
    const bucket = monthMap.get(key);
    if (!bucket) continue;
    const amt = Number(p.amount || 0);
    if (p.method === 'cash') bucket.cash += amt;
    else bucket.online += amt;
    bucket.total += amt;
  }
  for (const b of monthBuckets) {
    b.cash = Number(b.cash.toFixed(2));
    b.online = Number(b.online.toFixed(2));
    b.total = Number(b.total.toFixed(2));
  }

  // 3. Last 14 Days Attendance Trend
  const [ty2, tm2, td2] = today.split('-').map(Number);
  const dailyBuckets = [];
  const dailyMap = new Map();
  for (let offset = 13; offset >= 0; offset--) {
    const dt = new Date(Date.UTC(ty2, tm2 - 1, td2 - offset));
    const key = dt.toISOString().slice(0, 10);
    const label = `${dt.getUTCDate()} ${dt.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' })}`;
    const bucket = { date: key, label, count: 0, device: 0, manual: 0 };
    dailyBuckets.push(bucket);
    dailyMap.set(key, bucket);
  }
  for (const a of attendance || []) {
    const bucket = dailyMap.get(a.attendance_date);
    if (!bucket) continue;
    bucket.count += 1;
    if (a.source === 'device') bucket.device += 1;
    else bucket.manual += 1;
  }

  // 4. Plan Distribution (active memberships by plan name)
  const planCounts = new Map();
  for (const ms of memberships || []) {
    if (ms.status === 'active' && ms.expiry_date >= today) {
      const name = ms.membership_plans?.name || 'Other';
      planCounts.set(name, (planCounts.get(name) || 0) + 1);
    }
  }
  const planDistribution = Array.from(planCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return {
    membershipBreakdown: { active, expired, pending, none },
    revenueTrend: monthBuckets,
    attendanceTrend: dailyBuckets,
    planDistribution
  };
}

module.exports = { buildOverviewCharts };
