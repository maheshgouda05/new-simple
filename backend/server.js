require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { isSupabaseConfigured, isRazorpayConfigured } = require('./config/supabase');
const { isDemoEnabled } = require('./demo/demoAuth');
const { errorHandler } = require('./middleware/auth');

const authRoutes = require('./routes/authRoutes');
const publicRoutes = require('./routes/publicRoutes');
const memberRoutes = require('./routes/memberRoutes');
const ownerRoutes = require('./routes/ownerRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const deviceRoutes = require('./routes/deviceRoutes');
const paymentController = require('./controllers/paymentController');

const app = express();
app.set('trust proxy', 1);

app.use(helmet());

// CORS allowlist
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5500,http://127.0.0.1:5500,http://localhost:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow curl / Postman / server-to-server requests with no Origin header
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin.replace(/\/$/, ''))) return callback(null, true);
      return callback(new Error('CORS origin not allowed'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-setup-secret', 'x-device-code', 'x-device-key', 'x-razorpay-signature'],
    exposedHeaders: ['Content-Disposition']
  })
);

// General rate limiter
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false
  })
);

// Razorpay webhook needs raw body for HMAC signature verification — MUST be before express.json()
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json', limit: '1mb' }),
  paymentController.razorpayWebhook
);

app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    supabaseConfigured: isSupabaseConfigured,
    razorpayConfigured: isRazorpayConfigured,
    demoModeEnabled: isDemoEnabled(),
    timestamp: new Date().toISOString()
  });
});

// Routes
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/member', memberRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/devices', deviceRoutes);

// 404 handler
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(errorHandler);

const PORT = Number(process.env.PORT || 5000);
app.listen(PORT, () => {
  console.log(`Simple Gym Management API running on http://localhost:${PORT}`);
  if (!isSupabaseConfigured) {
    console.warn('WARNING: Supabase credentials are missing or still placeholders in backend/.env.');
  }
  if (!isRazorpayConfigured) {
    console.warn('INFO: Razorpay credentials not set — cash payments work; online payments return 503 until configured.');
  }
});
