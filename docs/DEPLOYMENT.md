# Hosting & Deployment Guide (Free Cloud Setup)

## Recommended Free Hosting Stack: Vercel + Neon
The simplest, zero-cost production hosting combination for **AgriTrade Ledger & Compare** is:
- **App Hosting:** **Vercel (Hobby Free Plan)** — automatic GitHub deployments, HTTPS, global CDN, serverless Next.js App Router support, and zero credit card required.
- **Database:** **Neon (Free Tier PostgreSQL)** — managed serverless PostgreSQL 17 with SSL (`?sslmode=require`), 0.5 GB storage, branching for staging, and zero credit card required.

> Why this codebase works cleanly on Vercel Serverless:
> - `next.config.ts` bundles `assets/fonts/*.ttf` (`outputFileTracingIncludes`) so `pdfkit` renders `₹`, Tamil, Telugu, and Hindi in serverless functions.
> - Real-time updates use a **hybrid SSE + PostgreSQL `StoreEvent` poll (`/api/realtime/poll`)**, so live orders, price updates, stock changes, and payments synchronize reliably across serverless instances.

---

## Step-by-Step Deployment to Vercel + Neon (Free)

### 1. Create Free Neon PostgreSQL Database
1. Sign up at https://neon.tech (free, no card).
2. Create a project named `agritrade-prod` (select region closest to India, e.g. Singapore `ap-southeast-1` or Mumbai if available).
3. Copy the **Pooled Connection String** (e.g. `postgresql://USER:PASSWORD@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`).

### 2. Push Code to GitHub
Push `C:\Users\HP\Desktop\agritrade-ledger-compare` to a private/public GitHub repository.

### 3. Deploy on Vercel (Free)
1. Sign in to https://vercel.com with GitHub and click **Add New → Project**.
2. Import your repository. Vercel auto-detects Next.js (`Build Command: npm run vercel-build`).
3. Add these **Environment Variables** in Vercel Project Settings:
   - `DATABASE_URL` = your Neon PostgreSQL connection string (`?sslmode=require`)
   - `AUTH_SECRET` = a random 32+ character hex secret (run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `PDF_SIGNING_SECRET` = a second random 32+ character hex secret
   - `PRICE_PROVIDER_MODE` = `licensed_catalog`
   - `NEXT_PUBLIC_APP_NAME` = `AgriTrade Ledger & Compare`
4. Click **Deploy**.

### 4. Initialize Database Schema & Seed Stores
From your local terminal (pointing `DATABASE_URL` to your Neon URL once), run:
```powershell
$env:DATABASE_URL="YOUR_NEON_CONNECTION_STRING"
npx prisma db push
npx tsx prisma/seed.ts
```
Your live site is now ready with:
- **Owner Dashboard:** `https://<your-app>.vercel.app/login` (`owner143` / `Owner143` — change password after handoff)
- **Customer Portal:** `https://<your-app>.vercel.app/login?portal=customer` (customers can self-register via **Create Account**)

---

## Alternative Free Option: Render (Always-On Node Server) + Neon
If you prefer a traditional long-running Node.js server instead of serverless:
1. Create a free Web Service on https://render.com connected to your GitHub repo.
2. Build command: `npm install && npm run build`
3. Start command: `npm run start`
4. Set the same environment variables (`DATABASE_URL`, `AUTH_SECRET`, `PDF_SIGNING_SECRET`, `PRICE_PROVIDER_MODE`).
*(Note: Render's free tier spins down after 15 minutes of inactivity and wakes in ~30–50 seconds on the next request; Vercel has zero cold-start page stalls.)*

---

## Backups, Monitoring & Tax Compliance
- **Daily Backups:** Neon provides instant branching/point-in-time recovery; for self-hosted backups run `scripts/backup-db.ps1`.
- **Health Endpoint:** `/api/health` checks PostgreSQL connectivity.
- **Tax Compliance:** Review `src/lib/gst-config.ts`, HSN codes, and invoice format with a Chartered Accountant against current CBIC notifications before live commercial billing.
