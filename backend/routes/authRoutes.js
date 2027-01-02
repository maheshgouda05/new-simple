const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { ensureSupabase, requireAuth } = require('../middleware/auth');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' }
});

router.get('/demo-info', authController.getDemoInfo);
router.post('/demo-login', authLimiter, authController.demoLogin);
router.post('/register', ensureSupabase, authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/forgot-password', ensureSupabase, authLimiter, authController.forgotPassword);
router.post('/setup-owner', ensureSupabase, authLimiter, authController.setupOwner);

router.post('/logout', requireAuth, authController.logout);
router.get('/me', requireAuth, authController.me);
router.post('/update-password', requireAuth, authController.updatePassword);

module.exports = router;
