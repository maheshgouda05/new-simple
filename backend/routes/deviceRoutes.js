const express = require('express');
const deviceController = require('../controllers/deviceController');
const { requireDeviceKey } = require('../middleware/auth');

const router = express.Router();

// Authenticated using x-device-code + x-device-key headers (not user JWT)
router.post('/attendance', requireDeviceKey, deviceController.recordDeviceAttendance);

module.exports = router;
