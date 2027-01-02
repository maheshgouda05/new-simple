const express = require('express');
const paymentController = require('../controllers/paymentController');
const { requireAuth } = require('../middleware/auth');
const { demoHandlers, withDemo } = require('../demo/demoStore');

const router = express.Router();

// Note: /api/payments/webhook is mounted directly in server.js before express.json() for raw body HMAC check
router.use(requireAuth);

router.post('/cash-request', withDemo(demoHandlers.blockRealPayment, paymentController.requestCashPayment));
router.post('/razorpay/order', withDemo(demoHandlers.blockRealPayment, paymentController.createRazorpayOrder));
router.post('/razorpay/verify', withDemo(demoHandlers.blockRealPayment, paymentController.verifyRazorpayPayment));
router.get('/:id/receipt', withDemo(demoHandlers.getReceipt, paymentController.getReceipt));

module.exports = router;
