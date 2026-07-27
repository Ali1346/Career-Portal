import type { NextFunction, Request, Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { createHash } from 'node:crypto'
import { config } from './config.ts'

export const publicLimiter = rateLimit({
  windowMs: config.RATE_PUBLIC_WINDOW_MS,
  limit: config.RATE_PUBLIC_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again shortly.' },
})

export const statusLimiter = rateLimit({
  windowMs: config.RATE_STATUS_WINDOW_MS,
  limit: config.RATE_STATUS_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many status checks. Please try again shortly.' },
})

export const authIpLimiter = rateLimit({
  windowMs: config.RATE_AUTH_WINDOW_MS,
  limit: config.RATE_AUTH_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Unable to sign in. Please wait and try again.' },
})

type Attempt = { count: number; firstAt: number; blockedUntil: number }
const accountAttempts = new Map<string, Attempt>()

function accountKey(email: unknown) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : 'invalid'
  return createHash('sha256').update(normalized).digest('hex')
}

export function authAccountBackoff(request: Request, response: Response, next: NextFunction) {
  const key = accountKey(request.body?.email)
  const current = accountAttempts.get(key)
  if (current && current.blockedUntil > Date.now()) {
    response.setHeader('Retry-After', Math.ceil((current.blockedUntil - Date.now()) / 1000))
    response.status(429).json({ error: 'Unable to sign in. Please wait and try again.' })
    return
  }
  response.locals.authAccountKey = key
  next()
}

export function recordAuthFailure(response: Response) {
  const key = response.locals.authAccountKey as string | undefined
  if (!key) return
  const now = Date.now()
  const previous = accountAttempts.get(key)
  const count = previous && now - previous.firstAt < config.RATE_AUTH_WINDOW_MS ? previous.count + 1 : 1
  const delay = count >= config.RATE_AUTH_ACCOUNT_MAX
    ? Math.min(config.AUTH_BACKOFF_BASE_MS * 2 ** (count - config.RATE_AUTH_ACCOUNT_MAX), config.AUTH_BACKOFF_MAX_MS)
    : 0
  accountAttempts.set(key, { count, firstAt: previous?.firstAt ?? now, blockedUntil: now + delay })
}

export function clearAuthFailures(response: Response) {
  const key = response.locals.authAccountKey as string | undefined
  if (key) accountAttempts.delete(key)
}

setInterval(() => {
  const expiredBefore = Date.now() - config.RATE_AUTH_WINDOW_MS
  for (const [key, value] of accountAttempts) if (value.firstAt < expiredBefore) accountAttempts.delete(key)
}, config.RATE_AUTH_WINDOW_MS).unref()
