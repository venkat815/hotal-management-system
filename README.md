# Hotel Thavasi — Staff Attendance & Incentive Management System

A production-ready web application for **Hotel Thavasi** built with **React**, **TypeScript**, **Tailwind CSS**, **Firebase Authentication**, and **Cloud Firestore**.

## Core Features

- **Firebase Authentication**:
  - Email & Password Sign-In (with Show/Hide password & Remember Me persistence)
  - Create New Account / Registration (Full Name, Email, Password min 8 chars, Confirm Password, Email Verification)
  - Google Sign-In (`signInWithPopup` with automatic first-time profile setup and Google profile photo)
  - Forgot Password (`sendPasswordResetEmail`)
  - Protected routes redirecting unauthenticated visitors to `/login`
- **Dashboard & Analytics**:
  - 7 KPI cards (Total Employees, Today's Present/Leave/Absent, Today's Incentive, Current Month Incentive, Yearly Incentive)
  - 7 Department cards (`NON VEG`, `VEG`, `KITCHEN`, `CASHIER`, `MANAGER`, `BILLING`, `OTHER`)
  - Current Month Attendance breakdown, Monthly Attendance Bar Chart (Nov–Oct), and Recent Attendance Activity feed
- **Employee Management**:
  - Add, edit, update, search, filter by department, and archive employees (archiving preserves historical attendance and incentive reports)
  - Unique department-prefixed Employee IDs (`HT-NVG-001`, `HT-KIT-001`, etc.)
- **Daily Attendance & ₹10 Incentive Ledger**:
  - Mark individual Present / Leave / Absent or one-click **Mark All Present**
  - Duplicate prevention (one record per employee per date via deterministic Firestore document IDs)
  - Automatic ₹10 incentive per `PRESENT` day (`LEAVE = ₹0`, `ABSENT = ₹0`) with automatic recalculation on edit
- **Reports & Exports**:
  - Daily Overall Report, Monthly Report with Month-to-Month Comparison, Employee-Wise Individual Reports, and Yearly Statement (default **November 1 – October 31**)
  - Export to **PDF**, **Excel (.xlsx)**, **CSV**, and **Print**
- **Backup & Restore**:
  - Full JSON database snapshot backup & CSV backup
  - Validated JSON restore with confirmation summary dialog

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Firebase Web App credentials:
```bash
cp .env.example .env.local
```

```env
VITE_FIREBASE_API_KEY="your-api-key"
VITE_FIREBASE_AUTH_DOMAIN="your-project.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="your-project-id"
VITE_FIREBASE_STORAGE_BUCKET="your-project.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="your-sender-id"
VITE_FIREBASE_APP_ID="your-app-id"
VITE_FIREBASE_FIRESTORE_DATABASE_ID="your-database-id-or-empty-for-default"
```

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Build for Production
```bash
npm run build
npm run preview
```

---

## Firebase Console Configuration (Required)

1. Open [Firebase Console](https://console.firebase.google.com/) and select your project.
2. Go to **Authentication → Sign-in method**:
   - Enable **Email/Password**.
   - Enable **Google** (select a project support email and save).
3. Go to **Authentication → Settings → Authorized domains**:
   - Add `localhost` (enabled by default).
   - Add your deployed Vercel domain (for example, `hotel-thavasi-attendance.vercel.app`) and any custom domain.
4. Deploy the hardened Cloud Firestore Security Rules in `firestore.rules` (via Firebase CLI `firebase deploy --only firestore:rules` or via the Firestore Console **Rules** tab).

---

## GitHub Upload Instructions

```bash
git init
git add .
git commit -m "Upgrade Hotel Thavasi Attendance System with Firebase Auth and Cloud Firestore"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```

> **Note:** `.env*` files are already ignored in `.gitignore` so private local overrides are never committed.

---

## Vercel Deployment Instructions

1. Sign in to [Vercel](https://vercel.com) and click **Add New → Project**.
2. Import your GitHub repository (`hotel-thavasi-attendance-system`).
3. Confirm build settings (automatically detected from `vercel.json`):
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Add the following **Environment Variables** in Vercel Project Settings:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_FIRESTORE_DATABASE_ID` (set to your Firestore database ID if using a named database)
5. Click **Deploy**.
6. Once deployed, copy your live `https://<your-app>.vercel.app` domain and add it to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works on your live domain.
