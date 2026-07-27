# Career Portal — Zero-to-Live User Guide Manual

Everything in this folder belongs to the deployment user-guide manual.

## What is here

| File / folder | What it is |
|---|---|
| `Career Portal - Zero-to-Live User Guide Manual.docx` | The manual — open in Microsoft Word. Right-click the Contents table → **Update Field** to refresh page numbers. |
| `Career Portal - Zero-to-Live User Guide Manual.pdf` | The same manual as a read-anywhere PDF. |
| `assets/img/` | Every screenshot and figure used inside the manual (real vendor pages captured 19 Jul 2026 + annotated interface recreations + portal screenshots). |
| `assets/build-scripts/gen-figures.js` | Regenerates the annotated figures (HTML → PNG via headless Chrome). |
| `assets/build-scripts/build-docx.js` | Rebuilds the .docx from the images (needs the `docx` npm package: `npm install docx`, then `node build-docx.js`). |

## What the manual covers

Part I — how the website works (restaurant analogy + architecture)
Part II — Step 0 (which file goes where) then Steps 1–9: domain → server → DNS → database → file storage → Stripe → PayPal → SendGrid → secure credential hand-off
Part III — what the developer does on the server (8 phases, plain language)
Part IV — the live website + day-2 checklist
Appendices — video walkthroughs with timestamps, sources & image credits

> **This edition follows the client-confirmed Option 1 (low-cost, single-server) plan:**
> PostgreSQL and MinIO file storage run in Docker on the same VPS (see
> `docker-compose.prod.yml` at the repo root) — no Neon / R2 accounts needed.
> Steps 4–5 collect only two invented passwords; nightly `pg_dump` cron replaces
> provider-managed backups. Upgrade path to Option 2 (Neon + R2) documented in-place.

Copies of the manual also live at `D:\` next to the original
"Layman's Guide to Web Deployment.docx".
