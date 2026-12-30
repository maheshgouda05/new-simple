-- ============================================================================
-- Simple Gym Management - SAMPLE Development Seed Data
-- Clearly separated from real gym data!
-- Run AFTER database/schema.sql in Supabase SQL Editor.
-- Edit or delete sample records from the Owner Dashboard before handing over.
-- ============================================================================

-- 1. Sample Gym Settings (replace with the real gym's details in Owner Dashboard)
update public.gym_settings
set
  gym_name = 'IronPeak Fitness',
  tagline = 'Train Hard. Stay Consistent. See Results.',
  about_text = 'IronPeak Fitness is a community-focused gym built for beginners and experienced lifters alike. Clean floor, well-maintained machines, free weights, and supportive coaches ready to help you hit your goals.',
  logo_url = 'assets/logo.svg',
  hero_image_url = 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80',
  phone = '+91 98765 43210',
  email = 'hello@ironpeakfitness.example',
  address = '2nd Floor, Lakeview Plaza, MG Road, Bengaluru 560001',
  maps_url = 'https://maps.google.com/?q=MG+Road+Bengaluru',
  opening_hours = '05:30',
  closing_hours = '22:00',
  timings_note = 'Mon–Sat: 5:30 AM – 10:00 PM | Sun: 7:00 AM – 12:00 PM',
  facilities = '[
    "Olympic Barbells & Squat Racks",
    "Dumbbell Zone (up to 40 kg)",
    "Treadmills, Cycles & Rowers",
    "Cable & Selectorized Machines",
    "Functional Turf & Kettlebells",
    "Clean Locker Rooms & Showers"
  ]'::jsonb,
  trainers = '[
    {
      "name": "Arjun Mehta",
      "specialty": "Strength & Conditioning",
      "experience": "8 years",
      "bio": "Helps members build foundational strength safely with progressive overload programs.",
      "photo_url": "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&w=600&q=80"
    },
    {
      "name": "Priya Nair",
      "specialty": "Fat Loss & Functional Fitness",
      "experience": "6 years",
      "bio": "Designs sustainable workout plans combining conditioning, mobility, and strength.",
      "photo_url": "https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=600&q=80"
    },
    {
      "name": "Rohan Kulkarni",
      "specialty": "Bodybuilding & Hypertrophy",
      "experience": "7 years",
      "bio": "Focuses on proper form, recovery habits, and balanced muscle development.",
      "photo_url": "https://images.unsplash.com/photo-1567013127542-490d757e51fc?auto=format&fit=crop&w=600&q=80"
    }
  ]'::jsonb,
  membership_info = 'All plans include full floor access, cardio zone, and locker facilities. Pay online via Razorpay or in cash at the front desk.'
where singleton_key = 1;

-- 2. Sample Membership Plans
insert into public.membership_plans (name, duration_months, price, description, features, is_active)
values
  (
    'Monthly Starter',
    1,
    1500.00,
    'Ideal if you want to try the gym or train month by month.',
    '["Full gym & cardio access", "Locker room access", "Basic induction session"]'::jsonb,
    true
  ),
  (
    'Quarterly Fit',
    3,
    4000.00,
    'Save ₹500 compared to monthly billing and build a steady routine.',
    '["Full gym & cardio access", "Locker room access", "1 fitness assessment", "Workout starter chart"]'::jsonb,
    true
  ),
  (
    'Half-Yearly Strong',
    6,
    7500.00,
    'Six months of full access at great value for committed members.',
    '["Full gym & cardio access", "Locker room access", "Quarterly body progress check", "Personalized split guidance"]'::jsonb,
    true
  ),
  (
    'Annual Elite',
    12,
    14000.00,
    'Best value — train all year long at our lowest monthly rate.',
    '["Full gym & cardio access", "Locker room access", "Monthly progress check-ins", "Priority trainer slots"]'::jsonb,
    true
  )
on conflict (name) do nothing;

-- 3. Sample Announcement
insert into public.announcements (title, body, is_published)
select
  'Welcome to the new Gym Portal',
  'Members can now view their membership dates, track daily attendance, download payment receipts, and renew plans online.',
  true
where not exists (
  select 1 from public.announcements where title = 'Welcome to the new Gym Portal'
);
