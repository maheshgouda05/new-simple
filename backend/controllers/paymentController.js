const crypto = require('crypto');
const {
  supabaseAdmin,
  isRazorpayConfigured,
  getRazorpayClient,
  safeEqual,
  getTodayISO,
  isValidDateStr,
  isValidUUID,
  generateReceiptNumber,
  logActivity
} = require('../config/supabase');
const { activateMembership } = require('./membershipController');

// Owner: list & filter all payments
async function listPayments(req, res, next) {
  try {
    const status = String(req.query.status || 'all').toLowerCase();
    const method = String(req.query.method || 'all').toLowerCase();
    const memberId = req.query.member_id ? String(req.query.member_id).trim() : null;
    const fromDate = req.query.from ? String(req.query.from).trim() : null;
    const toDate = req.query.to ? String(req.query.to).trim() : null;
    const search = String(req.query.search || '').trim().toLowerCase();

    let query = supabaseAdmin
      .from('payments')
      .select('id, member_id, plan_id, membership_id, amount, currency, method, status, payment_date, receipt_number, razorpay_order_id, razorpay_payment_id, notes, created_at, profiles!payments_member_id_fkey(id, full_name, email, phone, member_code), membership_plans(id, name, duration_months)')
      .order('created_at', { ascending: false });

    if (['pending', 'completed', 'failed'].includes(status)) query = query.eq('status', status);
    if (['cash', 'online'].includes(method)) query = query.eq('method', method);
    if (memberId && isValidUUID(memberId)) query = query.eq('member_id', memberId);
    if (fromDate && isValidDateStr(fromDate)) query = query.gte('payment_date', fromDate);
    if (toDate && isValidDateStr(toDate)) query = query.lte('payment_date', toDate);

    const { data, error } = await query.limit(500);
    if (error) throw error;

    let payments = data || [];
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

    res.json({ payments, onlinePaymentsEnabled: isRazorpayConfigured });
  } catch (err) {
    next(err);
  }
}

// Owner: record a cash payment (optionally auto-creates/renews membership immediately)
async function recordCashPayment(req, res, next) {
  try {
    const memberId = String(req.body.member_id || '').trim();
    const planId = String(req.body.plan_id || '').trim();
    const paymentDate = req.body.payment_date ? String(req.body.payment_date).trim() : getTodayISO();
    const status = ['completed', 'pending', 'failed'].includes(req.body.status) ? req.body.status : 'completed';
    const notes = String(req.body.notes || '').trim();
    const activateNow = req.body.activate_membership !== false && status === 'completed';

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Please select a valid plan.' });
    if (!isValidDateStr(paymentDate)) return res.status(400).json({ error: 'Payment date must be YYYY-MM-DD.' });

    const { data: plan } = await supabaseAdmin.from('membership_plans').select('*').eq('id', planId).single();
    if (!plan) return res.status(404).json({ error: 'Membership plan not found.' });

    const amount = req.body.amount !== undefined && req.body.amount !== '' ? Number(req.body.amount) : Number(plan.price);
    if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: 'Invalid payment amount.' });

    let membership = null;
    if (activateNow) {
      membership = await activateMembership({
        memberId,
        planId,
        startDate: req.body.start_date || null,
        amountPaid: amount,
        actorId: req.user.id,
        notes: `Paid via cash on ${paymentDate}`
      });
    }

    const receiptNumber = status === 'completed' ? generateReceiptNumber() : null;
    const { data: payment, error } = await supabaseAdmin
      .from('payments')
      .insert({
        member_id: memberId,
        plan_id: planId,
        membership_id: membership ? membership.id : null,
        amount,
        currency: 'INR',
        method: 'cash',
        status,
        payment_date: paymentDate,
        receipt_number: receiptNumber,
        notes,
        recorded_by: req.user.id
      })
      .select('*, profiles!payments_member_id_fkey(full_name, email, member_code), membership_plans(name, duration_months)')
      .single();

    if (error) throw error;

    await logActivity(req.user.id, 'CASH_PAYMENT_RECORDED', 'payment', payment.id, {
      member_id: memberId,
      amount,
      status,
      receipt_number: receiptNumber
    });

    res.status(201).json({
      message: status === 'completed' ? 'Cash payment recorded and membership updated.' : 'Payment recorded.',
      payment,
      membership
    });
  } catch (err) {
    next(err);
  }
}

// Owner: mark a pending payment as completed/failed
async function updatePaymentStatus(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid payment ID.' });

    const status = String(req.body.status || '').toLowerCase();
    if (!['completed', 'failed', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid payment status.' });
    }

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('payments')
      .select('*')
      .eq('id', id)
      .single();
    if (fetchErr || !existing) return res.status(404).json({ error: 'Payment not found.' });

    const updates = {
      status,
      notes: req.body.notes !== undefined ? String(req.body.notes).trim() : existing.notes
    };

    if (status === 'completed' && !existing.receipt_number) {
      updates.receipt_number = generateReceiptNumber();
    }

    // Activate membership if transitioning to completed and no membership is linked yet
    if (status === 'completed' && !existing.membership_id) {
      const membership = await activateMembership({
        memberId: existing.member_id,
        planId: existing.plan_id,
        amountPaid: existing.amount,
        actorId: req.user.id,
        notes: `Activated on payment completion (${updates.receipt_number || existing.receipt_number})`
      });
      updates.membership_id = membership.id;
    }

    const { data, error } = await supabaseAdmin
      .from('payments')
      .update(updates)
      .eq('id', id)
      .select('*, profiles!payments_member_id_fkey(full_name, member_code), membership_plans(name, duration_months)')
      .single();

    if (error) throw error;

    await logActivity(req.user.id, 'PAYMENT_STATUS_UPDATED', 'payment', id, { from: existing.status, to: status });
    res.json({ message: 'Payment status updated.', payment: data });
  } catch (err) {
    next(err);
  }
}

// Member: submit a cash renewal request (creates PENDING payment for owner approval)
async function requestCashPayment(req, res, next) {
  try {
    const planId = String(req.body.plan_id || '').trim();
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Please select a valid membership plan.' });

    const { data: plan, error: planErr } = await supabaseAdmin
      .from('membership_plans')
      .select('*')
      .eq('id', planId)
      .eq('is_active', true)
      .single();

    if (planErr || !plan) return res.status(404).json({ error: 'Selected plan not found or inactive.' });

    const { data: payment, error } = await supabaseAdmin
      .from('payments')
      .insert({
        member_id: req.user.id,
        plan_id: plan.id,
        amount: plan.price,
        currency: 'INR',
        method: 'cash',
        status: 'pending',
        payment_date: getTodayISO(),
        notes: String(req.body.notes || 'Cash renewal requested by member — pay at front desk').trim().slice(0, 300)
      })
      .select('*, membership_plans(name, duration_months)')
      .single();

    if (error) throw error;

    res.status(201).json({
      message: 'Cash renewal request created! Please pay at the gym front desk so the owner can confirm it.',
      payment
    });
  } catch (err) {
    next(err);
  }
}

// Member: create Razorpay order for online payment
async function createRazorpayOrder(req, res, next) {
  try {
    if (!isRazorpayConfigured) {
      return res.status(503).json({
        error: 'Online payments (Razorpay) are not configured yet. Please use the Cash option at the front desk.'
      });
    }

    const planId = String(req.body.plan_id || '').trim();
    if (!isValidUUID(planId)) return res.status(400).json({ error: 'Please select a valid membership plan.' });

    const { data: plan, error: planErr } = await supabaseAdmin
      .from('membership_plans')
      .select('*')
      .eq('id', planId)
      .eq('is_active', true)
      .single();

    if (planErr || !plan) return res.status(404).json({ error: 'Selected plan not found or inactive.' });

    const amountPaise = Math.round(Number(plan.price) * 100);
    if (amountPaise < 100) {
      return res.status(400).json({ error: 'Plan price must be at least ₹1.00 for online payment.' });
    }

    const razorpay = getRazorpayClient();
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `gym_${Date.now()}`,
      notes: {
        member_id: req.user.id,
        plan_id: plan.id,
        plan_name: plan.name
      }
    });

    const { data: payment, error } = await supabaseAdmin
      .from('payments')
      .insert({
        member_id: req.user.id,
        plan_id: plan.id,
        amount: plan.price,
        currency: 'INR',
        method: 'online',
        status: 'pending',
        payment_date: getTodayISO(),
        razorpay_order_id: order.id,
        notes: `Razorpay order created for ${plan.name}`
      })
      .select('*')
      .single();

    if (error) throw error;

    res.status(201).json({
      keyId: process.env.RAZORPAY_KEY_ID,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency
      },
      paymentId: payment.id,
      plan: { id: plan.id, name: plan.name, duration_months: plan.duration_months, price: plan.price },
      member: {
        name: req.profile.full_name,
        email: req.profile.email,
        phone: req.profile.phone
      }
    });
  } catch (err) {
    next(err);
  }
}

// Verify Razorpay checkout signature on backend & activate membership atomically
async function verifyRazorpayPayment(req, res, next) {
  try {
    if (!isRazorpayConfigured) {
      return res.status(503).json({ error: 'Razorpay is not configured on the server.' });
    }

    const orderId = String(req.body.razorpay_order_id || '').trim();
    const paymentId = String(req.body.razorpay_payment_id || '').trim();
    const signature = String(req.body.razorpay_signature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ error: 'Missing Razorpay payment verification details.' });
    }

    const { data: payment, error: findErr } = await supabaseAdmin
      .from('payments')
      .select('*')
      .eq('razorpay_order_id', orderId)
      .eq('member_id', req.user.id)
      .single();

    if (findErr || !payment) {
      return res.status(404).json({ error: 'Payment order not found for your account.' });
    }

    // Idempotent check
    if (payment.status === 'completed') {
      return res.json({ message: 'Payment already verified.', payment });
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    if (!safeEqual(expectedSignature, signature)) {
      await supabaseAdmin
        .from('payments')
        .update({ status: 'failed', notes: 'Signature verification failed' })
        .eq('id', payment.id);
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    const receiptNumber = generateReceiptNumber();
    const membership = await activateMembership({
      memberId: payment.member_id,
      planId: payment.plan_id,
      amountPaid: payment.amount,
      actorId: req.user.id,
      notes: `Online payment (${paymentId})`
    });

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('payments')
      .update({
        status: 'completed',
        payment_date: getTodayISO(),
        receipt_number: receiptNumber,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        membership_id: membership.id,
        notes: 'Verified Razorpay online payment'
      })
      .eq('id', payment.id)
      .select('*, membership_plans(name, duration_months)')
      .single();

    if (updErr) throw updErr;

    await logActivity(req.user.id, 'ONLINE_PAYMENT_VERIFIED', 'payment', updated.id, {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      amount: updated.amount
    });

    res.json({
      message: 'Payment verified and membership renewed!',
      payment: updated,
      membership
    });
  } catch (err) {
    next(err);
  }
}

// Razorpay server-to-server webhook (raw body parsed in server.js)
async function razorpayWebhook(req, res) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ error: 'Webhook secret not configured.' });
    }

    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

    if (!safeEqual(expected, signature)) {
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    const event = JSON.parse(rawBody.toString('utf8'));
    if (event.event === 'payment.captured') {
      const entity = event.payload?.payment?.entity;
      if (entity?.order_id && entity?.id) {
        const { data: payment } = await supabaseAdmin
          .from('payments')
          .select('*')
          .eq('razorpay_order_id', entity.order_id)
          .single();

        if (payment && payment.status !== 'completed') {
          const receiptNumber = generateReceiptNumber();
          const membership = await activateMembership({
            memberId: payment.member_id,
            planId: payment.plan_id,
            amountPaid: payment.amount,
            actorId: null,
            notes: `Online payment webhook (${entity.id})`
          });

          await supabaseAdmin
            .from('payments')
            .update({
              status: 'completed',
              payment_date: getTodayISO(),
              receipt_number: receiptNumber,
              razorpay_payment_id: entity.id,
              membership_id: membership.id,
              notes: 'Confirmed via Razorpay webhook'
            })
            .eq('id', payment.id);
        }
      }
    } else if (event.event === 'payment.failed') {
      const entity = event.payload?.payment?.entity;
      if (entity?.order_id) {
        await supabaseAdmin
          .from('payments')
          .update({ status: 'failed', notes: entity.error_description || 'Razorpay payment failed' })
          .eq('razorpay_order_id', entity.order_id)
          .eq('status', 'pending');
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Razorpay webhook error:', err.message);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
}

// Fetch receipt (members can only view their OWN; owner can view ANY)
async function getReceipt(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid payment ID.' });

    const [payRes, gymRes] = await Promise.all([
      supabaseAdmin
        .from('payments')
        .select('*, profiles!payments_member_id_fkey(id, full_name, email, phone, member_code, address), membership_plans(name, duration_months), memberships(start_date, expiry_date)')
        .eq('id', id)
        .single(),
      supabaseAdmin
        .from('gym_settings')
        .select('gym_name, address, phone, email, logo_url')
        .eq('singleton_key', 1)
        .single()
    ]);

    if (payRes.error || !payRes.data) return res.status(404).json({ error: 'Payment not found.' });
    const payment = payRes.data;

    if (!['owner', 'admin'].includes(req.profile.role) && payment.member_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only view your own payment receipts.' });
    }

    res.json({
      receipt: {
        receipt_number: payment.receipt_number || `PENDING-${payment.id.slice(0, 8).toUpperCase()}`,
        status: payment.status,
        method: payment.method,
        amount: payment.amount,
        currency: payment.currency,
        payment_date: payment.payment_date,
        razorpay_payment_id: payment.razorpay_payment_id,
        razorpay_order_id: payment.razorpay_order_id,
        notes: payment.notes,
        gym: gymRes.data || {},
        member: payment.profiles || {},
        plan: payment.membership_plans || {},
        membership: payment.memberships || null
      }
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPayments,
  recordCashPayment,
  updatePaymentStatus,
  requestCashPayment,
  createRazorpayOrder,
  verifyRazorpayPayment,
  razorpayWebhook,
  getReceipt
};
