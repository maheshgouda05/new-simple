const { supabaseAdmin, isRazorpayConfigured } = require('../config/supabase');

async function getPublicGymData(_req, res, next) {
  try {
    const [settingsRes, plansRes, announcementsRes] = await Promise.all([
      supabaseAdmin
        .from('gym_settings')
        .select('gym_name, tagline, about_text, logo_url, hero_image_url, phone, email, address, maps_url, opening_hours, closing_hours, timings_note, facilities, trainers, membership_info, updated_at')
        .eq('singleton_key', 1)
        .single(),
      supabaseAdmin
        .from('membership_plans')
        .select('id, name, duration_months, price, description, features')
        .eq('is_active', true)
        .order('duration_months', { ascending: true }),
      supabaseAdmin
        .from('announcements')
        .select('id, title, body, created_at')
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(5)
    ]);

    if (settingsRes.error && settingsRes.error.code !== 'PGRST116') throw settingsRes.error;
    if (plansRes.error) throw plansRes.error;
    if (announcementsRes.error) throw announcementsRes.error;

    res.json({
      gym: settingsRes.data || {
        gym_name: 'IronPeak Fitness',
        tagline: 'Stronger Every Day',
        about_text: 'Welcome to our gym.',
        logo_url: 'assets/logo.svg',
        facilities: [],
        trainers: []
      },
      plans: plansRes.data || [],
      announcements: announcementsRes.data || [],
      onlinePaymentsEnabled: isRazorpayConfigured
    });
  } catch (err) {
    next(err);
  }
}

async function getPublicPlans(_req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('membership_plans')
      .select('id, name, duration_months, price, description, features')
      .eq('is_active', true)
      .order('duration_months', { ascending: true });

    if (error) throw error;
    res.json({ plans: data || [], onlinePaymentsEnabled: isRazorpayConfigured });
  } catch (err) {
    next(err);
  }
}

module.exports = { getPublicGymData, getPublicPlans };
