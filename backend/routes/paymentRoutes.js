const express = require('express');
const paymentController = require('../controllers/paymentController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Note: /api/payments/webhook is mounted directly in server.js before express.json() for raw body HMAC check
router.use(requireAuth);

router.post('/cash-request', paymentController.requestCashPayment);
router.post('/razorpay/order', paymentController.createRazorpayOrder);
router.post('/razorpay/verify', paymentController.verifyRazorpayPayment);
router.get('/:id/receipt', paymentController.getReceipt);

module.exports = router;
