#!/usr/bin/env bash
# Career Portal — Option 1 (single-server) deployment script.
#
# Usage (as root on a fresh Ubuntu 22.04/24.04 VPS, with DNS already pointing here):
#   bash deploy-option1.sh yourdomain.com admin@yourdomain.com
#
# What it does, in order:
#   1. Creates the "portal" worker user, enables the UFW firewall (22/80/443 only)
#   2. Installs Docker, Nginx, Certbot
#   3. Clones the repository into /home/portal/app
#   4. Creates .env with auto-generated FIELD_ENCRYPTION_KEY / POSTGRES_PASSWORD /
#      MINIO_ROOT_PASSWORD, then PAUSES so you can paste the client's provider keys
#   5. Starts the full Docker stack (app + PostgreSQL + MinIO) and waits for health
#   6. Configures Nginx + Let's Encrypt HTTPS for the domain
#   7. Installs the nightly database-backup cron job (keeps last 14)
#   8. Creates the first admin account (interactive password prompt)
#
# The script is idempotent: safe to re-run after a failure.

set -euo pipefail

DOMAIN="${1:-}"
LE_EMAIL="${2:-}"
REPO_URL="https://github.com/Ali1346/Career-Portal.git"
APP_DIR="/home/portal/app"

if [[ -z "$DOMAIN" || -z "$LE_EMAIL" ]]; then
  echo "Usage: bash deploy-option1.sh <domain> <email-for-ssl-and-admin>"
  exit 1
fi
if [[ $EUID -ne 0 ]]; then
  echo "Run as root (or with sudo)."
  exit 1
fi

say() { printf '\n\033[1;34m== %s ==\033[0m\n' "$*"; }

# ── 1. Worker user + firewall ────────────────────────────────────────────────
say "1/8 User + firewall"
id -u portal &>/dev/null || adduser --disabled-password --gecos "" portal
ufw allow OpenSSH >/dev/null
ufw allow 80 >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null
echo "Firewall active: only SSH, HTTP, HTTPS are open."

# ── 2. Docker + Nginx + Certbot ──────────────────────────────────────────────
say "2/8 Install Docker, Nginx, Certbot"
command -v docker &>/dev/null || curl -fsSL https://get.docker.com | sh
usermod -aG docker portal
apt-get update -qq
apt-get install -y -qq nginx certbot python3-certbot-nginx git >/dev/null

# ── 3. Code ──────────────────────────────────────────────────────────────────
say "3/8 Fetch code"
if [[ -d "$APP_DIR/.git" ]]; then
  su - portal -c "cd '$APP_DIR' && git pull --ff-only"
else
  su - portal -c "git clone '$REPO_URL' '$APP_DIR'"
fi

# ── 4. Configuration (.env) ──────────────────────────────────────────────────
say "4/8 Configuration"
ENV_FILE="$APP_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  FIELD_KEY=$(openssl rand -base64 32)
  PG_PASS=$(openssl rand -hex 24)
  MINIO_PASS=$(openssl rand -hex 24)
  cat > "$ENV_FILE" <<EOF
# Production configuration — created by deploy-option1.sh $(date -u +%F)
NODE_ENV=production
PORT=4000
HOST=127.0.0.1
APP_ORIGIN=https://$DOMAIN
TRUST_PROXY=true
APPLICATION_FEE_USD=25.00
LOG_LEVEL=info

# Auto-generated. BACK THESE UP in a password manager — losing
# FIELD_ENCRYPTION_KEY makes encrypted candidate IDs permanently unreadable.
FIELD_ENCRYPTION_KEY=$FIELD_KEY
POSTGRES_PASSWORD=$PG_PASS
MINIO_ROOT_PASSWORD=$MINIO_PASS

# ── PASTE the client's keys below (from the Step 9 credentials note) ──
SENDGRID_API_KEY=
EMAIL_FROM=Career Portal <no-reply@$DOMAIN>

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=

PAYPAL_ENV=sandbox
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=

# Optional (leave empty to launch without WhatsApp)
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
EOF
  chown portal:portal "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo
  echo "  A new .env was created with auto-generated secrets."
  echo "  NOW: open a second SSH window and paste the client's keys:"
  echo "      nano $ENV_FILE"
  echo "  (SendGrid is REQUIRED; Stripe/PayPal can stay empty until approved.)"
  echo
  read -r -p "  Press ENTER when .env is filled in... "
fi
if ! grep -q '^SENDGRID_API_KEY=.\+' "$ENV_FILE"; then
  echo "WARNING: SENDGRID_API_KEY is empty — the app refuses to start in production without it."
  read -r -p "  Fill it in (nano $ENV_FILE), then press ENTER... "
fi

# ── 5. Start the stack ───────────────────────────────────────────────────────
say "5/8 Build and start containers (first build takes a few minutes)"
su - portal -c "cd '$APP_DIR' && docker compose -f docker-compose.prod.yml up -d --build"
echo -n "Waiting for the application to report healthy"
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:4000/api/health >/dev/null 2>&1; then
    echo " — OK (database connected)."
    break
  fi
  echo -n "."
  sleep 3
  if [[ $i -eq 30 ]]; then
    echo
    echo "App did not become healthy. Check: docker logs portal-app"
    exit 1
  fi
done

# ── 6. Nginx + HTTPS ─────────────────────────────────────────────────────────
say "6/8 Nginx + HTTPS certificate"
cat > /etc/nginx/sites-available/career-portal <<EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;
    client_max_body_size 12m;
    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
ln -sf /etc/nginx/sites-available/career-portal /etc/nginx/sites-enabled/career-portal
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
certbot --nginx --non-interactive --agree-tos -m "$LE_EMAIL" -d "$DOMAIN" -d "www.$DOMAIN" || {
  echo "Certbot failed — most often DNS has not propagated yet. Re-run this script later; everything else is done."
}

# ── 7. Nightly backup cron ───────────────────────────────────────────────────
say "7/8 Nightly database backup (keeps last 14)"
mkdir -p /home/portal/backups && chown portal:portal /home/portal/backups
CRON_LINE='0 3 * * * docker exec portal-postgres pg_dump -U portal portal | gzip > /home/portal/backups/portal-$(date +\%F).sql.gz && ls -t /home/portal/backups/*.gz | tail -n +15 | xargs -r rm -f'
( crontab -u portal -l 2>/dev/null | grep -v 'portal-postgres pg_dump' ; echo "$CRON_LINE" ) | crontab -u portal -
echo "Backup job installed (03:00 daily). Remind the client: download one file monthly."

# ── 8. First admin ───────────────────────────────────────────────────────────
say "8/8 Create the first admin account"
read -r -p "  Admin email [$LE_EMAIL]: " ADMIN_EMAIL
ADMIN_EMAIL="${ADMIN_EMAIL:-$LE_EMAIL}"
while true; do
  read -r -s -p "  Admin password (12+ chars): " ADMIN_PASS; echo
  [[ ${#ADMIN_PASS} -ge 12 ]] && break
  echo "  Too short."
done
docker exec portal-app npm run admin:create -- "$ADMIN_EMAIL" "$ADMIN_PASS"

say "DONE"
cat <<EOF

  Website:  https://$DOMAIN
  Admin:    https://$DOMAIN/admin   (sign in, complete the MANDATORY 2FA setup,
            and SAVE the recovery codes)

  Remaining manual steps:
   1. Admin Config tab: set fee, enable providers, add WhatsApp/support contacts
   2. Stripe dashboard  -> webhook: https://$DOMAIN/api/webhooks/stripe
      events: checkout.session.completed + checkout.session.async_payment_succeeded
   3. PayPal dashboard  -> webhook: https://$DOMAIN/api/webhooks/paypal
      event: PAYMENT.CAPTURE.COMPLETED
   4. Test: register a candidate, apply, pay with card 4242 4242 4242 4242
   5. When Stripe/PayPal approve: paste live keys into $ENV_FILE, set
      PAYPAL_ENV=live, then:  docker compose -f docker-compose.prod.yml up -d

  Backups land in /home/portal/backups (nightly, keeps 14).
EOF
