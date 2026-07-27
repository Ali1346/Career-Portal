# Deployment

This app is ready for a Node container host such as Render, Railway, Fly.io, or a VPS running Docker.

## Required production services

- PostgreSQL database
- S3-compatible object storage
- SendGrid account for candidate verification emails
- HTTPS reverse proxy or platform-managed TLS

## Required environment variables

```bash
NODE_ENV=production
HOST=0.0.0.0
PORT=4000
APP_ORIGIN=https://your-domain.example
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DB
FIELD_ENCRYPTION_KEY=base64-32-byte-key
S3_BUCKET=portal-uploads
S3_REGION=us-east-1
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
SENDGRID_API_KEY=...
EMAIL_FROM="Career Portal <no-reply@your-domain.example>"
PAYPAL_ENV=sandbox
PAYPAL_CLIENT_ID=...
PAYPAL_CLIENT_SECRET=...
PAYPAL_WEBHOOK_ID=...
TRUST_PROXY=true
```

Generate `FIELD_ENCRYPTION_KEY` with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Docker deploy

```bash
docker build -t job-application-portal .
docker run --env-file .env -p 4000:4000 job-application-portal
```

After the first deploy, create the initial administrator:

```bash
npm run admin:create -- admin@example.com "long-random-password" admin
```

If you run that command inside Docker:

```bash
docker run --rm --env-file .env job-application-portal npm run admin:create -- admin@example.com "long-random-password" admin
```

## Pre-deploy checks

```bash
npm run lint
npm run build
npm test
npm audit --omit=dev
```

## Payment go-live

Keep `PAYPAL_ENV=sandbox` until sandbox order creation, capture, and webhook verification all pass against the deployed URL. Switch to `PAYPAL_ENV=live` only after replacing all PayPal credentials with live app credentials.
