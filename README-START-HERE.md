# START HERE — Career Portal

This folder is the **complete, live source** of the Career Portal website.
It is a byte-for-byte copy of what is running in production right now.

- **Live site:** http://46.224.200.204/
- **Stack:** Vite + React (SPA) frontend, Express (Node, `tsx`) API, **PostgreSQL 16**,
  S3/MinIO for storage. One container serves the built frontend (`dist`) + the API.
- **Server:** Hetzner VPS, `ssh root@46.224.200.204` (owner's key `~/.ssh/id_ed25519`).

## Read these next (in order)
1. **`DEPLOY_LIVE_RUNBOOK.md`** — the REAL build/deploy/rollback method. ⚠️ Read this, NOT
   `DEPLOYMENT.md` — the latter describes a different setup that does not match how the site runs.
2. `MASTER_ARCHITECTURE.md` — how the app is structured.
3. `.env.example` — every environment variable, documented.

## Run locally (dev)
```bash
npm install
npm run dev        # starts API + Vite together
```
Needs a reachable PostgreSQL. `./.env` already contains the live values, but its
`DATABASE_URL` points at the server-internal host `portal-postgres` — for LOCAL runs, change
`DATABASE_URL` to a local Postgres (e.g. `postgres://portal:portal@localhost:5432/portal`), or
run the DB via `docker compose up db`.

## Deploy to the live site
Deploys run ON the server (the live DB is only reachable there). Full steps are in
`DEPLOY_LIVE_RUNBOOK.md`. Short version: get updated source into `/root/app`, build the image,
smoke-test on `127.0.0.1:18080`, then swap the `career-portal-final` container with rollback.

## Key features (all implemented + live)
- One candidate application form (worldwide countries + identity docs).
- Unique `APP-YYYY-XXXXXXXX` reference; status lookup by reference + email; candidate dashboard.
- Online test with admin-set pass mark; result shown in status + dashboard.
- Invigilator accounts with `INV-` IDs. Optional Invigilator ID at sign-up AND on the apply form.
  Invigilators also attach candidates by APP-number. One invigilator per application (locked).
- Homepage "Important Updates" ticker = all open jobs, each with an Apply button.
- Admin panel (`/admin`), payments (PayPal/Stripe scaffolding), TOTP 2FA.

## ⚠️ SECURITY
`./.env` contains LIVE secrets — DB password and `FIELD_ENCRYPTION_KEY` (can decrypt stored ID
numbers). Keep this folder PRIVATE. Do not commit, zip, upload, or share it without removing
`.env` first. `.env` is git-ignored. Folder lives on local drive F: (not cloud-synced).
