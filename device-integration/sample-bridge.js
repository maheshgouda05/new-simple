// ============================================================================
// Sample Fingerprint Scanner Bridge Client (Node.js 18+)
// Demonstrates how a local scanner SDK service sends attendance events to the
// Simple Gym Management backend API.
//
// Usage:
//   API_URL=http://localhost:5000/api \
//   DEVICE_CODE=GATE-01 \
//   DEVICE_KEY=dev_your_generated_key \
//   DEVICE_USER_ID=104 \
//   node device-integration/sample-bridge.js
// ============================================================================

const API_URL = (process.env.API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const DEVICE_CODE = process.env.DEVICE_CODE || '';
const DEVICE_KEY = process.env.DEVICE_KEY || '';
const DEVICE_USER_ID = process.env.DEVICE_USER_ID || '';

if (!DEVICE_CODE || !DEVICE_KEY || !DEVICE_USER_ID) {
  console.error('Missing required env vars: DEVICE_CODE, DEVICE_KEY, DEVICE_USER_ID');
  process.exit(1);
}

async function sendScanEvent(deviceUserId, timestamp = new Date().toISOString()) {
  const res = await fetch(`${API_URL}/devices/attendance`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-code': DEVICE_CODE,
      'x-device-key': DEVICE_KEY
    },
    body: JSON.stringify({ device_user_id: deviceUserId, timestamp })
  });

  const data = await res.json();
  console.log(`HTTP ${res.status}:`, JSON.stringify(data, null, 2));
}

sendScanEvent(DEVICE_USER_ID).catch((err) => {
  console.error('Bridge request failed:', err.message);
  process.exit(1);
});
