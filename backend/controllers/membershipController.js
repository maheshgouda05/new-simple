const {
  supabaseAdmin,
  getTodayISO,
  addMonthsISO,
  isValidDateStr,
  isValidUUID,
  logActivity
} = require('../config/supabase');

async function listPlans(_req, res, next) {
  try {
    const [plansRes, usageRes] = await Promise.all([
      supabaseAdmin.from('membership_plans').select('*').order('duration_months', { ascending: true }),
      supabaseAdmin.from('memberships').select('plan_id')
    ]);
    if (plansRes.error) throw plansRes.error;
    if (usageRes.error) throw usageRes.error;

    const counts = new Map();
    for (const row of usageRes.data || []) {
      counts.set(row.plan_id, (counts.get(row.plan_id) || 0) + 1);
    }

    const plans = (plansRes.data || []).map((p) => ({
      ...p,
      usage_count: counts.get(p.id) || 0
    }));

    res.json({ plans });
  } catch (err) {
    next(err);
  }
}

async function createPlan(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const durationMonths = Number(req.body.duration_months);
    const price = Number(req.body.price);
    const description = String(req.body.description || '').trim();
    const isActive = req.body.is_active !== false;
    const features = Array.isArray(req.body.features)
      ? req.body.features.map((f) => String(f).trim()).filter(Boolean)
      : String(req.body.features || '')
          .split('\n')
          .map((f) => f.trim())
          .filter(Boolean);

    if (!name || name.length > 100) return res.status(400).json({ error: 'Plan name is required (max 100 chars).' });
    if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 36) {
      return res.status(400).json({ error: 'Duration must be a whole number between 1 and 36 months.' });
    }
    if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Price must be 0 or greater.' });

    const { data, error } = await supabaseAdmin
      .from('membership_plans')
      .insert({ name, duration_months: durationMonths, price, description, features, is_active: isActive })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A plan with that name already exists.' });
      throw error;
    }

    await logActivity(req.user.id, 'PLAN_CREATED', 'membership_plan', data.id, { name, price, durationMonths });
    res.status(201).json({ message: 'Membership plan created.', plan: data });
  } catch (err) {
    next(err);
  }
}

async function updatePlan(req, res, next) {
  try {
    const planId = req.params.id;
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Invalid plan ID.' });

    const updates = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name || name.length > 100) return res.status(400).json({ error: 'Invalid plan name.' });
      updates.name = name;
    }
    if (req.body.duration_months !== undefined) {
      const d = Number(req.body.duration_months);
      if (!Number.isInteger(d) || d < 1 || d > 36) return res.status(400).json({ error: 'Duration must be 1–36 months.' });
      updates.duration_months = d;
    }
    if (req.body.price !== undefined) {
      const p = Number(req.body.price);
      if (!Number.isFinite(p) || p < 0) return res.status(400).json({ error: 'Invalid price.' });
      updates.price = p;
    }
    if (req.body.description !== undefined) updates.description = String(req.body.description).trim();
    if (req.body.is_active !== undefined) updates.is_active = Boolean(req.body.is_active);
    if (req.body.features !== undefined) {
      updates.features = Array.isArray(req.body.features)
        ? req.body.features.map((f) => String(f).trim()).filter(Boolean)
        : String(req.body.features)
            .split('\n')
            .map((f) => f.trim())
            .filter(Boolean);
    }

    const { data, error } = await supabaseAdmin
      .from('membership_plans')
      .update(updates)
      .eq('id', planId)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A plan with that name already exists.' });
      if (error.code === 'PGRST116') return res.status(404).json({ error: 'Plan not found.' });
      throw error;
    }

    await logActivity(req.user.id, 'PLAN_UPDATED', 'membership_plan', planId, { fields: Object.keys(updates) });
    res.json({ message: 'Membership plan updated.', plan: data });
  } catch (err) {
    next(err);
  }
}

// Only allow deleting plans that are NOT referenced by any membership or payment
async function deletePlan(req, res, next) {
  try {
    const planId = req.params.id;
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Invalid plan ID.' });

    const [msRes, payRes] = await Promise.all([
      supabaseAdmin.from('memberships').select('id', { count: 'exact', head: true }).eq('plan_id', planId),
      supabaseAdmin.from('payments').select('id', { count: 'exact', head: true }).eq('plan_id', planId)
    ]);

    if (msRes.error) throw msRes.error;
    if (payRes.error) throw payRes.error;

    if ((msRes.count || 0) > 0 || (payRes.count || 0) > 0) {
      return res.status(409).json({
        error: 'Cannot delete a plan that is in use by existing memberships or payments. Mark it as inactive instead.'
      });
    }

    const { error } = await supabaseAdmin.from('membership_plans').delete().eq('id', planId);
    if (error) throw error;

    await logActivity(req.user.id, 'PLAN_DELETED', 'membership_plan', planId, {});
    res.json({ message: 'Membership plan deleted.' });
  } catch (err) {
    next(err);
  }
}

// Shared helper to create/renew a consecutive membership for a member
async function activateMembership({ memberId, planId, startDate = null, amountPaid = null, actorId = null, notes = '' }) {
  const { data: plan, error: planErr } = await supabaseAdmin
    .from('membership_plans')
    .select('*')
    .eq('id', planId)
    .single();
  if (planErr || !plan) throw Object.assign(new Error('Selected membership plan not found.'), { status: 404 });

  const today = getTodayISO();
  let effectiveStart = startDate && isValidDateStr(startDate) ? startDate : today;

  // If renewing without an explicit start date and member still has an active membership, start the next day after current expiry
  if (!startDate) {
    const { data: latest } = await supabaseAdmin
      .from('memberships')
      .select('expiry_date, status')
      .eq('member_id', memberId)
      .eq('status', 'active')
      .order('expiry_date', { ascending: false })
      .limit(1);

    if (latest && latest.length > 0 && latest[0].expiry_date >= today) {
      const next = new Date(`${latest[0].expiry_date}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      effectiveStart = next.toISOString().slice(0, 10);
    }
  }

  const expiryDate = addMonthsISO(effectiveStart, plan.duration_months);
  const { data: membership, error: insertErr } = await supabaseAdmin
    .from('memberships')
    .insert({
      member_id: memberId,
      plan_id: planId,
      start_date: effectiveStart,
      expiry_date: expiryDate,
      status: 'active',
      amount_paid: amountPaid !== null ? Number(amountPaid) : Number(plan.price),
      notes,
      created_by: actorId
    })
    .select('*, membership_plans(id, name, duration_months, price), profiles!memberships_member_id_fkey(full_name, email, member_code)')
    .single();

  if (insertErr) throw insertErr;
  return membership;
}

async function listMemberships(req, res, next) {
  try {
    const today = getTodayISO();
    const filter = String(req.query.status || 'all').toLowerCase();

    const { data, error } = await supabaseAdmin
      .from('memberships')
      .select('id, member_id, plan_id, start_date, expiry_date, status, amount_paid, notes, created_at, membership_plans(id, name, duration_months, price), profiles!memberships_member_id_fkey(full_name, email, phone, member_code)')
      .order('expiry_date', { ascending: false });

    if (error) throw error;

    let rows = (data || []).map((m) => ({
      ...m,
      effective_status:
        m.status === 'cancelled' ? 'cancelled' : m.expiry_date >= today && m.status === 'active' ? 'active' : 'expired'
    }));

    if (filter === 'active') rows = rows.filter((m) => m.effective_status === 'active');
    else if (filter === 'expired') rows = rows.filter((m) => m.effective_status === 'expired');
    else if (filter === 'expiring') {
      const soon = new Date(`${today}T00:00:00Z`);
      soon.setUTCDate(soon.getUTCDate() + 7);
      const soonStr = soon.toISOString().slice(0, 10);
      rows = rows.filter((m) => m.effective_status === 'active' && m.expiry_date <= soonStr);
    }

    res.json({ memberships: rows });
  } catch (err) {
    next(err);
  }
}

async function assignMembership(req, res, next) {
  try {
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

    const membership = await activateMembership({
      memberId,
      planId,
      startDate,
      amountPaid,
      actorId: req.user.id,
      notes
    });

    await logActivity(req.user.id, 'MEMBERSHIP_ASSIGNED', 'membership', membership.id, {
      member_id: memberId,
      plan_id: planId,
      start_date: membership.start_date,
      expiry_date: membership.expiry_date
    });

    res.status(201).json({ message: 'Membership assigned/renewed successfully.', membership });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPlans,
  createPlan,
  updatePlan,
  deletePlan,
  listMemberships,
  assignMembership,
  activateMembership
};
