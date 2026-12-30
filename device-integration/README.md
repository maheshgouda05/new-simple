# Fingerprint Scanner Integration Guide

> **Honest status:** Fingerprint scanning is **not** connected to a physical scanner yet. No hardware has been attached or tested. For day-to-day operations right now, use **Manual Attendance** from the Owner Dashboard.

## Why can't a normal browser connect to every fingerprint scanner?
Most gym fingerprint scanners (ZKTeco, eSSL, Hikvision, Suprema, Mantra, SecuGen, etc.) use:
- Proprietary USB drivers and desktop SDKs (Windows/Linux), or
- Local TCP/IP protocols on the gym's Wi-Fi/LAN (e.g., port `4370` for ZKTeco), or
- Manufacturer cloud push APIs (ADMS / HTTP webhook).

A standard web browser cannot safely talk to arbitrary USB or raw TCP devices. The reliable, secure pattern is a **small local bridge script** running on the gym's front-desk PC or Raspberry Pi that listens to the scanner SDK and forwards verified scans over HTTPS to this backend API.

## Architecture

```
[Physical Fingerprint Scanner]
        │  (USB SDK / LAN TCP / ADMS Push)
        ▼
[Local Bridge Script on Gym PC]
        │  HTTPS POST /api/devices/attendance
        │  Headers: x-device-code, x-device-key
        ▼
[Simple Gym Management Express API]
        │  Verifies SHA-256 device API key
        │  Looks up member via fingerprint_enrollments
        │  Prevents duplicate daily check-ins (UNIQUE member_id + attendance_date)
        ▼
[Supabase PostgreSQL attendance table]
```

## Setup Steps (When You Buy Compatible Hardware)

1. **Register the device in the Owner Dashboard**
   - Go to **Owner Dashboard → Fingerprint Devices → Register Fingerprint Device**.
   - Enter a name (e.g., `Front Gate Scanner`), unique code (e.g., `GATE-01`), manufacturer, model, and location.
   - Click **Register Device & Generate API Key**.
   - **Save the `x-device-key` immediately** — it is stored as a SHA-256 hash and is never shown again.
   - Click **Activate** on the device row once your bridge is ready.

2. **Enroll each member**
   - Register the member's finger directly on the physical scanner and note their scanner **User ID** (e.g., `104`).
   - In **Owner Dashboard → Fingerprint Devices → Enroll Member Fingerprint ID**, link that member to `GATE-01` + `104`.

3. **Configure your scanner SDK / bridge**
   - Call the backend API whenever a verified scan occurs:

```http
POST https://YOUR-BACKEND-URL/api/devices/attendance
Content-Type: application/json
x-device-code: GATE-01
x-device-key: dev_your_secret_key_here

{
  "device_user_id": "104",
  "timestamp": "2026-12-30T07:15:00+05:30"
}
```

### API Responses
- `201 Created`: Attendance recorded (`recorded: true, duplicate: false`).
- `200 OK`: Member already checked in today (`recorded: false, duplicate: true`). Safe to ignore.
- `401 Unauthorized`: Wrong device code or API key.
- `403 Forbidden`: Device is inactive/not configured, or member account is deactivated.
- `404 Not Found`: That `device_user_id` is not enrolled to any active member.

## Testing Without Hardware
Run the included sample script to simulate a scanner posting a check-in event (requires Node.js 18+):

```bash
API_URL=http://localhost:5000/api \
DEVICE_CODE=GATE-01 \
DEVICE_KEY=dev_your_key_here \
DEVICE_USER_ID=104 \
node device-integration/sample-bridge.js
```

Run it twice to verify duplicate prevention returns `duplicate: true`.
