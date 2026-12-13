# Tray

Fast, cross-ecosystem personal scratchpad & file-drop PWA designed to bridge iPhone, iPad, Mac, and Windows seamlessly.

## Instant Local Start

No cloud account is required to run Tray locally:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Tray runs in **Local Server Mode** automatically, persisting items in `.tray-data/` with real file uploads, live SSE sync across tabs, and working `/s/[token]` public share links.

## Supabase + Google OAuth Setup (Cross-Device Cloud Sync)

1. **Create a Supabase project** and run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor.
2. **Enable Google OAuth** in **Authentication → Providers → Google**, and add `https://<your-domain>/auth/callback` (and `http://localhost:3000/auth/callback` for local dev) to your Google Cloud OAuth redirect URIs and Supabase Redirect URLs.
3. **Configure environment variables**: copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `ALLOWED_EMAILS` (comma-separated Google emails allowed to access your personal Tray).
4. **Deploy to Vercel** and add the same environment variables in your Vercel Project Settings.

## Install as a PWA

- **iPhone / iPad (Safari)**: Tap **Share → Add to Home Screen**.
- **Mac (Chrome / Edge / Safari)**: Click the **Install** icon in the address bar (or **File → Add to Dock** in Safari).
- **Windows (Chrome / Edge)**: Click the **Install Tray** icon in the address bar.
