const express = require('express');
const ownerController = require('../controllers/ownerController');
const membershipController = require('../controllers/membershipController');
const attendanceController = require('../controllers/attendanceController');
const paymentController = require('../controllers/paymentController');
const reportController = require('../controllers/reportController');
const deviceController = require('../controllers/deviceController');
const { requireAuth, requireOwner } = require('../middleware/auth');
const { demoHandlers, withDemo } = require('../demo/demoStore');

const router = express.Router();

router.use(requireAuth, requireOwner);

// Demo-only helpers (strictly refused for non-demo accounts)
router.post('/demo/reset', (req, res) => {
  if (!req.isDemo) {
    return res.status(403).json({ error: 'Demo reset is only available in Demo Mode.' });
  }
  return demoHandlers.resetDemo(req, res);
});
router.post('/devices/simulate-scan', (req, res) => {
  if (!req.isDemo) {
    return res.status(403).json({ error: 'Simulated scanner events are only available in Demo Mode.' });
  }
  return demoHandlers.simulateDeviceScan(req, res);
});

// Overview & Settings
router.get('/overview', withDemo(demoHandlers.getOverview, ownerController.getOverview));
router.get('/settings', withDemo(demoHandlers.getSettings, ownerController.getSettings));
router.put('/settings', withDemo(demoHandlers.updateSettings, ownerController.updateSettings));

// Members
router.get('/members', withDemo(demoHandlers.listMembers, ownerController.listMembers));
router.post('/members', withDemo(demoHandlers.createMember, ownerController.createMember));
router.get('/members/:id', withDemo(demoHandlers.getMemberDetails, ownerController.getMemberDetails));
router.put('/members/:id', withDemo(demoHandlers.updateMember, ownerController.updateMember));

// Plans & Memberships
router.get('/plans', withDemo(demoHandlers.listPlans, membershipController.listPlans));
router.post('/plans', withDemo(demoHandlers.createPlan, membershipController.createPlan));
router.put('/plans/:id', withDemo(demoHandlers.updatePlan, membershipController.updatePlan));
router.delete('/plans/:id', withDemo(demoHandlers.deletePlan, membershipController.deletePlan));
router.get('/memberships', withDemo(demoHandlers.listMemberships, membershipController.listMemberships));
router.post('/memberships/assign', withDemo(demoHandlers.assignMembership, membershipController.assignMembership));

// Attendance
router.get('/attendance', withDemo(demoHandlers.listAttendance, attendanceController.listAttendance));
router.get('/attendance/summary', withDemo(demoHandlers.monthlySummary, attendanceController.monthlySummary));
router.post('/attendance', withDemo(demoHandlers.markAttendance, attendanceController.markAttendance));
router.put('/attendance/:id', withDemo(demoHandlers.updateAttendance, attendanceController.updateAttendance));
router.delete('/attendance/:id', withDemo(demoHandlers.deleteAttendance, attendanceController.deleteAttendance));

// Payments
router.get('/payments', withDemo(demoHandlers.listPayments, paymentController.listPayments));
router.post('/payments/cash', withDemo(demoHandlers.recordCashPayment, paymentController.recordCashPayment));
router.put('/payments/:id/status', withDemo(demoHandlers.updatePaymentStatus, paymentController.updatePaymentStatus));

// Announcements
router.get('/announcements', withDemo(demoHandlers.listAnnouncements, ownerController.listAnnouncements));
router.post('/announcements', withDemo(demoHandlers.createAnnouncement, ownerController.createAnnouncement));
router.delete('/announcements/:id', withDemo(demoHandlers.deleteAnnouncement, ownerController.deleteAnnouncement));

// Reports (JSON & CSV)
router.get('/reports', withDemo(demoHandlers.generateReport, reportController.generateReport));

// Fingerprint Devices & Enrollments
router.get('/devices', withDemo(demoHandlers.listDevices, deviceController.listDevices));
router.post('/devices', withDemo(demoHandlers.createDevice, deviceController.createDevice));
router.put('/devices/:id/status', withDemo(demoHandlers.updateDeviceStatus, deviceController.updateDeviceStatus));
router.post('/devices/enrollments', withDemo(demoHandlers.createEnrollment, deviceController.createEnrollment));
router.delete('/devices/enrollments/:id', withDemo(demoHandlers.deleteEnrollment, deviceController.deleteEnrollment));

module.exports = router;
