# Simple Gym Management

A simple, beginner-friendly, mobile-responsive website for managing **one real gym** with **one gym owner** and its members.

Built to be easy to understand, maintain, deploy, and hand over to a non-technical gym owner.

## Technology Stack
- **Frontend:** Plain HTML5, CSS3, Vanilla JavaScript, Fetch API (no React/Angular/Vue/TypeScript)
- **Backend:** Node.js + Express.js REST API (JavaScript)
- **Database & Auth:** Supabase PostgreSQL, Supabase Auth, Row Level Security (RLS)
- **Payments:** Cash (front desk) + Razorpay online checkout with backend HMAC signature verification
- **Hosting:** Vercel (frontend) + Render (backend) + Supabase (database & auth)

## Project Structure
```text
Simple-Gym-Management/
├── frontend/
│   ├── index.html               # Public gym website
│   ├── login.html               # Login + Forgot/Reset password
│   ├── register.html            # Member registration
│   ├── member-dashboard.html    # Member overview
│   ├── owner-dashboard.html     # Full owner admin panel
│   ├── membership.html          # Plans, renew & membership list
│   ├── attendance.html          # Attendance history & marking
│   ├── payments.html            # Payment history & receipts
│   ├── profile.html             # Personal profile & password change
│   ├── css/styles.css
│   ├── js/
│   ├── assets/logo.svg
│   └── vercel.json
├── backend/
│   ├── server.js
│   ├── package.json
│   ├── .env.example
│   ├── config/supabase.js
│   ├── middleware/auth.js
│   ├── controllers/
│   └── routes/
├── database/
│   ├── schema.sql               # 10 tables, indexes, triggers, RLS policies
│   └── seed.sql                 # Sample development data (safe to edit/replace)
├── device-integration/
│   ├── README.md                # Real fingerprint scanner integration guide
│   └── sample-bridge.js         # Test bridge script for device API
├── render.yaml                  # Render backend deployment blueprint
└── README.md
```

---

## Step 1: Set Up Supabase (Free Tier Works)

1. Go to [https://supabase.com](https://supabase.com) and create a new project (e.g., `simple-gym-management`).
2. Wait ~2 minutes for the database to finish starting.
3. Open **SQL Editor → New Query**, paste the entire contents of `database/schema.sql`, and click **Run**.
4. *(Optional sample data for testing)* Open a new query, paste `database/seed.sql`, and click **Run**.
5. Go to **Project Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY`
   - `service_role secret` key → `SUPABASE_SERVICE_ROLE_KEY` (**KEEP SECRET! Only put in `backend/.env` and Render.**)
6. *(Optional for easier testing)* Under **Authentication → Providers → Email**, you can disable **Confirm email** during local development so newly registered members can log in immediately.

---

## Step 2: Run Locally

### Backend
```bash
cd backend
cp .env.example .env
npm install
```

Edit `backend/.env` and fill in:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `OWNER_SETUP_SECRET` (generate one with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- Optional: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (leave blank if you only want cash payments right now)

Start the API:
```bash
npm run dev
```
Verify: open [http://localhost:5000/api/health](http://localhost:5000/api/health) — `supabaseConfigured` should be `true`.

### Frontend
Open a **second terminal** from the project root:
```bash
cd frontend
python3 -m http.server 5500
```
*(Or use VS Code's "Live Server" extension on `frontend/index.html`.)*

Open [http://localhost:5500](http://localhost:5500).

---

## Step 3: Create the First (and Only) Gym Owner Account

Open registration (`register.html`) **always** creates a `member` account. There is no open owner signup.

Choose **one** of these two secure methods:

### Option A: One-time API call (uses `OWNER_SETUP_SECRET`)
```bash
curl -X POST http://localhost:5000/api/auth/setup-owner \
  -H "Content-Type: application/json" \
  -H "x-setup-secret: YOUR_OWNER_SETUP_SECRET" \
  -d '{
    "email": "owner@yourgym.com",
    "password": "ChooseAStrongPassword123!",
    "full_name": "Gym Owner",
    "phone": "+91 98765 43210"
  }'
```
After it succeeds, remove or clear `OWNER_SETUP_SECRET` from `backend/.env`.

### Option B: Supabase SQL Editor (manual)
1. In **Supabase Dashboard → Authentication → Users → Add User**, create the owner account with email & password (check **Auto Confirm User**).
2. In **SQL Editor**, run:
```sql
update public.profiles
set role = 'owner'
where lower(email) = 'owner@yourgym.com';
```

The database enforces a partial unique index (`idx_profiles_single_owner`) so **only one owner account can ever exist**.

---

## Step 4: Create a New GitHub Repository & Push

```bash
cd ~/Desktop/Simple-Gym-Management
git init
git add .
git commit -m "Initial commit: Simple Gym Management"
```

If you have the GitHub CLI (`gh`) installed and logged in:
```bash
gh repo create Simple-Gym-Management --private --source=. --remote=origin --push
```

Or create an empty repo named `Simple-Gym-Management` at [https://github.com/new](https://github.com/new) and run:
```bash
git remote add origin https://github.com/YOUR_USERNAME/Simple-Gym-Management.git
git branch -M main
git push -u origin main
```

---

## Step 5: Deploy (Vercel + Render + Supabase)

### 1. Deploy Backend on Render
1. Go to [https://render.com](https://render.com) → **New → Web Service** (or Blueprint using `render.yaml`).
2. Connect your `Simple-Gym-Management` GitHub repo.
3. Set **Root Directory** to `backend`, **Build Command** to `npm install`, **Start Command** to `npm start`.
4. Add environment variables:
   - `NODE_ENV=production`
   - `PORT=5000`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ALLOWED_ORIGINS=https://your-vercel-app.vercel.app`
   - `FRONTEND_URL=https://your-vercel-app.vercel.app`
   - `RAZORPAY_KEY_ID` (optional)
   - `RAZORPAY_KEY_SECRET` (optional)
   - `RAZORPAY_WEBHOOK_SECRET` (optional)
5. Deploy and copy your live backend URL (e.g., `https://simple-gym-management-api.onrender.com`).

### 2. Deploy Frontend on Vercel
1. Open `frontend/js/config.js` and replace `https://YOUR-RENDER-BACKEND.onrender.com/api` with your live Render URL + `/api`.
2. Commit and push that change.
3. Go to [https://vercel.com](https://vercel.com) → **Add New → Project** → import your repo.
4. Set **Root Directory** to `frontend` and **Framework Preset** to **Other** (static HTML/CSS/JS, no build step).
5. Deploy!
6. Go back to Render and make sure `ALLOWED_ORIGINS` and `FRONTEND_URL` match your exact Vercel URL (no trailing slash).
7. In **Supabase → Authentication → URL Configuration**, add your Vercel URL as **Site URL** and add `https://your-vercel-app.vercel.app/login.html?mode=reset` to **Redirect URLs**.

### 3. Enable Razorpay Online Payments (Optional)
1. Sign in to [https://dashboard.razorpay.com](https://dashboard.razorpay.com) → **Settings → API Keys** (start in **Test Mode**).
2. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to `backend/.env` / Render.
3. Add a webhook pointing to `https://YOUR-RENDER-URL/api/payments/webhook` for events `payment.captured` and `payment.failed`, and save the webhook secret as `RAZORPAY_WEBHOOK_SECRET`.

---

## Handover Checklist for the Gym Owner
- [ ] Replace sample gym name, logo URL, address, phone, email, timings, facilities, and trainers in **Owner Dashboard → Gym Settings**.
- [ ] Verify or edit membership plans in **Owner Dashboard → Plans & Memberships**.
- [ ] Delete any sample announcements from **Owner Dashboard → Announcements**.
- [ ] Test adding a member, marking manual attendance, recording a cash payment, printing a receipt, and downloading a CSV report.
- [ ] Confirm the owner password is strong and stored safely in a password manager.
- [ ] Verify the site works smoothly on the owner's phone.

## Security Notes
- `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are **never** exposed to the frontend.
- Backend verifies Supabase JWTs and checks `profiles.role === 'owner'` in PostgreSQL on every admin request.
- Database RLS policies isolate member data and block self-promotion to `owner`.
- CSV exports neutralize formula injection (`=`, `+`, `-`, `@`).
- Fingerprint attendance requires a real hardware scanner bridge (see [device-integration/README.md](device-integration/README.md)); manual attendance works out of the box.
