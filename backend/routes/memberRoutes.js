const express = require('express');
const memberController = require('../controllers/memberController');
const profileController = require('../controllers/profileController');
const { requireAuth } = require('../middleware/auth');
const { demoHandlers, withDemo } = require('../demo/demoStore');

const router = express.Router();

router.use(requireAuth);

const blockDemoMemberOnly = (_req, res) =>
  res.status(403).json({ error: 'This member endpoint is not available for the Demo Admin account.' });

router.get('/occupancy', withDemo(demoHandlers.getOccupancy, memberController.getOccupancy));
router.get('/dashboard', withDemo(blockDemoMemberOnly, memberController.getDashboard));
router.get('/memberships', withDemo(blockDemoMemberOnly, memberController.getMyMemberships));
router.get('/attendance', withDemo(blockDemoMemberOnly, memberController.getMyAttendance));
router.get('/payments', withDemo(blockDemoMemberOnly, memberController.getMyPayments));
router.get('/profile', withDemo(demoHandlers.getProfile, profileController.getProfile));
router.put('/profile', withDemo(demoHandlers.updateProfile, profileController.updateProfile));

module.exports = router;
