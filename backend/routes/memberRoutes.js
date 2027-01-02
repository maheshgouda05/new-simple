const express = require('express');
const memberController = require('../controllers/memberController');
const profileController = require('../controllers/profileController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/occupancy', memberController.getOccupancy);
router.get('/dashboard', memberController.getDashboard);
router.get('/memberships', memberController.getMyMemberships);
router.get('/attendance', memberController.getMyAttendance);
router.get('/payments', memberController.getMyPayments);
router.get('/profile', profileController.getProfile);
router.put('/profile', profileController.updateProfile);

module.exports = router;
