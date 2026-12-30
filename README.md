# VidyaGrid
VidyaGrid is a single-school ERP app built with React Native (Expo), TypeScript, HeroUI Native, and Supabase for Android, iOS, and Web. It supports nine role-based dashboards with strict RLS security, covering admissions, students, staff attendance, leaves, timetable, offline attendance, fees, exams, homework, library, transport, notices, inventory, certificates, and reports.

## Quick Start

### 1. Prerequisites
- Node.js 20+ and npm
- Expo Go app (SDK 58 compatible) or Android Studio / Xcode / web browser
- A Supabase project

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment
Copy `.env.example` to `.env` and add your public Supabase credentials:
```bash
cp .env.example .env
```
```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-or-anon-key
EXPO_PUBLIC_APP_ENV=development
EXPO_PUBLIC_DEFAULT_TIMEZONE=Asia/Kolkata
EXPO_PUBLIC_DEFAULT_CURRENCY=INR
```
> Never put `service_role` or secret keys in `.env` or any `EXPO_PUBLIC_*` variable.

### 4. Run the App
```bash
# Start Metro dev server
npx expo start -c

# Or launch a specific platform
npm run android
npm run ios
npm run web
```

### 5. Push Supabase Migrations & Edge Functions (Optional)
```bash
npx supabase db push --remote=<your-project-ref> --yes

npx supabase functions deploy create-user --remote=<your-project-ref> --yes
npx supabase functions deploy generate-receipt --remote=<your-project-ref> --yes
npx supabase functions deploy generate-report --remote=<your-project-ref> --yes
npx supabase functions deploy send-notification --remote=<your-project-ref> --yes
npx supabase functions deploy verify-payment --remote=<your-project-ref> --yes
```

### 6. Verify
```bash
npm run typecheck
npm test
```
