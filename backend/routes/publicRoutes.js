const express = require('express');
const publicController = require('../controllers/publicController');
const { inspectDemoToken } = require('../demo/demoAuth');
const { getStore } = require('../demo/demoStore');
const { isSupabaseConfigured } = require('../config/supabase');

const router = express.Router();

// If a verified Demo Admin Bearer token is attached (e.g. dashboard branding refresh),
// serve the isolated demo gym settings/plans instead of production data.
function attachOptionalDemo(req, res, next) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const check = inspectDemoToken(header.slice(7).trim());
    if (check.isDemoToken && check.valid) {
      req.isDemo = true;
      req.demoSessionId = check.payload.sid;
      return next();
    }
  }
  if (!isSupabaseConfigured) {
    return res.status(503).json({
      error: 'Database is not configured yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in backend/.env.'
    });
  }
  next();
}

router.get('/gym', attachOptionalDemo, (req, res, next) => {
  if (req.isDemo) {
    const store = getStore(req.demoSessionId);
    return res.json({
      gym: store.settings,
      plans: store.plans.filter((p) => p.is_active),
      announcements: store.announcements.filter((a) => a.is_published).slice(0, 5),
      onlinePaymentsEnabled: false,
      isDemo: true
    });
  }
  return publicController.getPublicGymData(req, res, next);
});

router.get('/plans', attachOptionalDemo, (req, res, next) => {
  if (req.isDemo) {
    const store = getStore(req.demoSessionId);
    return res.json({
      plans: store.plans.filter((p) => p.is_active),
      onlinePaymentsEnabled: false,
      isDemo: true
    });
  }
  return publicController.getPublicPlans(req, res, next);
});

module.exports = router;
