const express = require('express');
const ownerController = require('../controllers/ownerController');
const adminController = require('../controllers/adminController');
const membershipController = require('../controllers/membershipController');
const attendanceController = require('../controllers/attendanceController');
const paymentController = require('../controllers/paymentController');
const reportController = require('../controllers/reportController');
const deviceController = require('../controllers/deviceController');
const { requireAuth, requireOwner, requireAdminOrOwner } = require('../middleware/auth');

const router = express.Router();

// All routes under /api/owner require an active authenticated Owner OR Admin
router.use(requireAuth, requireAdminOrOwner);

// ---------- OWNER-ONLY ROUTES (Admins & Members strictly receive 403) ----------
// Owner Provisioning (requires an existing authenticated active Owner)
router.get('/owners', requireOwner, adminController.listOwners);
router.post('/owners', requireOwner, adminController.createOwner);

// Admin Management
router.get('/admins', requireOwner, adminController.listAdmins);
router.post('/admins', requireOwner, adminController.createAdmin);
router.put('/admins/:id', requireOwner, adminController.updateAdmin);
router.delete('/admins/:id', requireOwner, adminController.deleteAdmin);

// Gym Settings
router.get('/settings', requireOwner, ownerController.getSettings);
router.put('/settings', requireOwner, ownerController.updateSettings);

// ---------- SHARED STAFF ROUTES (Owner + Admin) ----------
// Overview
router.get('/overview', ownerController.getOverview);

// Members
router.get('/members', ownerController.listMembers);
router.post('/members', ownerController.createMember);
router.get('/members/:id', ownerController.getMemberDetails);
router.put('/members/:id', ownerController.updateMember);

// Plans & Memberships
router.get('/plans', membershipController.listPlans);
router.post('/plans', membershipController.createPlan);
router.put('/plans/:id', membershipController.updatePlan);
router.delete('/plans/:id', membershipController.deletePlan);
router.get('/memberships', membershipController.listMemberships);
router.post('/memberships/assign', membershipController.assignMembership);

// Attendance
router.get('/attendance', attendanceController.listAttendance);
router.get('/attendance/summary', attendanceController.monthlySummary);
router.post('/attendance', attendanceController.markAttendance);
router.put('/attendance/:id', attendanceController.updateAttendance);
router.delete('/attendance/:id', attendanceController.deleteAttendance);

// Payments
router.get('/payments', paymentController.listPayments);
router.post('/payments/cash', paymentController.recordCashPayment);
router.put('/payments/:id/status', paymentController.updatePaymentStatus);

// Announcements
router.get('/announcements', ownerController.listAnnouncements);
router.post('/announcements', ownerController.createAnnouncement);
router.delete('/announcements/:id', ownerController.deleteAnnouncement);

// Reports (JSON & CSV)
router.get('/reports', reportController.generateReport);

// Fingerprint Devices & Enrollments
router.get('/devices', deviceController.listDevices);
router.post('/devices', deviceController.createDevice);
router.put('/devices/:id/status', deviceController.updateDeviceStatus);
router.post('/devices/enrollments', deviceController.createEnrollment);
router.delete('/devices/enrollments/:id', deviceController.deleteEnrollment);

module.exports = router;
