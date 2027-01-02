const crypto = require('crypto');
const {
  getTodayISO,
  addMonthsISO,
  isValidDateStr,
  isValidUUID,
  isValidEmail,
  hashApiKey,
  toCSV
} = require('../config/supabase');
const { createDemoSeedData } = require('./demoSeed');
const { getDemoUserProfile } = require('./demoAuth');
const { buildOverviewCharts } = require('../controllers/chartHelper');

const MAX_DEMO_SESSIONS = 60;
const SESSION_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const stores = new Map();

function pruneSessions() {
  const now = Date.now();
  for (const [sid, store] of stores.entries()) {
    if (now - store.lastAccessedAt > SESSION_IDLE_TTL_MS) {
      stores.delete(sid);
    }
  }
  while (stores.size >= MAX_DEMO_SESSIONS) {
    const oldestKey = stores.keys().next().value;
    if (!oldestKey) break;
    stores.delete(oldestKey);
  }
}

function getStore(sessionId) {
  const sid = sessionId || 'default-demo';
  let store = stores.get(sid);
  if (!store) {
    pruneSessions();
    store = createDemoSeedData();
    stores.set(sid, store);
  }
  store.lastAccessedAt = Date.now();
  return store;
}

function resetStore(sessionId) {
  const sid = sessionId || 'default-demo';
  const fresh = createDemoSeedData();
  fresh.activity_logs.unshift({
    id: crypto.randomUUID(),
    actor_id: getDemoUserProfile().id,
    action: 'DEMO_DATA_RESET',
    entity_type: 'system',
    entity_id: null,
    details: { message: 'All demo records restored to initial sample state' },
    created_at: new Date().toISOString()
  });
  stores.set(sid, fresh);
  return fresh;
}

function deleteStore(sessionId) {
  if (sessionId) stores.delete(sessionId);
}

function addLog(store, action, entityType, entityId = null, details = {}) {
  store.activity_logs.unshift({
    id: crypto.randomUUID(),
    actor_id: getDemoUserProfile().id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details: { ...details, demo: true },
    created_at: new Date().toISOString()
  });
  if (store.activity_logs.length > 50) store.activity_logs.length = 50;
}

function computeDemoMemberStatus(store, memberId, today) {
  const valid = store.memberships
    .filter((m) => m.member_id === memberId && m.status !== 'cancelled')
    .sort((a, b) => (a.expiry_date < b.expiry_date ? 1 : -1));
  const hasPendingPay = store.payments.some((p) => p.member_id === memberId && p.status === 'pending');

  if (valid.length > 0) {
    const latest = valid[0];
    const plan = store.plans.find((p) => p.id === latest.plan_id) || null;
    const enrichedLatest = {
      ...latest,
      membership_plans: plan ? { id: plan.id, name: plan.name, duration_months: plan.duration_months, price: plan.price } : null
    };
    if (latest.status === 'active' && latest.expiry_date >= today) {
      return { status: 'active', latest: enrichedLatest, hasPendingPayment: hasPendingPay };
    }
    return { status: hasPendingPay ? 'pending' : 'expired', latest: enrichedLatest, hasPendingPayment: hasPendingPay };
  }

  if (hasPendingPay) {
    const pendPay = store.payments.find((p) => p.member_id === memberId && p.status === 'pending');
    const pendPlan = pendPay ? store.plans.find((p) => p.id === pendPay.plan_id) : null;
    return {
      status: 'pending',
      latest: pendPlan
        ? {
            id: null,
            start_date: pendPay.payment_date,
            expiry_date: null,
            status: 'pending',
            membership_plans: { id: pendPlan.id, name: `${pendPlan.name} (Pending)`, duration_months: pendPlan.duration_months, price: pendPlan.price }
          }
        : null,
      hasPendingPayment: true
    };
  }

  return { status: 'none', latest: null, hasPendingPayment: false };
}

function activateDemoMembership(store, { memberId, planId, startDate = null, amountPaid = null, notes = '' }) {
  const plan = store.plans.find((p) => p.id === planId);
  if (!plan) throw Object.assign(new Error('Selected membership plan not found.'), { status: 404 });

  const today = getTodayISO();
  let effectiveStart = startDate && isValidDateStr(startDate) ? startDate : today;

  if (!startDate) {
    const activeList = store.memberships
      .filter((m) => m.member_id === memberId && m.status === 'active')
      .sort((a, b) => (a.expiry_date < b.expiry_date ? 1 : -1));
    if (activeList.length > 0 && activeList[0].expiry_date >= today) {
      const next = new Date(`${activeList[0].expiry_date}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      effectiveStart = next.toISOString().slice(0, 10);
    }
  }

  const expiryDate = addMonthsISO(effectiveStart, plan.duration_months);
  const member = store.members.find((m) => m.id === memberId);
  const ms = {
    id: crypto.randomUUID(),
    member_id: memberId,
    plan_id: planId,
    start_date: effectiveStart,
    expiry_date: expiryDate,
    status: 'active',
    amount_paid: amountPaid !== null ? Number(amountPaid) : Number(plan.price),
    notes: notes || '[DEMO] Assigned in demo sandbox',
    created_by: getDemoUserProfile().id,
    created_at: new Date().toISOString()
  };
  store.memberships.unshift(ms);

  return {
    ...ms,
    membership_plans: { id: plan.id, name: plan.name, duration_months: plan.duration_months, price: plan.price },
    profiles: member ? { full_name: member.full_name, email: member.email, member_code: member.member_code } : null
  };
}

function nextDemoReceipt(store) {
  const num = store.counters.receipt++;
  return `DEMO-RCP-${new Date().getFullYear()}-${String(num).padStart(4, '0')}`;
}

function monthBounds(monthParam) {
  const month = /^\d{4}-\d{2}$/.test(String(monthParam || ''))
    ? String(monthParam)
    : getTodayISO().slice(0, 7);
  const start = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { month, start, end };
}

// ============================================================================
// Demo Route Handlers (100% isolated from Supabase PostgreSQL)
// ============================================================================
const demoHandlers = {
  // --- Reset Demo Data ---
  resetDemo(req, res) {
    resetStore(req.demoSessionId);
    res.json({ message: 'Demo data has been reset to the original sample showcase dataset.' });
  },

  // --- Live Occupancy (count only, isolated demo attendance) ---
  getOccupancy(req, res) {
    const store = getStore(req.demoSessionId);
    const today = getTodayISO();
    const count = store.attendance.filter(
      (a) => a.attendance_date === today && a.check_in_at && !a.check_out_at
    ).length;
    res.json({
      count,
      isDemo: true,
      updatedAt: new Date().toISOString()
    });
  },

  // --- Demo Profile (GET/PUT /api/member/profile) ---
  getProfile(req, res) {
    const store = getStore(req.demoSessionId);
    res.json({ profile: getDemoUserProfile(store.demoProfile) });
  },

  updateProfile(req, res) {
    const store = getStore(req.demoSessionId);
    const allowed = ['full_name', 'phone', 'gender', 'date_of_birth', 'address', 'emergency_contact'];
    for (const f of allowed) {
      if (req.body[f] !== undefined) {
        if (f === 'full_name' && !String(req.body[f]).trim()) {
          return res.status(400).json({ error: 'Full name cannot be empty.' });
        }
        store.demoProfile[f] = f === 'date_of_birth' ? (req.body[f] || null) : String(req.body[f]).trim();
      }
    }
    addLog(store, 'PROFILE_UPDATED', 'profile', getDemoUserProfile().id, { demo_sandbox: true });
    res.json({
      message: 'Demo profile updated (isolated sandbox — resets with demo data).',
      profile: getDemoUserProfile(store.demoProfile)
    });
  },

  // --- Overview & Charts ---
  getOverview(req, res) {
    const store = getStore(req.demoSessionId);
    const today = getTodayISO();
    const monthStart = `${today.slice(0, 7)}-01`;

    const sortedMembers = [...store.members].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const memberStatusMap = new Map();
    let activeMembers = 0;
    let expiredMembers = 0;
    let pendingMembers = 0;

    for (const m of sortedMembers) {
      const info = computeDemoMemberStatus(store, m.id, today);
      memberStatusMap.set(m.id, info.status);
      if (m.is_active && info.status === 'active') activeMembers += 1;
      else if (info.status === 'expired') expiredMembers += 1;
      else if (info.status === 'pending') pendingMembers += 1;
    }

    const recentMembers = sortedMembers.slice(0, 6).map((m) => {
      const info = computeDemoMemberStatus(store, m.id, today);
      return {
        id: m.id,
        full_name: m.full_name,
        email: m.email,
        phone: m.phone,
        member_code: m.member_code,
        is_active: m.is_active,
        created_at: m.created_at,
        membership_status: info.status,
        plan_name: info.latest?.membership_plans?.name || null,
        expiry_date: info.latest?.expiry_date || null
      };
    });

    const todayAttendance = store.attendance.filter((a) => a.attendance_date === today).length;
    const liveOccupancy = store.attendance.filter(
      (a) => a.attendance_date === today && a.check_in_at && !a.check_out_at
    ).length;
    const monthlyRevenue = store.payments
      .filter((p) => p.status === 'completed' && p.payment_date >= monthStart && p.payment_date <= today)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const pendingPayments = store.payments.filter((p) => p.status === 'pending');
    const pendingAmount = pendingPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const enrichedMemberships = store.memberships.map((ms) => ({
      ...ms,
      membership_plans: store.plans.find((p) => p.id === ms.plan_id) || null
    }));

    const charts = buildOverviewCharts({
      memberships: enrichedMemberships,
      memberStatusMap,
      attendance: store.attendance,
      payments: store.payments,
      today
    });

    res.json({
      isDemo: true,
      stats: {
        totalMembers: store.members.length,
        activeMembers,
        expiredMembers,
        pendingMembers,
        todayAttendance,
        liveOccupancy,
        monthlyRevenue: Number(monthlyRevenue.toFixed(2)),
        pendingPaymentsCount: pendingPayments.length,
        pendingPaymentsAmount: Number(pendingAmount.toFixed(2))
      },
      charts,
      recentMembers,
      announcements: store.announcements.slice(0, 5),
      recentActivity: store.activity_logs.slice(0, 10)
    });
  },

  // --- Members ---
  listMembers(req, res) {
    const store = getStore(req.demoSessionId);
    const today = getTodayISO();
    const search = String(req.query.search || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase();

    let list = [...store.members]
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((m) => {
        const info = computeDemoMemberStatus(store, m.id, today);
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
    else if (statusFilter === 'pending') list = list.filter((m) => m.membership_status === 'pending');
    else if (statusFilter === 'none') list = list.filter((m) => m.membership_status === 'none');
    else if (statusFilter === 'inactive') list = list.filter((m) => !m.is_active);

    res.json({ members: list });
  },

  getMemberDetails(req, res) {
    const store = getStore(req.demoSessionId);
    const memberId = req.params.id;
    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Invalid member ID.' });
    const member = store.members.find((m) => m.id === memberId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });

    const memberships = store.memberships
      .filter((ms) => ms.member_id === memberId)
      .sort((a, b) => (a.expiry_date < b.expiry_date ? 1 : -1))
      .map((ms) => {
        const plan = store.plans.find((p) => p.id === ms.plan_id);
        return { ...ms, membership_plans: plan ? { id: plan.id, name: plan.name, duration_months: plan.duration_months, price: plan.price } : null };
      });

    const attendance = store.attendance
      .filter((a) => a.member_id === memberId)
      .sort((a, b) => (a.attendance_date < b.attendance_date ? 1 : -1))
      .slice(0, 30);

    const payments = store.payments
      .filter((p) => p.member_id === memberId)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((p) => {
        const plan = store.plans.find((pl) => pl.id === p.plan_id);
        return { ...p, membership_plans: plan ? { name: plan.name } : null };
      });

    const fingerprintEnrollments = store.fingerprint_enrollments
      .filter((e) => e.member_id === memberId)
      .map((e) => {
        const d = store.devices.find((dv) => dv.id === e.device_id);
        return { ...e, fingerprint_devices: d ? { device_name: d.device_name, device_code: d.device_code } : null };
      });

    res.json({ member, memberships, attendance, payments, fingerprintEnrollments });
  },

  createMember(req, res) {
    const store = getStore(req.demoSessionId);
    const fullName = String(req.body.full_name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const gender = String(req.body.gender || '').trim();
    const address = String(req.body.address || '').trim();
    const emergencyContact = String(req.body.emergency_contact || '').trim();
    const dob = req.body.date_of_birth ? String(req.body.date_of_birth).trim() : null;
    const notes = String(req.body.notes || '').trim();

    if (!fullName || fullName.length > 120) return res.status(400).json({ error: 'Full name is required.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Valid email is required.' });
    if (dob !== null && !isValidDateStr(dob)) return res.status(400).json({ error: 'Invalid date of birth (use YYYY-MM-DD).' });
    if (store.members.some((m) => m.email === email)) {
      return res.status(409).json({ error: 'A demo member with that email already exists.' });
    }

    const seq = store.counters.member++;
    const member = {
      id: crypto.randomUUID(),
      email,
      full_name: fullName,
      phone,
      role: 'member',
      member_code: `DEMO-${new Date().getFullYear()}-${String(100 + seq).padStart(4, '0')}`,
      gender,
      date_of_birth: dob,
      address,
      emergency_contact: emergencyContact,
      notes: notes ? `[DEMO] ${notes}` : '[DEMO] Added in demo sandbox',
      is_active: true,
      created_at: new Date().toISOString()
    };
    store.members.unshift(member);
    addLog(store, 'MEMBER_CREATED', 'profile', member.id, { email, full_name: fullName });

    res.status(201).json({
      message: 'Demo member added (sandbox only — no real account created).',
      member
    });
  },

  updateMember(req, res) {
    const store = getStore(req.demoSessionId);
    const memberId = req.params.id;
    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Invalid member ID.' });
    const member = store.members.find((m) => m.id === memberId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });

    const updates = [];
    if (req.body.full_name !== undefined) {
      const v = String(req.body.full_name).trim();
      if (!v || v.length > 120) return res.status(400).json({ error: 'Invalid full name.' });
      member.full_name = v;
      updates.push('full_name');
    }
    for (const f of ['phone', 'gender', 'address', 'emergency_contact', 'notes']) {
      if (req.body[f] !== undefined) {
        member[f] = String(req.body[f]).trim().slice(0, 500);
        updates.push(f);
      }
    }
    if (req.body.date_of_birth !== undefined) {
      const dob = req.body.date_of_birth ? String(req.body.date_of_birth).trim() : null;
      if (dob !== null && !isValidDateStr(dob)) return res.status(400).json({ error: 'Invalid date of birth.' });
      member.date_of_birth = dob;
      updates.push('date_of_birth');
    }
    if (req.body.is_active !== undefined) {
      member.is_active = Boolean(req.body.is_active);
      updates.push('is_active');
    }
    if (!updates.length) return res.status(400).json({ error: 'No fields to update.' });

    addLog(store, 'MEMBER_UPDATED', 'profile', memberId, { fields: updates });
    res.json({ message: 'Demo member updated.', member });
  },

  // --- Plans & Memberships ---
  listPlans(req, res) {
    const store = getStore(req.demoSessionId);
    const counts = new Map();
    for (const ms of store.memberships) {
      counts.set(ms.plan_id, (counts.get(ms.plan_id) || 0) + 1);
    }
    const plans = [...store.plans]
      .sort((a, b) => a.duration_months - b.duration_months)
      .map((p) => ({ ...p, usage_count: counts.get(p.id) || 0 }));
    res.json({ plans });
  },

  createPlan(req, res) {
    const store = getStore(req.demoSessionId);
    const name = String(req.body.name || '').trim();
    const durationMonths = Number(req.body.duration_months);
    const price = Number(req.body.price);
    const description = String(req.body.description || '').trim();
    const isActive = req.body.is_active !== false;
    const features = Array.isArray(req.body.features)
      ? req.body.features.map((f) => String(f).trim()).filter(Boolean)
      : String(req.body.features || '').split('\n').map((f) => f.trim()).filter(Boolean);

    if (!name || name.length > 100) return res.status(400).json({ error: 'Plan name is required (max 100 chars).' });
    if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 36) {
      return res.status(400).json({ error: 'Duration must be a whole number between 1 and 36 months.' });
    }
    if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Price must be 0 or greater.' });
    if (store.plans.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: 'A plan with that name already exists.' });
    }

    const plan = {
      id: crypto.randomUUID(),
      name,
      duration_months: durationMonths,
      price,
      description,
      features,
      is_active: isActive,
      created_at: new Date().toISOString()
    };
    store.plans.push(plan);
    addLog(store, 'PLAN_CREATED', 'membership_plan', plan.id, { name, price, durationMonths });
    res.status(201).json({ message: 'Demo membership plan created.', plan });
  },

  updatePlan(req, res) {
    const store = getStore(req.demoSessionId);
    const planId = req.params.id;
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Invalid plan ID.' });
    const plan = store.plans.find((p) => p.id === planId);
    if (!plan) return res.status(404).json({ error: 'Plan not found.' });

    const fields = [];
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name || name.length > 100) return res.status(400).json({ error: 'Invalid plan name.' });
      if (store.plans.some((p) => p.id !== planId && p.name.toLowerCase() === name.toLowerCase())) {
        return res.status(409).json({ error: 'A plan with that name already exists.' });
      }
      plan.name = name;
      fields.push('name');
    }
    if (req.body.duration_months !== undefined) {
      const d = Number(req.body.duration_months);
      if (!Number.isInteger(d) || d < 1 || d > 36) return res.status(400).json({ error: 'Duration must be 1–36 months.' });
      plan.duration_months = d;
      fields.push('duration_months');
    }
    if (req.body.price !== undefined) {
      const p = Number(req.body.price);
      if (!Number.isFinite(p) || p < 0) return res.status(400).json({ error: 'Invalid price.' });
      plan.price = p;
      fields.push('price');
    }
    if (req.body.description !== undefined) {
      plan.description = String(req.body.description).trim();
      fields.push('description');
    }
    if (req.body.is_active !== undefined) {
      plan.is_active = Boolean(req.body.is_active);
      fields.push('is_active');
    }
    if (req.body.features !== undefined) {
      plan.features = Array.isArray(req.body.features)
        ? req.body.features.map((f) => String(f).trim()).filter(Boolean)
        : String(req.body.features).split('\n').map((f) => f.trim()).filter(Boolean);
      fields.push('features');
    }

    addLog(store, 'PLAN_UPDATED', 'membership_plan', planId, { fields });
    res.json({ message: 'Demo membership plan updated.', plan });
  },

  deletePlan(req, res) {
    const store = getStore(req.demoSessionId);
    const planId = req.params.id;
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Invalid plan ID.' });
    const inUse =
      store.memberships.some((m) => m.plan_id === planId) ||
      store.payments.some((p) => p.plan_id === planId);
    if (inUse) {
      return res.status(409).json({
        error: 'Cannot delete a plan that is in use by existing memberships or payments. Mark it as inactive instead.'
      });
    }
    const idx = store.plans.findIndex((p) => p.id === planId);
    if (idx === -1) return res.status(404).json({ error: 'Plan not found.' });
    store.plans.splice(idx, 1);
    addLog(store, 'PLAN_DELETED', 'membership_plan', planId, {});
    res.json({ message: 'Demo membership plan deleted.' });
  },

  listMemberships(req, res) {
    const store = getStore(req.demoSessionId);
    const today = getTodayISO();
    const filter = String(req.query.status || 'all').toLowerCase();

    let rows = store.memberships.map((m) => {
      const plan = store.plans.find((p) => p.id === m.plan_id);
      const member = store.members.find((mb) => mb.id === m.member_id);
      const effective_status =
        m.status === 'cancelled' ? 'cancelled' : m.expiry_date >= today && m.status === 'active' ? 'active' : 'expired';
      return {
        ...m,
        effective_status,
        membership_plans: plan ? { id: plan.id, name: plan.name, duration_months: plan.duration_months, price: plan.price } : null,
        profiles: member ? { full_name: member.full_name, email: member.email, phone: member.phone, member_code: member.member_code } : null
      };
    });

    // Also include pending payment requests as pending membership rows so reviewers clearly see Pending state
    const pendingRows = store.payments
      .filter((p) => p.status === 'pending' && !p.membership_id)
      .map((p) => {
        const plan = store.plans.find((pl) => pl.id === p.plan_id);
        const member = store.members.find((mb) => mb.id === p.member_id);
        return {
          id: `pending-${p.id}`,
          member_id: p.member_id,
          plan_id: p.plan_id,
          start_date: p.payment_date,
          expiry_date: null,
          status: 'pending',
          effective_status: 'pending',
          amount_paid: p.amount,
          notes: p.notes,
          created_at: p.created_at,
          membership_plans: plan ? { id: plan.id, name: plan.name, duration_months: plan.duration_months, price: plan.price } : null,
          profiles: member ? { full_name: member.full_name, email: member.email, phone: member.phone, member_code: member.member_code } : null
        };
      });

    rows = [...pendingRows, ...rows].sort((a, b) => ((a.expiry_date || '9999-99-99') < (b.expiry_date || '9999-99-99') ? 1 : -1));

    if (filter === 'active') rows = rows.filter((m) => m.effective_status === 'active');
    else if (filter === 'expired') rows = rows.filter((m) => m.effective_status === 'expired');
    else if (filter === 'pending') rows = rows.filter((m) => m.effective_status === 'pending');
    else if (filter === 'expiring') {
      const soon = new Date(`${today}T00:00:00Z`);
      soon.setUTCDate(soon.getUTCDate() + 7);
      const soonStr = soon.toISOString().slice(0, 10);
      rows = rows.filter((m) => m.effective_status === 'active' && m.expiry_date <= soonStr);
    }

    res.json({ memberships: rows });
  },

  assignMembership(req, res) {
    const store = getStore(req.demoSessionId);
    const memberId = String(req.body.member_id || '').trim();
    const planId = String(req.body.plan_id || '').trim();
    const startDate = req.body.start_date ? String(req.body.start_date).trim() : null;
    const notes = String(req.body.notes || '').trim();

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Please select a valid membership plan.' });
    if (startDate && !isValidDateStr(startDate)) return res.status(400).json({ error: 'Start date must be YYYY-MM-DD.' });
    const amountPaid = req.body.amount_paid !== undefined && req.body.amount_paid !== '' ? Number(req.body.amount_paid) : null;
    if (amountPaid !== null && (!Number.isFinite(amountPaid) || amountPaid < 0)) {
      return res.status(400).json({ error: 'Invalid amount paid.' });
    }
    if (!store.members.some((m) => m.id === memberId)) return res.status(404).json({ error: 'Member not found.' });

    try {
      const membership = activateDemoMembership(store, { memberId, planId, startDate, amountPaid, notes });
      addLog(store, 'MEMBERSHIP_ASSIGNED', 'membership', membership.id, {
        member_id: memberId,
        plan_id: planId,
        start_date: membership.start_date,
        expiry_date: membership.expiry_date
      });
      res.status(201).json({ message: 'Demo membership assigned/renewed successfully.', membership });
    } catch (err) {
      res.status(err.status || 400).json({ error: err.message });
    }
  },

  // --- Attendance ---
  listAttendance(req, res) {
    const store = getStore(req.demoSessionId);
    const date = req.query.date ? String(req.query.date).trim() : null;
    const month = req.query.month ? String(req.query.month).trim() : null;
    const memberId = req.query.member_id ? String(req.query.member_id).trim() : null;
    const search = String(req.query.search || '').trim().toLowerCase();

    let records = [...store.attendance];
    if (date && isValidDateStr(date)) {
      records = records.filter((r) => r.attendance_date === date);
    } else if (month && /^\d{4}-\d{2}$/.test(month)) {
      const { start, end } = monthBounds(month);
      records = records.filter((r) => r.attendance_date >= start && r.attendance_date <= end);
    }
    if (memberId && isValidUUID(memberId)) {
      records = records.filter((r) => r.member_id === memberId);
    }

    records = records
      .map((r) => {
        const m = store.members.find((x) => x.id === r.member_id);
        return {
          ...r,
          profiles: m ? { id: m.id, full_name: m.full_name, email: m.email, phone: m.phone, member_code: m.member_code } : null
        };
      })
      .sort((a, b) => (a.attendance_date !== b.attendance_date ? (a.attendance_date < b.attendance_date ? 1 : -1) : (a.check_in_at < b.check_in_at ? 1 : -1)));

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

    res.json({ attendance: records.slice(0, 500) });
  },

  markAttendance(req, res) {
    const store = getStore(req.demoSessionId);
    const memberId = String(req.body.member_id || '').trim();
    const attendanceDate = req.body.attendance_date ? String(req.body.attendance_date).trim() : getTodayISO();
    const notes = String(req.body.notes || '').trim();

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidDateStr(attendanceDate)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD.' });
    const member = store.members.find((m) => m.id === memberId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });

    if (store.attendance.some((a) => a.member_id === memberId && a.attendance_date === attendanceDate)) {
      return res.status(409).json({ error: `${member.full_name} is already marked present on ${attendanceDate}.` });
    }

    const record = {
      id: crypto.randomUUID(),
      member_id: memberId,
      attendance_date: attendanceDate,
      check_in_at: new Date().toISOString(),
      check_out_at: null,
      source: 'manual',
      device_id: null,
      recorded_by: getDemoUserProfile().id,
      notes
    };
    store.attendance.unshift(record);
    addLog(store, 'ATTENDANCE_MARKED', 'attendance', record.id, { member_id: memberId, attendance_date: attendanceDate, source: 'manual' });

    res.status(201).json({
      message: `Attendance marked for ${member.full_name} (Demo).`,
      attendance: { ...record, profiles: { full_name: member.full_name, member_code: member.member_code } }
    });
  },

  updateAttendance(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid attendance ID.' });
    const record = store.attendance.find((a) => a.id === id);
    if (!record) return res.status(404).json({ error: 'Attendance record not found.' });

    if (req.body.check_in_at) {
      const d = new Date(req.body.check_in_at);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'Invalid check-in time.' });
      record.check_in_at = d.toISOString();
    }
    if (req.body.check_out_at !== undefined) {
      if (req.body.check_out_at === null || req.body.check_out_at === '') {
        record.check_out_at = null;
      } else {
        const d = new Date(req.body.check_out_at);
        if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'Invalid check-out time.' });
        if (d.getTime() < new Date(record.check_in_at).getTime()) {
          return res.status(400).json({ error: 'Check-out time cannot be before check-in time.' });
        }
        record.check_out_at = d.toISOString();
      }
    }
    if (req.body.notes !== undefined) record.notes = String(req.body.notes).trim().slice(0, 300);

    addLog(store, 'ATTENDANCE_CORRECTED', 'attendance', id, {});
    const member = store.members.find((m) => m.id === record.member_id);
    res.json({
      message: 'Demo attendance updated.',
      attendance: { ...record, profiles: member ? { full_name: member.full_name, member_code: member.member_code } : null }
    });
  },

  deleteAttendance(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid attendance ID.' });
    const idx = store.attendance.findIndex((a) => a.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Attendance record not found.' });
    store.attendance.splice(idx, 1);
    addLog(store, 'ATTENDANCE_DELETED', 'attendance', id, {});
    res.json({ message: 'Demo attendance entry removed.' });
  },

  monthlySummary(req, res) {
    const store = getStore(req.demoSessionId);
    const { month, start, end } = monthBounds(req.query.month);
    const list = store.attendance.filter((a) => a.attendance_date >= start && a.attendance_date <= end);
    const byDate = new Map();
    const uniqueMembers = new Set();
    for (const r of list) {
      uniqueMembers.add(r.member_id);
      byDate.set(r.attendance_date, (byDate.get(r.attendance_date) || 0) + 1);
    }
    const daily = Array.from(byDate.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, count]) => ({ date, count }));
    res.json({ month, totalCheckIns: list.length, uniqueMembers: uniqueMembers.size, daily });
  },

  // --- Payments ---
  listPayments(req, res) {
    const store = getStore(req.demoSessionId);
    const status = String(req.query.status || 'all').toLowerCase();
    const method = String(req.query.method || 'all').toLowerCase();
    const memberId = req.query.member_id ? String(req.query.member_id).trim() : null;
    const fromDate = req.query.from ? String(req.query.from).trim() : null;
    const toDate = req.query.to ? String(req.query.to).trim() : null;
    const search = String(req.query.search || '').trim().toLowerCase();

    let payments = store.payments.map((p) => {
      const m = store.members.find((x) => x.id === p.member_id);
      const pl = store.plans.find((x) => x.id === p.plan_id);
      return {
        ...p,
        profiles: m ? { id: m.id, full_name: m.full_name, email: m.email, phone: m.phone, member_code: m.member_code } : null,
        membership_plans: pl ? { id: pl.id, name: pl.name, duration_months: pl.duration_months } : null
      };
    });

    if (['pending', 'completed', 'failed'].includes(status)) payments = payments.filter((p) => p.status === status);
    if (['cash', 'online'].includes(method)) payments = payments.filter((p) => p.method === method);
    if (memberId && isValidUUID(memberId)) payments = payments.filter((p) => p.member_id === memberId);
    if (fromDate && isValidDateStr(fromDate)) payments = payments.filter((p) => p.payment_date >= fromDate);
    if (toDate && isValidDateStr(toDate)) payments = payments.filter((p) => p.payment_date <= toDate);

    if (search) {
      payments = payments.filter((p) => {
        const pr = p.profiles || {};
        return (
          (pr.full_name || '').toLowerCase().includes(search) ||
          (pr.email || '').toLowerCase().includes(search) ||
          (pr.member_code || '').toLowerCase().includes(search) ||
          (p.receipt_number || '').toLowerCase().includes(search) ||
          (p.razorpay_payment_id || '').toLowerCase().includes(search)
        );
      });
    }

    payments.sort((a, b) => (a.payment_date !== b.payment_date ? (a.payment_date < b.payment_date ? 1 : -1) : (a.created_at < b.created_at ? 1 : -1)));

    // Always disable real Razorpay transactions in Demo Mode
    res.json({ payments: payments.slice(0, 500), onlinePaymentsEnabled: false, demoMode: true });
  },

  recordCashPayment(req, res) {
    const store = getStore(req.demoSessionId);
    const memberId = String(req.body.member_id || '').trim();
    const planId = String(req.body.plan_id || '').trim();
    const paymentDate = req.body.payment_date ? String(req.body.payment_date).trim() : getTodayISO();
    const status = ['completed', 'pending', 'failed'].includes(req.body.status) ? req.body.status : 'completed';
    const notes = String(req.body.notes || '').trim();
    const activateNow = req.body.activate_membership !== false && status === 'completed';

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Please select a valid plan.' });
    if (!isValidDateStr(paymentDate)) return res.status(400).json({ error: 'Payment date must be YYYY-MM-DD.' });

    const member = store.members.find((m) => m.id === memberId);
    const plan = store.plans.find((p) => p.id === planId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (!plan) return res.status(404).json({ error: 'Membership plan not found.' });

    const amount = req.body.amount !== undefined && req.body.amount !== '' ? Number(req.body.amount) : Number(plan.price);
    if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: 'Invalid payment amount.' });

    let membership = null;
    if (activateNow) {
      membership = activateDemoMembership(store, {
        memberId,
        planId,
        startDate: req.body.start_date || null,
        amountPaid: amount,
        notes: `[DEMO] Recorded via cash on ${paymentDate}`
      });
    }

    const receiptNumber = status === 'completed' ? nextDemoReceipt(store) : null;
    const payment = {
      id: crypto.randomUUID(),
      member_id: memberId,
      plan_id: planId,
      membership_id: membership ? membership.id : null,
      amount,
      currency: 'INR',
      method: 'cash',
      status,
      payment_date: paymentDate,
      receipt_number: receiptNumber,
      razorpay_order_id: null,
      razorpay_payment_id: null,
      notes: notes ? `[DEMO] ${notes}` : '[DEMO] Simulated cash entry (no real money)',
      created_at: new Date().toISOString()
    };
    store.payments.unshift(payment);
    addLog(store, 'CASH_PAYMENT_RECORDED', 'payment', payment.id, { amount, status, receipt_number: receiptNumber });

    res.status(201).json({
      message: status === 'completed'
        ? 'Demo cash payment recorded and membership updated (no real transaction).'
        : 'Demo pending payment recorded.',
      payment: {
        ...payment,
        profiles: { full_name: member.full_name, email: member.email, member_code: member.member_code },
        membership_plans: { name: plan.name, duration_months: plan.duration_months }
      },
      membership
    });
  },

  updatePaymentStatus(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid payment ID.' });
    const status = String(req.body.status || '').toLowerCase();
    if (!['completed', 'failed', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid payment status.' });
    }

    const payment = store.payments.find((p) => p.id === id);
    if (!payment) return res.status(404).json({ error: 'Payment not found.' });
    const prevStatus = payment.status;
    payment.status = status;
    if (req.body.notes !== undefined) payment.notes = String(req.body.notes).trim();

    if (status === 'completed' && !payment.receipt_number) {
      payment.receipt_number = nextDemoReceipt(store);
    }
    if (status === 'completed' && !payment.membership_id) {
      const ms = activateDemoMembership(store, {
        memberId: payment.member_id,
        planId: payment.plan_id,
        amountPaid: payment.amount,
        notes: `[DEMO] Activated on payment confirmation (${payment.receipt_number})`
      });
      payment.membership_id = ms.id;
    }

    addLog(store, 'PAYMENT_STATUS_UPDATED', 'payment', id, { from: prevStatus, to: status });
    const member = store.members.find((m) => m.id === payment.member_id);
    const plan = store.plans.find((p) => p.id === payment.plan_id);
    res.json({
      message: 'Demo payment status updated.',
      payment: {
        ...payment,
        profiles: member ? { full_name: member.full_name, member_code: member.member_code } : null,
        membership_plans: plan ? { name: plan.name, duration_months: plan.duration_months } : null
      }
    });
  },

  getReceipt(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid payment ID.' });
    const payment = store.payments.find((p) => p.id === id);
    if (!payment) return res.status(404).json({ error: 'Payment not found.' });

    const member = store.members.find((m) => m.id === payment.member_id) || {};
    const plan = store.plans.find((p) => p.id === payment.plan_id) || {};
    const ms = payment.membership_id ? store.memberships.find((x) => x.id === payment.membership_id) : null;

    res.json({
      receipt: {
        is_demo: true,
        receipt_number: payment.receipt_number || `DEMO-PENDING-${payment.id.slice(0, 8).toUpperCase()}`,
        status: payment.status,
        method: payment.method,
        amount: payment.amount,
        currency: payment.currency,
        payment_date: payment.payment_date,
        razorpay_payment_id: payment.razorpay_payment_id,
        razorpay_order_id: payment.razorpay_order_id,
        notes: `${payment.notes || ''} [DEMO RECEIPT — NOT A REAL TRANSACTION]`.trim(),
        gym: {
          gym_name: store.settings.gym_name,
          address: store.settings.address,
          phone: store.settings.phone,
          email: store.settings.email,
          logo_url: store.settings.logo_url
        },
        member,
        plan,
        membership: ms ? { start_date: ms.start_date, expiry_date: ms.expiry_date } : null
      }
    });
  },

  blockRealPayment(_req, res) {
    return res.status(403).json({
      error: 'Real payment transactions are disabled in Demo Mode. Use cash payment recording to test the workflow safely.'
    });
  },

  // --- Reports & CSV ---
  generateReport(req, res) {
    const store = getStore(req.demoSessionId);
    const type = String(req.query.type || 'monthly-revenue').toLowerCase();
    const format = String(req.query.format || 'json').toLowerCase();
    const { month, start, end } = monthBounds(req.query.month);
    const today = getTodayISO();

    let title = '';
    let headers = [];
    let rows = [];
    let summary = {};

    if (type === 'monthly-revenue' || type === 'payment-collection') {
      title = `[DEMO] Payment Collection & Revenue (${month})`;
      const list = store.payments
        .filter((p) => p.payment_date >= start && p.payment_date <= end)
        .sort((a, b) => (a.payment_date < b.payment_date ? 1 : -1));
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
      rows = list.map((p) => {
        const m = store.members.find((x) => x.id === p.member_id);
        const pl = store.plans.find((x) => x.id === p.plan_id);
        return [
          p.payment_date,
          m?.member_code || '',
          m?.full_name || '',
          pl?.name || '',
          p.method,
          p.status,
          Number(p.amount).toFixed(2),
          p.receipt_number || p.razorpay_payment_id || ''
        ];
      });
    } else if (type === 'daily-attendance') {
      title = `[DEMO] Daily Attendance Report (${month})`;
      const list = store.attendance
        .filter((a) => a.attendance_date >= start && a.attendance_date <= end)
        .sort((a, b) => (a.attendance_date < b.attendance_date ? 1 : -1));
      summary = {
        month,
        totalCheckIns: list.length,
        manualCheckIns: list.filter((r) => r.source === 'manual').length,
        deviceCheckIns: list.filter((r) => r.source === 'device').length
      };
      headers = ['Date', 'Member Code', 'Member Name', 'Check-In', 'Check-Out', 'Source', 'Notes'];
      rows = list.map((r) => {
        const m = store.members.find((x) => x.id === r.member_id);
        return [
          r.attendance_date,
          m?.member_code || '',
          m?.full_name || '',
          r.check_in_at ? new Date(r.check_in_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
          r.check_out_at ? new Date(r.check_out_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
          r.source,
          r.notes || ''
        ];
      });
    } else if (type === 'members') {
      title = `[DEMO] Active, Expired & Pending Members Report (as of ${today})`;
      let activeCount = 0;
      let expiredCount = 0;
      let pendingCount = 0;
      let noPlanCount = 0;

      headers = ['Member Code', 'Full Name', 'Email', 'Phone', 'Account Active', 'Plan', 'Start Date', 'Expiry Date', 'Membership Status'];
      rows = [...store.members]
        .sort((a, b) => a.full_name.localeCompare(b.full_name))
        .map((m) => {
          const info = computeDemoMemberStatus(store, m.id, today);
          if (info.status === 'active') activeCount += 1;
          else if (info.status === 'expired') expiredCount += 1;
          else if (info.status === 'pending') pendingCount += 1;
          else noPlanCount += 1;
          return [
            m.member_code || '',
            m.full_name,
            m.email,
            m.phone,
            m.is_active ? 'Yes' : 'No',
            info.latest?.membership_plans?.name || '-',
            info.latest?.start_date || '-',
            info.latest?.expiry_date || '-',
            info.status
          ];
        });
      summary = { totalMembers: rows.length, activeCount, expiredCount, pendingCount, noPlanCount };
    } else if (type === 'renewals') {
      title = `[DEMO] Membership Renewals (${month})`;
      const list = store.memberships
        .filter((ms) => ms.start_date >= start && ms.start_date <= end)
        .sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
      summary = {
        month,
        totalRenewals: list.length,
        totalValue: Number(list.reduce((s, x) => s + Number(x.amount_paid || 0), 0).toFixed(2))
      };
      headers = ['Member Code', 'Member Name', 'Plan', 'Duration (Months)', 'Start Date', 'Expiry Date', 'Amount Paid (INR)', 'Status'];
      rows = list.map((x) => {
        const m = store.members.find((mb) => mb.id === x.member_id);
        const pl = store.plans.find((p) => p.id === x.plan_id);
        return [
          m?.member_code || '',
          m?.full_name || '',
          pl?.name || '',
          pl?.duration_months || '',
          x.start_date,
          x.expiry_date,
          Number(x.amount_paid || 0).toFixed(2),
          x.status
        ];
      });
    } else {
      return res.status(400).json({ error: 'Unknown report type.' });
    }

    if (format === 'csv') {
      const csv = toCSV(headers, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="DEMO-gym-report-${type}-${month}.csv"`);
      return res.send(csv);
    }

    res.json({ type, title, summary, headers, rows, isDemo: true });
  },

  // --- Gym Settings ---
  getSettings(req, res) {
    const store = getStore(req.demoSessionId);
    res.json({ settings: store.settings, isDemo: true });
  },

  updateSettings(req, res) {
    const store = getStore(req.demoSessionId);
    const b = req.body || {};
    const stringFields = [
      'gym_name', 'tagline', 'about_text', 'logo_url', 'hero_image_url',
      'phone', 'email', 'address', 'maps_url', 'opening_hours', 'closing_hours',
      'timings_note', 'membership_info'
    ];
    const updatedFields = [];
    for (const f of stringFields) {
      if (b[f] !== undefined) {
        const val = String(b[f]).trim();
        if (f === 'gym_name' && (!val || val.length > 120)) {
          return res.status(400).json({ error: 'Gym name must be 1–120 characters.' });
        }
        store.settings[f] = val;
        updatedFields.push(f);
      }
    }
    if (Array.isArray(b.facilities)) {
      store.settings.facilities = b.facilities.map((x) => String(x).trim()).filter(Boolean);
      updatedFields.push('facilities');
    }
    if (Array.isArray(b.trainers)) {
      store.settings.trainers = b.trainers
        .filter((t) => t && String(t.name || '').trim())
        .map((t) => ({
          name: String(t.name || '').trim().slice(0, 100),
          specialty: String(t.specialty || '').trim().slice(0, 120),
          experience: String(t.experience || '').trim().slice(0, 40),
          bio: String(t.bio || '').trim().slice(0, 400),
          photo_url: String(t.photo_url || '').trim().slice(0, 500)
        }));
      updatedFields.push('trainers');
    }
    store.settings.updated_at = new Date().toISOString();
    addLog(store, 'GYM_SETTINGS_UPDATED', 'gym_settings', store.settings.id, { fields: updatedFields });

    res.json({
      message: 'Demo gym settings saved in your sandbox (production settings are protected and unchanged).',
      settings: store.settings
    });
  },

  // --- Announcements ---
  listAnnouncements(req, res) {
    const store = getStore(req.demoSessionId);
    const announcements = [...store.announcements].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    res.json({ announcements });
  },

  createAnnouncement(req, res) {
    const store = getStore(req.demoSessionId);
    const title = String(req.body.title || '').trim();
    const body = String(req.body.body || '').trim();
    const isPublished = req.body.is_published !== false;
    if (!title || title.length > 150) return res.status(400).json({ error: 'Title is required (max 150 chars).' });
    if (!body || body.length > 2000) return res.status(400).json({ error: 'Message is required (max 2000 chars).' });

    const ann = {
      id: crypto.randomUUID(),
      title,
      body,
      is_published: isPublished,
      created_by: getDemoUserProfile().id,
      created_at: new Date().toISOString()
    };
    store.announcements.unshift(ann);
    addLog(store, 'ANNOUNCEMENT_CREATED', 'announcement', ann.id, { title });
    res.status(201).json({ message: 'Demo announcement posted.', announcement: ann });
  },

  deleteAnnouncement(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid announcement ID.' });
    const idx = store.announcements.findIndex((a) => a.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Announcement not found.' });
    store.announcements.splice(idx, 1);
    addLog(store, 'ANNOUNCEMENT_DELETED', 'announcement', id, {});
    res.json({ message: 'Demo announcement deleted.' });
  },

  // --- Fingerprint Devices ---
  listDevices(req, res) {
    const store = getStore(req.demoSessionId);
    const devices = store.devices.map(({ api_key_hash, ...rest }) => rest);
    const enrollments = store.fingerprint_enrollments.map((en) => {
      const m = store.members.find((x) => x.id === en.member_id);
      const d = store.devices.find((x) => x.id === en.device_id);
      return {
        ...en,
        profiles: m ? { full_name: m.full_name, member_code: m.member_code } : null,
        fingerprint_devices: d ? { device_name: d.device_name, device_code: d.device_code } : null
      };
    });
    res.json({ devices, enrollments });
  },

  createDevice(req, res) {
    const store = getStore(req.demoSessionId);
    const deviceName = String(req.body.device_name || '').trim();
    const deviceCode = String(req.body.device_code || '').trim().toUpperCase();
    const manufacturer = String(req.body.manufacturer || '').trim();
    const model = String(req.body.model || '').trim();
    const location = String(req.body.location || 'Front Desk').trim();

    if (!deviceName) return res.status(400).json({ error: 'Device name is required.' });
    if (!deviceCode || deviceCode.length < 2) return res.status(400).json({ error: 'Device code is required (e.g., GATE-01).' });
    if (store.devices.some((d) => d.device_code === deviceCode)) {
      return res.status(409).json({ error: 'A device with that device code already exists.' });
    }

    const rawApiKey = `demo_dev_${crypto.randomBytes(18).toString('hex')}`;
    const device = {
      id: crypto.randomUUID(),
      device_name: deviceName,
      device_code: deviceCode,
      manufacturer,
      model,
      location,
      api_key_hash: hashApiKey(rawApiKey),
      status: 'not_configured',
      last_seen_at: null,
      created_at: new Date().toISOString()
    };
    store.devices.unshift(device);
    addLog(store, 'DEVICE_REGISTERED', 'fingerprint_device', device.id, { device_code: deviceCode });
    const { api_key_hash, ...safeDevice } = device;
    res.status(201).json({
      message: 'Demo device registered! This simulated key only applies in the demo sandbox.',
      device: safeDevice,
      apiKey: rawApiKey
    });
  },

  updateDeviceStatus(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid device ID.' });
    const status = String(req.body.status || '');
    if (!['active', 'inactive', 'not_configured'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    const device = store.devices.find((d) => d.id === id);
    if (!device) return res.status(404).json({ error: 'Device not found.' });
    device.status = status;
    addLog(store, 'DEVICE_STATUS_UPDATED', 'fingerprint_device', id, { status });
    const { api_key_hash, ...safeDevice } = device;
    res.json({ message: 'Demo device status updated.', device: safeDevice });
  },

  createEnrollment(req, res) {
    const store = getStore(req.demoSessionId);
    const memberId = String(req.body.member_id || '').trim();
    const deviceId = String(req.body.device_id || '').trim();
    const deviceUserId = String(req.body.device_user_id || '').trim();
    const status = ['enrolled', 'pending', 'revoked'].includes(req.body.status) ? req.body.status : 'enrolled';
    const notes = String(req.body.notes || '').trim();

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidUUID(deviceId)) return res.status(400).json({ error: 'Please select a valid device.' });
    if (!deviceUserId) return res.status(400).json({ error: 'Device user ID is required.' });

    const duplicate = store.fingerprint_enrollments.some(
      (e) =>
        (e.device_id === deviceId && e.device_user_id === deviceUserId) ||
        (e.device_id === deviceId && e.member_id === memberId)
    );
    if (duplicate) {
      return res.status(409).json({
        error: 'Either this member is already enrolled on that device, or that device user ID is already assigned to another member.'
      });
    }

    const enrollment = {
      id: crypto.randomUUID(),
      member_id: memberId,
      device_id: deviceId,
      device_user_id: deviceUserId,
      status,
      enrolled_at: status === 'enrolled' ? new Date().toISOString() : null,
      notes,
      created_at: new Date().toISOString()
    };
    store.fingerprint_enrollments.unshift(enrollment);
    addLog(store, 'FINGERPRINT_ENROLLED', 'fingerprint_enrollment', enrollment.id, { member_id: memberId, device_id: deviceId, device_user_id: deviceUserId });

    const m = store.members.find((x) => x.id === memberId);
    const d = store.devices.find((x) => x.id === deviceId);
    res.status(201).json({
      message: 'Demo fingerprint enrollment saved.',
      enrollment: {
        ...enrollment,
        profiles: m ? { full_name: m.full_name, member_code: m.member_code } : null,
        fingerprint_devices: d ? { device_name: d.device_name, device_code: d.device_code } : null
      }
    });
  },

  deleteEnrollment(req, res) {
    const store = getStore(req.demoSessionId);
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid enrollment ID.' });
    const idx = store.fingerprint_enrollments.findIndex((e) => e.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Enrollment not found.' });
    store.fingerprint_enrollments.splice(idx, 1);
    addLog(store, 'FINGERPRINT_REMOVED', 'fingerprint_enrollment', id, {});
    res.json({ message: 'Demo enrollment mapping removed.' });
  },

  // Simulate a device check-in event safely inside the demo sandbox (no hardware required!)
  simulateDeviceScan(req, res) {
    const store = getStore(req.demoSessionId);
    const activeEnrollment = store.fingerprint_enrollments.find((e) => e.status === 'enrolled');
    if (!activeEnrollment) {
      return res.status(400).json({ error: 'Enroll at least one member on a device first.' });
    }
    const device = store.devices.find((d) => d.id === activeEnrollment.device_id);
    const member = store.members.find((m) => m.id === activeEnrollment.member_id);
    if (!device || !member) return res.status(400).json({ error: 'Demo device or member missing.' });

    const today = getTodayISO();
    // Pick an enrolled member who hasn't scanned today if possible
    const candidate = store.fingerprint_enrollments.find(
      (e) =>
        e.status === 'enrolled' &&
        !store.attendance.some((a) => a.member_id === e.member_id && a.attendance_date === today)
    );
    if (!candidate) {
      return res.status(200).json({
        recorded: false,
        duplicate: true,
        message: 'All enrolled demo members are already checked in today! Duplicate scan protection verified.'
      });
    }
    const candMember = store.members.find((m) => m.id === candidate.member_id);
    const candDevice = store.devices.find((d) => d.id === candidate.device_id);
    if (candDevice) candDevice.last_seen_at = new Date().toISOString();

    const att = {
      id: crypto.randomUUID(),
      member_id: candidate.member_id,
      attendance_date: today,
      check_in_at: new Date().toISOString(),
      check_out_at: null,
      source: 'device',
      device_id: candidate.device_id,
      recorded_by: null,
      notes: `[DEMO] Simulated scan via ${candDevice?.device_code || 'DEMO-GATE-01'} (ID ${candidate.device_user_id})`
    };
    store.attendance.unshift(att);
    addLog(store, 'DEVICE_SCAN_SIMULATED', 'attendance', att.id, { device_code: candDevice?.device_code, member: candMember?.full_name });

    res.status(201).json({
      recorded: true,
      message: `Simulated fingerprint scan recorded for ${candMember?.full_name || 'Member'}!`,
      attendance: att
    });
  }
};

// Small Express helper: dispatch to demo handler when req.isDemo === true, else real handler
function withDemo(demoFn, realFn) {
  return (req, res, next) => {
    if (req.isDemo) return demoFn(req, res, next);
    return realFn(req, res, next);
  };
}

module.exports = {
  demoHandlers,
  withDemo,
  getStore,
  resetStore,
  deleteStore
};
