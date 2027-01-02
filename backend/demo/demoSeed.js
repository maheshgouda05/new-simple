const crypto = require('crypto');
const { getTodayISO, addMonthsISO, hashApiKey } = require('../config/supabase');

// Fixed deterministic UUID generator helper for clean, repeatable demo records
function demoUuid(prefix, index) {
  const hex = crypto
    .createHash('sha256')
    .update(`sgm-demo:${prefix}:${index}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function shiftDaysISO(baseDateStr, deltaDays) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function shiftMonthsDateISO(baseDateStr, deltaMonths, dayOfMonth = 10) {
  const [y, m] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(dayOfMonth, maxDay));
  return dt.toISOString().slice(0, 10);
}

function istTimestamp(dateStr, hour, minute) {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:${mm}:00+05:30`).toISOString();
}

function createDemoSeedData() {
  const today = getTodayISO();

  // 1. Demo Gym Settings (clearly labeled DEMO, zero real contacts)
  const settings = {
    id: demoUuid('settings', 1),
    singleton_key: 1,
    gym_name: 'IronPeak Fitness (DEMO)',
    tagline: 'Sample Gym Showcase — Train Hard, Track Smarter.',
    about_text:
      'DEMO DATA: This showcase gym demonstrates how owners manage members, membership plans, attendance, cash/online payment tracking, reports, announcements, and biometric scanner mappings from one simple dashboard.',
    logo_url: 'assets/logo.svg',
    hero_image_url:
      'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80',
    phone: '+91 98000 00000',
    email: 'demo.contact@ironpeakdemo.example',
    address: '2nd Floor, Demo Plaza, 100 Feet Road, Bengaluru 560038 (Sample Address)',
    maps_url: 'https://maps.google.com/?q=Bengaluru',
    opening_hours: '05:30',
    closing_hours: '22:00',
    timings_note: 'Mon–Sat: 5:30 AM – 10:00 PM | Sun: 7:00 AM – 12:00 PM',
    facilities: [
      'Olympic Barbells & Power Racks',
      'Dumbbell Zone (up to 45 kg)',
      'Treadmills, Bikes & Rowing Machines',
      'Cable Crossovers & Strength Machines',
      'Functional Turf & Kettlebell Area',
      'Clean Locker Rooms & Showers'
    ],
    trainers: [
      {
        name: 'Arjun Mehta (Demo)',
        specialty: 'Strength & Conditioning',
        experience: '8 years',
        bio: 'Specializes in barbell progression, injury-free lifting mechanics, and strength programming.',
        photo_url:
          'https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&w=600&q=80'
      },
      {
        name: 'Priya Nair (Demo)',
        specialty: 'Fat Loss & Functional Fitness',
        experience: '6 years',
        bio: 'Designs sustainable conditioning routines combining mobility, nutrition habits, and HIIT.',
        photo_url:
          'https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=600&q=80'
      },
      {
        name: 'Rohan Kulkarni (Demo)',
        specialty: 'Bodybuilding & Hypertrophy',
        experience: '7 years',
        bio: 'Focuses on progressive overload, mind-muscle connection, and balanced physique coaching.',
        photo_url:
          'https://images.unsplash.com/photo-1567013127542-490d757e51fc?auto=format&fit=crop&w=600&q=80'
      }
    ],
    membership_info:
      'DEMO NOTE: All plans include full floor, cardio, and locker access. Real payment transactions are disabled in this demo environment.',
    updated_at: istTimestamp(today, 9, 0)
  };

  // 2. Membership Plans (4 active + 1 inactive unused plan for testing deletion)
  const plans = [
    {
      id: demoUuid('plan', 1),
      name: 'Monthly Starter',
      duration_months: 1,
      price: 1500,
      description: 'Flexible month-to-month access for beginners and short-term trainees.',
      features: ['Full gym & cardio access', 'Locker room access', 'Basic onboarding session'],
      is_active: true,
      created_at: istTimestamp(shiftDaysISO(today, -240), 10, 0)
    },
    {
      id: demoUuid('plan', 2),
      name: 'Quarterly Fit',
      duration_months: 3,
      price: 4000,
      description: 'Save ₹500 vs monthly billing — ideal for building a consistent routine.',
      features: ['Full gym & cardio access', 'Locker room access', '1 body composition check', 'Starter workout split'],
      is_active: true,
      created_at: istTimestamp(shiftDaysISO(today, -240), 10, 10)
    },
    {
      id: demoUuid('plan', 3),
      name: 'Half-Yearly Strong',
      duration_months: 6,
      price: 7500,
      description: 'Six months of uninterrupted training at strong value.',
      features: ['Full gym & cardio access', 'Quarterly progress review', 'Custom workout guidance', 'Diet tip sheet'],
      is_active: true,
      created_at: istTimestamp(shiftDaysISO(today, -240), 10, 20)
    },
    {
      id: demoUuid('plan', 4),
      name: 'Annual Elite',
      duration_months: 12,
      price: 14000,
      description: 'Best value plan with lowest effective monthly fee all year.',
      features: ['Full gym & cardio access', 'Monthly progress check-ins', 'Priority coach slots', 'Free guest pass (2/yr)'],
      is_active: true,
      created_at: istTimestamp(shiftDaysISO(today, -240), 10, 30)
    },
    {
      id: demoUuid('plan', 5),
      name: 'Weekend Cardio Pass (Unused)',
      duration_months: 1,
      price: 900,
      description: 'Sample inactive/unused plan — safe to test Edit or Delete in Demo Mode.',
      features: ['Saturday & Sunday cardio floor access', 'Locker room access'],
      is_active: false,
      created_at: istTimestamp(shiftDaysISO(today, -60), 12, 0)
    }
  ];

  const planByIndex = (i) => plans[i];

  // 3. 26 realistic sample members (completely synthetic .example emails & dummy phone numbers)
  const memberSpecs = [
    // 16 active (indices 0..15; indices 13, 14, 15 expiring within 7 days!)
    { name: 'Aarav Sharma', gender: 'Male', dob: '1995-04-12', planIdx: 3, joinedAgo: 185, status: 'active', startAgo: 180, method: 'online', note: 'Morning lifter, prefers squat rack' },
    { name: 'Diya Patel', gender: 'Female', dob: '1998-08-23', planIdx: 2, joinedAgo: 120, status: 'active', startAgo: 70, method: 'online', note: 'Focus: functional training & mobility' },
    { name: 'Kabir Verma', gender: 'Male', dob: '1992-11-05', planIdx: 1, joinedAgo: 95, status: 'active', startAgo: 25, method: 'cash', note: 'Renewed on time at front desk' },
    { name: 'Ananya Reddy', gender: 'Female', dob: '1997-01-19', planIdx: 2, joinedAgo: 150, status: 'active', startAgo: 40, method: 'online', note: 'Trains with Priya 2x/week' },
    { name: 'Vihaan Joshi', gender: 'Male', dob: '1990-06-30', planIdx: 3, joinedAgo: 220, status: 'active', startAgo: 210, method: 'online', note: 'Annual member — consistent attendance' },
    { name: 'Meera Iyer', gender: 'Female', dob: '1994-09-14', planIdx: 1, joinedAgo: 110, status: 'active', startAgo: 18, method: 'cash', note: 'Evening batch' },
    { name: 'Riya Kapoor', gender: 'Female', dob: '1999-12-03', planIdx: 0, joinedAgo: 55, status: 'active', startAgo: 10, method: 'online', note: 'New to strength training' },
    { name: 'Siddharth Rao', gender: 'Male', dob: '1993-02-28', planIdx: 2, joinedAgo: 175, status: 'active', startAgo: 52, method: 'cash', note: 'Targets half-marathon conditioning' },
    { name: 'Neha Deshmukh', gender: 'Female', dob: '1996-07-08', planIdx: 1, joinedAgo: 88, status: 'active', startAgo: 32, method: 'online', note: 'Corporate wellness signup' },
    { name: 'Aditya Kulkarni', gender: 'Male', dob: '1991-03-17', planIdx: 3, joinedAgo: 165, status: 'active', startAgo: 95, method: 'online', note: 'Powerlifting enthusiast' },
    { name: 'Kavya Menon', gender: 'Female', dob: '2000-05-21', planIdx: 0, joinedAgo: 45, status: 'active', startAgo: 6, method: 'cash', note: 'Student morning slot' },
    { name: 'Pranav Gupta', gender: 'Male', dob: '1994-10-09', planIdx: 2, joinedAgo: 140, status: 'active', startAgo: 60, method: 'online', note: 'Prefers evening 7 PM slot' },
    { name: 'Ishita Bhat', gender: 'Female', dob: '1997-03-27', planIdx: 1, joinedAgo: 78, status: 'active', startAgo: 20, method: 'cash', note: 'Referral from Diya Patel' },
    // Expiring within 7 days!
    { name: 'Devansh Malhotra', gender: 'Male', dob: '1996-01-11', planIdx: 0, joinedAgo: 60, status: 'expiring', expiresIn: 2, method: 'cash', note: 'Reminder sent for renewal' },
    { name: 'Tanvi Bansal', gender: 'Female', dob: '1995-11-29', planIdx: 1, joinedAgo: 100, status: 'expiring', expiresIn: 5, method: 'online', note: 'Interested in upgrading to Half-Yearly' },
    { name: 'Arjun Shetty', gender: 'Male', dob: '1989-08-15', planIdx: 0, joinedAgo: 35, status: 'expiring', expiresIn: 6, method: 'cash', note: 'Travels occasionally for work' },
    // 5 Expired
    { name: 'Sneha Chatterjee', gender: 'Female', dob: '1993-06-04', planIdx: 1, joinedAgo: 160, status: 'expired', expiredAgo: 18, method: 'online', note: 'Follow up call scheduled' },
    { name: 'Karan Thakur', gender: 'Male', dob: '1991-09-22', planIdx: 0, joinedAgo: 85, status: 'expired', expiredAgo: 12, method: 'cash', note: 'Out of town last 2 weeks' },
    { name: 'Pooja Sawant', gender: 'Female', dob: '1998-02-14', planIdx: 1, joinedAgo: 145, status: 'expired', expiredAgo: 27, method: 'online', note: 'Pause requested due to exams' },
    { name: 'Vikram Nair', gender: 'Male', dob: '1988-12-10', planIdx: 2, joinedAgo: 240, status: 'expired', expiredAgo: 35, method: 'cash', note: 'Long-term former member' },
    { name: 'Shruti Hegde', gender: 'Female', dob: '1995-07-19', planIdx: 0, joinedAgo: 68, status: 'expired', expiredAgo: 8, method: 'cash', note: 'Will renew next Monday' },
    // 3 Pending (awaiting payment verification / cash desk confirmation!)
    { name: 'Nikhil Jain', gender: 'Male', dob: '1997-10-02', planIdx: 1, joinedAgo: 7, status: 'pending', method: 'cash', note: 'Cash renewal request awaiting confirmation' },
    { name: 'Aishwarya Pillai', gender: 'Female', dob: '1996-04-28', planIdx: 2, joinedAgo: 4, status: 'pending', method: 'cash', note: 'Signed up online — pay at front desk' },
    { name: 'Harshvardhan Das', gender: 'Male', dob: '1993-12-16', planIdx: 0, joinedAgo: 2, status: 'pending', method: 'online', note: 'Pending payment verification (demo)' },
    // 1 No plan assigned yet
    { name: 'Sanya Mirza-Demo', gender: 'Female', dob: '2001-03-08', planIdx: null, joinedAgo: 1, status: 'none', method: null, note: 'Trial walk-in completed yesterday' },
    // 1 Deactivated sample account
    { name: 'Rahul Saxena', gender: 'Male', dob: '1990-05-05', planIdx: 0, joinedAgo: 130, status: 'inactive', expiredAgo: 45, method: 'cash', note: 'Relocated to another city (account deactivated)' }
  ];

  const members = [];
  const memberships = [];
  const payments = [];
  const attendance = [];
  let msSeq = 1;
  let paySeq = 1;
  let attSeq = 1;

  for (let i = 0; i < memberSpecs.length; i++) {
    const spec = memberSpecs[i];
    const memberId = demoUuid('member', i + 1);
    const code = `DEMO-${2026}-${String(101 + i).padStart(4, '0')}`;
    const emailLocal = spec.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    const joinedDate = shiftDaysISO(today, -spec.joinedAgo);

    members.push({
      id: memberId,
      email: `${emailLocal}.${i + 1}@demo.example`,
      full_name: spec.name,
      phone: `+91 98000 ${String(10100 + i).padStart(5, '0')}`,
      role: 'member',
      member_code: code,
      gender: spec.gender,
      date_of_birth: spec.dob,
      address: `${12 + i} Sample Cross, Demo Nagar, Bengaluru`,
      emergency_contact: `Family Contact (+91 97000 ${String(20100 + i).padStart(5, '0')})`,
      notes: `[DEMO] ${spec.note}`,
      is_active: spec.status !== 'inactive',
      created_at: istTimestamp(joinedDate, 10 + (i % 7), (i * 11) % 60)
    });

    if (spec.planIdx === null) continue;
    const plan = planByIndex(spec.planIdx);

    if (spec.status === 'active') {
      const startDate = shiftDaysISO(today, -spec.startAgo);
      const expiryDate = addMonthsISO(startDate, plan.duration_months);
      const msId = demoUuid('ms', msSeq++);

      // Add a historical prior membership for some long-standing members
      if (i % 3 === 0 && spec.joinedAgo > spec.startAgo + 35) {
        const oldPlan = planByIndex(0);
        const oldStart = shiftDaysISO(startDate, -35);
        const oldExpiry = addMonthsISO(oldStart, oldPlan.duration_months);
        const oldMsId = demoUuid('ms', msSeq++);
        memberships.push({
          id: oldMsId,
          member_id: memberId,
          plan_id: oldPlan.id,
          start_date: oldStart,
          expiry_date: oldExpiry,
          status: 'expired',
          amount_paid: oldPlan.price,
          notes: '[DEMO] Previous starter plan',
          created_by: demoUuid('owner', 1),
          created_at: istTimestamp(oldStart, 11, 15)
        });
        payments.push({
          id: demoUuid('pay', paySeq++),
          member_id: memberId,
          plan_id: oldPlan.id,
          membership_id: oldMsId,
          amount: oldPlan.price,
          currency: 'INR',
          method: 'cash',
          status: 'completed',
          payment_date: oldStart,
          receipt_number: `DEMO-RCP-2026-${String(paySeq).padStart(4, '0')}`,
          razorpay_order_id: null,
          razorpay_payment_id: null,
          notes: '[DEMO] Starter plan cash receipt',
          created_at: istTimestamp(oldStart, 11, 20)
        });
      }

      memberships.push({
        id: msId,
        member_id: memberId,
        plan_id: plan.id,
        start_date: startDate,
        expiry_date: expiryDate,
        status: 'active',
        amount_paid: plan.price,
        notes: '[DEMO] Active membership',
        created_by: demoUuid('owner', 1),
        created_at: istTimestamp(startDate, 9 + (i % 8), 30)
      });

      payments.push({
        id: demoUuid('pay', paySeq++),
        member_id: memberId,
        plan_id: plan.id,
        membership_id: msId,
        amount: plan.price,
        currency: 'INR',
        method: spec.method,
        status: 'completed',
        payment_date: startDate,
        receipt_number: `DEMO-RCP-2026-${String(paySeq).padStart(4, '0')}`,
        razorpay_order_id: spec.method === 'online' ? `order_demo_${1000 + paySeq}` : null,
        razorpay_payment_id: spec.method === 'online' ? `pay_demo_${2000 + paySeq}` : null,
        notes: spec.method === 'online' ? '[DEMO] Simulated online payment' : '[DEMO] Front desk cash payment',
        created_at: istTimestamp(startDate, 9 + (i % 8), 35)
      });
    } else if (spec.status === 'expiring') {
      const expiryDate = shiftDaysISO(today, spec.expiresIn);
      const startDate = shiftDaysISO(expiryDate, -plan.duration_months * 30 + 1);
      const msId = demoUuid('ms', msSeq++);
      memberships.push({
        id: msId,
        member_id: memberId,
        plan_id: plan.id,
        start_date: startDate,
        expiry_date: expiryDate,
        status: 'active',
        amount_paid: plan.price,
        notes: `[DEMO] Expiring in ${spec.expiresIn} day(s)`,
        created_by: demoUuid('owner', 1),
        created_at: istTimestamp(startDate, 10, 0)
      });
      payments.push({
        id: demoUuid('pay', paySeq++),
        member_id: memberId,
        plan_id: plan.id,
        membership_id: msId,
        amount: plan.price,
        currency: 'INR',
        method: spec.method,
        status: 'completed',
        payment_date: startDate,
        receipt_number: `DEMO-RCP-2026-${String(paySeq).padStart(4, '0')}`,
        razorpay_order_id: spec.method === 'online' ? `order_demo_${1000 + paySeq}` : null,
        razorpay_payment_id: spec.method === 'online' ? `pay_demo_${2000 + paySeq}` : null,
        notes: '[DEMO] Completed plan payment',
        created_at: istTimestamp(startDate, 10, 5)
      });
    } else if (spec.status === 'expired' || spec.status === 'inactive') {
      const expiryDate = shiftDaysISO(today, -spec.expiredAgo);
      const startDate = shiftDaysISO(expiryDate, -plan.duration_months * 30 + 1);
      const msId = demoUuid('ms', msSeq++);
      memberships.push({
        id: msId,
        member_id: memberId,
        plan_id: plan.id,
        start_date: startDate,
        expiry_date: expiryDate,
        status: 'expired',
        amount_paid: plan.price,
        notes: '[DEMO] Expired membership',
        created_by: demoUuid('owner', 1),
        created_at: istTimestamp(startDate, 17, 0)
      });
      payments.push({
        id: demoUuid('pay', paySeq++),
        member_id: memberId,
        plan_id: plan.id,
        membership_id: msId,
        amount: plan.price,
        currency: 'INR',
        method: spec.method,
        status: 'completed',
        payment_date: startDate,
        receipt_number: `DEMO-RCP-2026-${String(paySeq).padStart(4, '0')}`,
        razorpay_order_id: spec.method === 'online' ? `order_demo_${1000 + paySeq}` : null,
        razorpay_payment_id: spec.method === 'online' ? `pay_demo_${2000 + paySeq}` : null,
        notes: '[DEMO] Prior cycle payment',
        created_at: istTimestamp(startDate, 17, 10)
      });
    } else if (spec.status === 'pending') {
      // Pending cash/online request awaiting owner approval — no active membership yet!
      const reqDate = shiftDaysISO(today, -Math.min(spec.joinedAgo, 3));
      payments.push({
        id: demoUuid('pay', paySeq++),
        member_id: memberId,
        plan_id: plan.id,
        membership_id: null,
        amount: plan.price,
        currency: 'INR',
        method: spec.method,
        status: 'pending',
        payment_date: reqDate,
        receipt_number: null,
        razorpay_order_id: spec.method === 'online' ? `order_demo_pend_${paySeq}` : null,
        razorpay_payment_id: null,
        notes: `[DEMO] ${spec.note}`,
        created_at: istTimestamp(reqDate, 12, 30)
      });
    }
  }

  // Add one extra pending renewal for an expiring member so pending count = 4
  payments.push({
    id: demoUuid('pay', paySeq++),
    member_id: members[13].id,
    plan_id: plans[1].id,
    membership_id: null,
    amount: plans[1].price,
    currency: 'INR',
    method: 'cash',
    status: 'pending',
    payment_date: shiftDaysISO(today, -1),
    receipt_number: null,
    razorpay_order_id: null,
    razorpay_payment_id: null,
    notes: '[DEMO] Cash renewal request for Quarterly Fit',
    created_at: istTimestamp(shiftDaysISO(today, -1), 18, 20)
  });

  // Add 2 failed simulated payment records
  payments.push(
    {
      id: demoUuid('pay', paySeq++),
      member_id: members[16].id,
      plan_id: plans[0].id,
      membership_id: null,
      amount: plans[0].price,
      currency: 'INR',
      method: 'online',
      status: 'failed',
      payment_date: shiftDaysISO(today, -10),
      receipt_number: null,
      razorpay_order_id: `order_demo_fail_1`,
      razorpay_payment_id: null,
      notes: '[DEMO] Simulated bank timeout (no charge)',
      created_at: istTimestamp(shiftDaysISO(today, -10), 15, 10)
    },
    {
      id: demoUuid('pay', paySeq++),
      member_id: members[17].id,
      plan_id: plans[1].id,
      membership_id: null,
      amount: plans[1].price,
      currency: 'INR',
      method: 'online',
      status: 'failed',
      payment_date: shiftDaysISO(today, -4),
      receipt_number: null,
      razorpay_order_id: `order_demo_fail_2`,
      razorpay_payment_id: null,
      notes: '[DEMO] Cancelled checkout attempt',
      created_at: istTimestamp(shiftDaysISO(today, -4), 19, 45)
    }
  );

  // Add rich historical completed payments across the previous 5 months so the 6-month revenue chart looks realistic
  const historicalMonths = [
    { delta: -5, counts: [1, 1, 1, 0, 2, 1] },
    { delta: -4, counts: [1, 2, 1, 1, 1, 1] },
    { delta: -3, counts: [2, 1, 1, 1, 1, 2] },
    { delta: -2, counts: [1, 2, 2, 1, 2, 1] },
    { delta: -1, counts: [2, 2, 1, 1, 2, 2] }
  ];
  for (const hm of historicalMonths) {
    hm.counts.forEach((planChoice, slot) => {
      const m = members[(slot * 3 + Math.abs(hm.delta)) % 16];
      const plan = plans[planChoice % 4];
      const pDate = shiftMonthsDateISO(today, hm.delta, 4 + slot * 4);
      const method = slot % 2 === 0 ? 'online' : 'cash';
      payments.push({
        id: demoUuid('pay', paySeq++),
        member_id: m.id,
        plan_id: plan.id,
        membership_id: null,
        amount: plan.price,
        currency: 'INR',
        method,
        status: 'completed',
        payment_date: pDate,
        receipt_number: `DEMO-RCP-HIST-${String(paySeq).padStart(4, '0')}`,
        razorpay_order_id: method === 'online' ? `order_demo_hist_${paySeq}` : null,
        razorpay_payment_id: method === 'online' ? `pay_demo_hist_${paySeq}` : null,
        notes: '[DEMO] Historical sample revenue entry',
        created_at: istTimestamp(pDate, 10 + (slot % 7), 15)
      });
    });
  }

  // Ensure current month also has strong completed revenue entries (cash + online)
  const currentMonthStart = `${today.slice(0, 7)}-01`;
  const curMonthSamples = [
    { memberIdx: 0, planIdx: 2, method: 'online', dayOffset: 0 },
    { memberIdx: 2, planIdx: 1, method: 'cash', dayOffset: 0 },
    { memberIdx: 4, planIdx: 1, method: 'online', dayOffset: 1 },
    { memberIdx: 7, planIdx: 0, method: 'cash', dayOffset: 1 }
  ];
  for (const cms of curMonthSamples) {
    const pDate = shiftDaysISO(currentMonthStart, cms.dayOffset);
    if (pDate > today) continue;
    const plan = plans[cms.planIdx];
    payments.push({
      id: demoUuid('pay', paySeq++),
      member_id: members[cms.memberIdx].id,
      plan_id: plan.id,
      membership_id: null,
      amount: plan.price,
      currency: 'INR',
      method: cms.method,
      status: 'completed',
      payment_date: pDate,
      receipt_number: `DEMO-RCP-2026-${String(paySeq).padStart(4, '0')}`,
      razorpay_order_id: cms.method === 'online' ? `order_demo_cur_${paySeq}` : null,
      razorpay_payment_id: cms.method === 'online' ? `pay_demo_cur_${paySeq}` : null,
      notes: '[DEMO] Sample current-month collection',
      created_at: istTimestamp(pDate, 11, 10)
    });
  }

  // 4. Fingerprint Devices (fake demo hashes only — never valid against production)
  const devices = [
    {
      id: demoUuid('device', 1),
      device_name: 'Front Gate Scanner (DEMO)',
      device_code: 'DEMO-GATE-01',
      manufacturer: 'ZKTeco',
      model: 'K40 Pro (Simulated)',
      location: 'Main Entrance',
      api_key_hash: hashApiKey('demo-only-never-used-in-prod-1'),
      status: 'active',
      last_seen_at: istTimestamp(today, 9, 42),
      created_at: istTimestamp(shiftDaysISO(today, -120), 10, 0)
    },
    {
      id: demoUuid('device', 2),
      device_name: 'Reception Backup Scanner (DEMO)',
      device_code: 'DEMO-DESK-02',
      manufacturer: 'eSSL',
      model: 'X990 (Simulated)',
      location: 'Front Desk',
      api_key_hash: hashApiKey('demo-only-never-used-in-prod-2'),
      status: 'not_configured',
      last_seen_at: null,
      created_at: istTimestamp(shiftDaysISO(today, -14), 14, 0)
    }
  ];

  // 8 Fingerprint enrollments mapped to DEMO-GATE-01
  const fingerprint_enrollments = [0, 1, 2, 3, 4, 5, 7, 9].map((mIdx, idx) => ({
    id: demoUuid('enroll', idx + 1),
    member_id: members[mIdx].id,
    device_id: devices[0].id,
    device_user_id: String(101 + idx),
    status: idx === 7 ? 'pending' : 'enrolled',
    enrolled_at: idx === 7 ? null : istTimestamp(shiftDaysISO(today, -60 + idx * 5), 11, 0),
    notes: idx % 2 === 0 ? 'Right index finger (DEMO)' : 'Right thumb (DEMO)',
    created_at: istTimestamp(shiftDaysISO(today, -60 + idx * 5), 11, 0)
  }));

  // 5. Realistic attendance records across last 21 days (including today!)
  const deviceMemberSet = new Set([0, 1, 2, 3, 4, 5, 7]);
  for (let dayBack = 20; dayBack >= 0; dayBack--) {
    const attDate = shiftDaysISO(today, -dayBack);
    const dt = new Date(`${attDate}T00:00:00Z`);
    const isSunday = dt.getUTCDay() === 0;
    // Lower count on Sundays, steady realistic traffic Mon–Sat
    const activePool = members.slice(0, 16);
    for (let mIdx = 0; mIdx < activePool.length; mIdx++) {
      const hash = (dayBack * 17 + mIdx * 13) % 10;
      const threshold = isSunday ? 3 : 6;
      if (hash >= threshold) continue;
      // Guarantee at least 9 check-ins today so the dashboard looks lively
      const checkInHour = (mIdx % 2 === 0 ? 6 : 17) + (hash % 3);
      const checkInMin = (mIdx * 9 + dayBack * 7) % 60;
      const hasCheckOut = dayBack > 0 || checkInHour < 9;
      const source = deviceMemberSet.has(mIdx) ? 'device' : 'manual';
      attendance.push({
        id: demoUuid('att', attSeq++),
        member_id: activePool[mIdx].id,
        attendance_date: attDate,
        check_in_at: istTimestamp(attDate, checkInHour, checkInMin),
        check_out_at: hasCheckOut ? istTimestamp(attDate, checkInHour + 1, (checkInMin + 15) % 60) : null,
        source,
        device_id: source === 'device' ? devices[0].id : null,
        recorded_by: source === 'manual' ? demoUuid('owner', 1) : null,
        notes: source === 'device' ? 'Scanned via DEMO-GATE-01' : (mIdx % 3 === 0 ? 'Morning strength session' : '')
      });
    }
  }

  // Ensure today specifically has >= 9 entries even if Sunday
  const todayAttMembers = new Set(attendance.filter((a) => a.attendance_date === today).map((a) => a.member_id));
  for (let mIdx = 0; mIdx < 16 && todayAttMembers.size < 9; mIdx++) {
    if (todayAttMembers.has(members[mIdx].id)) continue;
    const source = deviceMemberSet.has(mIdx) ? 'device' : 'manual';
    attendance.push({
      id: demoUuid('att', attSeq++),
      member_id: members[mIdx].id,
      attendance_date: today,
      check_in_at: istTimestamp(today, 6 + (mIdx % 3), (mIdx * 7) % 55),
      check_out_at: mIdx % 2 === 0 ? istTimestamp(today, 7 + (mIdx % 3), (mIdx * 7 + 10) % 55) : null,
      source,
      device_id: source === 'device' ? devices[0].id : null,
      recorded_by: source === 'manual' ? demoUuid('owner', 1) : null,
      notes: source === 'device' ? 'Scanned via DEMO-GATE-01' : 'Walk-in check-in'
    });
    todayAttMembers.add(members[mIdx].id);
  }

  // 6. Announcements (4 realistic announcements)
  const announcements = [
    {
      id: demoUuid('ann', 1),
      title: 'Welcome to the Demo Showcase',
      body: 'Feel free to explore members, plans, attendance, cash payments, reports, gym settings, and fingerprint devices. Everything runs in an isolated sandbox and resets anytime with one click.',
      is_published: true,
      created_by: demoUuid('owner', 1),
      created_at: istTimestamp(today, 8, 30)
    },
    {
      id: demoUuid('ann', 2),
      title: 'New Competition Squat Rack Installed',
      body: 'Our free-weight area now features an additional Olympic power rack and calibrated bumper plates. Please re-rack weights after your sets!',
      is_published: true,
      created_by: demoUuid('owner', 1),
      created_at: istTimestamp(shiftDaysISO(today, -3), 11, 15)
    },
    {
      id: demoUuid('ann', 3),
      title: 'Sunday Timing Update',
      body: 'The gym remains open every Sunday from 7:00 AM to 12:00 PM for strength, cardio, and mobility sessions.',
      is_published: true,
      created_by: demoUuid('owner', 1),
      created_at: istTimestamp(shiftDaysISO(today, -9), 14, 0)
    },
    {
      id: demoUuid('ann', 4),
      title: '30-Day Consistency Challenge Starts Next Monday',
      body: 'Check in at least 20 days this month via front-desk or fingerprint scanner to win a complimentary personal training session.',
      is_published: true,
      created_by: demoUuid('owner', 1),
      created_at: istTimestamp(shiftDaysISO(today, -15), 9, 45)
    }
  ];

  // 7. Recent Activity Logs
  const activity_logs = [
    {
      id: demoUuid('log', 1),
      actor_id: demoUuid('owner', 1),
      action: 'DEMO_SESSION_READY',
      entity_type: 'system',
      entity_id: null,
      details: { mode: 'isolated_sandbox' },
      created_at: istTimestamp(today, 8, 30)
    },
    {
      id: demoUuid('log', 2),
      actor_id: demoUuid('owner', 1),
      action: 'CASH_PAYMENT_RECORDED',
      entity_type: 'payment',
      entity_id: payments[0].id,
      details: { amount: 1500, demo: true },
      created_at: istTimestamp(shiftDaysISO(today, -1), 18, 25)
    },
    {
      id: demoUuid('log', 3),
      actor_id: demoUuid('owner', 1),
      action: 'ATTENDANCE_MARKED',
      entity_type: 'attendance',
      entity_id: attendance[attendance.length - 1].id,
      details: { source: 'device', demo: true },
      created_at: istTimestamp(today, 7, 10)
    },
    {
      id: demoUuid('log', 4),
      actor_id: demoUuid('owner', 1),
      action: 'ANNOUNCEMENT_CREATED',
      entity_type: 'announcement',
      entity_id: announcements[1].id,
      details: { title: announcements[1].title },
      created_at: istTimestamp(shiftDaysISO(today, -3), 11, 16)
    },
    {
      id: demoUuid('log', 5),
      actor_id: demoUuid('owner', 1),
      action: 'MEMBER_CREATED',
      entity_type: 'profile',
      entity_id: members[24].id,
      details: { full_name: members[24].full_name },
      created_at: istTimestamp(shiftDaysISO(today, -1), 16, 0)
    }
  ];

  return {
    settings,
    plans,
    members,
    memberships,
    payments,
    attendance,
    announcements,
    devices,
    fingerprint_enrollments,
    activity_logs,
    demoProfile: {
      full_name: 'Demo Gym Owner',
      phone: '+91 98000 00000',
      gender: 'Prefer not to say',
      date_of_birth: null,
      address: 'Demo Showcase Branch, 100 Feet Road, Indiranagar, Bengaluru',
      emergency_contact: 'Demo Desk (+91 98000 00001)'
    },
    counters: {
      member: members.length + 1,
      receipt: paySeq + 1
    },
    createdAt: Date.now(),
    lastAccessedAt: Date.now()
  };
}

module.exports = { createDemoSeedData, shiftDaysISO };
