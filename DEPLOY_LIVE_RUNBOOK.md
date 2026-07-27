# Live deploy runbook — the ACTUAL method (read this, not DEPLOYMENT.md)

The live site **http://46.224.200.204/** is built and run from THIS source. This file
documents exactly how the running container is deployed. NOTE: the repo's
`DEPLOYMENT.md` describes a *different* setup (NODE_ENV=production, `npm start`, S3
required) that does **not** match how the site actually runs — do not follow it blindly.

## Server / hosting
- Host: Hetzner VPS, `ssh root@46.224.200.204` (owner's key: `~/.ssh/id_ed25519`).
- Source of truth on server: `/root/app` (a copy of this repo).
- 3 containers on docker network **`app_default`**:
  - `career-portal-final` — the app (this repo), published `0.0.0.0:80 -> 4000`.
  - `portal-postgres` — PostgreSQL 16 (data in the `portal_pg` volume).
  - `portal-minio` — S3-compatible storage (unused while app runs in dev mode).
  - `db` + `minio` are started by `docker-compose.yml`; the app is a custom `docker run`.

## How the live app container actually runs (reproduce EXACTLY)
- Image: `career-portal-final:<tag>` built from this repo (`docker build .`, respects `.dockerignore`).
- Entrypoint `docker-entrypoint.sh`, **command `npx tsx server/index.ts`** (NOT `npm start` —
  `npm start` forces NODE_ENV=production, which then requires S3 and crashes).
- Env: `--env-file /root/app/.env` plus `-e HOST=0.0.0.0 -e PORT=4000`.
- **`NODE_ENV=development`** (so S3 is optional; uploads use local disk at `/app/.data`),
  **`SERVE_STATIC=true`** (one container serves the built `dist` + the API).
- Ports `-p 0.0.0.0:80:4000`, volume `-v /root/app/.data:/app/.data`, `--restart unless-stopped`.
- DB reached at host `portal-postgres:5432` over the `app_default` network.

## Deploy procedure (build -> smoke -> swap -> rollback)
1. Put updated source in `/root/app`, then `cd /root/app`.
2. `docker build --pull --build-arg VITE_PORTAL_NAME="Career Portal" -t career-portal-final:<newtag> .`
3. Capture live env: `docker inspect career-portal-final --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -vE '^(PATH|NODE_VERSION|YARN_VERSION|HOSTNAME|HOME)=' > /root/app/.env.live`
4. Smoke on loopback (live untouched): run the new image on `127.0.0.1:18080` with the SAME
   `--network app_default --env-file /root/app/.env.live -e HOST=0.0.0.0 -e PORT=4000
   --entrypoint docker-entrypoint.sh <image> npx tsx server/index.ts`, and a COPY of `.data`.
   Check `/api/health`, `/api/jobs`, `/`.
5. Swap: `docker rename career-portal-final career-portal-final-old-<ts>`; `docker stop` it;
   run the new image identically on `-p 0.0.0.0:80:4000` with `-v /root/app/.data:/app/.data`.
6. Health-check `http://127.0.0.1/api/health`. On failure: remove new, `docker rename` the
   old back, `docker start` it. Keep the old container stopped as a rollback point.
7. No DB migration step needed — tables use `CREATE ... IF NOT EXISTS` and idempotent
   `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` run automatically on startup.

## Secrets — `.env` IS included in this folder
- `./.env` holds the EXACT effective live environment (15 vars incl. `DATABASE_URL`,
  `FIELD_ENCRYPTION_KEY`, `NODE_ENV=development`, `SERVE_STATIC=true`, `HOST`, `PORT`,
  `APP_ORIGIN`, `PAYPAL_ENV`, portal/support/VITE vars). It is git-ignored (`.gitignore`
  lines `.env`, `.env.*`) so it is never committed.
- ⚠️ SECURITY: this file contains the live DB password and `FIELD_ENCRYPTION_KEY` (which can
  decrypt stored identity numbers). Keep this folder PRIVATE. Anyone/any AI with the folder
  gets these secrets. The folder is on local drive F: (not OneDrive) — do not zip/share/upload
  it without stripping `.env`.
- Live config has NO S3 / SendGrid / Stripe / PayPal-client credentials — those features are
  intentionally inactive on live (uploads use local disk, emails are logged). So these 15 vars
  ARE the complete live config; nothing is missing.

## Still needed for a real redeploy (not files)
- **SSH access** to `root@46.224.200.204` (owner's key `~/.ssh/id_ed25519`). Required because the
  DB host `portal-postgres:5432` is only reachable from inside the server's `app_default` docker
  network — deploys must run ON the server.
- **Live data** — applications/candidates live in the `portal_pg` Postgres volume and uploads in
  `/root/app/.data` on the server, not in this repo. Building from this folder gives the same CODE;
  it reaches the live DATA only by deploying on the server with this `.env` (DATABASE_URL ->
  portal-postgres).
