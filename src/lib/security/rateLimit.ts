/**
 * Fuzion Academy - Enterprise Security Rate Limiter
 * Provides tiered sliding-window IP rate limiting & per-account exponential backoff
 */

import { NextRequest, NextResponse } from 'next/server';

export type EndpointTier = 'auth' | 'public' | 'user';

interface WindowRecord {
  timestamps: number[];
}

interface AccountBackoffRecord {
  failures: number;
  lockUntil: number;
  lastAttempt: number;
}

// In-memory state with periodic memory cleanup
const ipStore = new Map<string, WindowRecord>();
const accountStore = new Map<string, AccountBackoffRecord>();

// Configurable thresholds with environment variable overrides
export const RATE_LIMIT_CONFIG = {
  auth: {
    max: parseInt(process.env.RATE_LIMIT_AUTH_MAX || '30', 10),
    windowMs: parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS || '60000', 10), // 1 minute
  },
  public: {
    max: parseInt(process.env.RATE_LIMIT_PUBLIC_MAX || '60', 10),
    windowMs: parseInt(process.env.RATE_LIMIT_PUBLIC_WINDOW_MS || '60000', 10),
  },
  user: {
    max: parseInt(process.env.RATE_LIMIT_USER_MAX || '120', 10),
    windowMs: parseInt(process.env.RATE_LIMIT_USER_WINDOW_MS || '60000', 10),
  },
  backoff: {
    baseSeconds: parseInt(process.env.AUTH_BACKOFF_BASE_SEC || '2', 10),
    maxSeconds: parseInt(process.env.AUTH_BACKOFF_MAX_SEC || '60', 10),
    graceAttempts: parseInt(process.env.AUTH_BACKOFF_GRACE || '3', 10), // start backoff after 3 consecutive failures
  },
};

// Periodic garbage collection every 5 minutes to prevent memory leaks
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of ipStore.entries()) {
      record.timestamps = record.timestamps.filter((ts) => now - ts < 300000);
      if (record.timestamps.length === 0) ipStore.delete(key);
    }
    for (const [key, record] of accountStore.entries()) {
      if (record.lockUntil < now && now - record.lastAttempt > 600000) {
        accountStore.delete(key);
      }
    }
  }, 300000);
}

/**
 * Extracts client IP safely from standard proxy headers
 */
export function getClientIp(req: NextRequest | Request): string {
  const headers = req.headers;
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',');
    if (parts[0] && parts[0].trim()) {
      return parts[0].trim();
    }
  }

  const realIp = headers.get('x-real-ip') || headers.get('cf-connecting-ip');
  if (realIp && realIp.trim()) {
    return realIp.trim();
  }

  return '127.0.0.1';
}

/**
 * Sliding window IP-based rate limiting
 */
export function checkIpRateLimit(
  ip: string,
  tier: EndpointTier
): {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  retryAfterSeconds: number;
} {
  const cfg = RATE_LIMIT_CONFIG[tier];
  const now = Date.now();
  const windowStart = now - cfg.windowMs;
  const key = `${tier}:${ip}`;

  let record = ipStore.get(key);
  if (!record) {
    record = { timestamps: [] };
    ipStore.set(key, record);
  }

  // Filter timestamps within the current sliding window
  record.timestamps = record.timestamps.filter((t) => t > windowStart);

  const resetSeconds = Math.ceil(cfg.windowMs / 1000);

  if (record.timestamps.length >= cfg.max) {
    const oldestTimestamp = record.timestamps[0] || now;
    const retryAfterMs = oldestTimestamp + cfg.windowMs - now;
    const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));

    return {
      allowed: false,
      limit: cfg.max,
      remaining: 0,
      resetSeconds,
      retryAfterSeconds,
    };
  }

  record.timestamps.push(now);
  const remaining = Math.max(0, cfg.max - record.timestamps.length);

  return {
    allowed: true,
    limit: cfg.max,
    remaining,
    resetSeconds,
    retryAfterSeconds: 0,
  };
}

/**
 * Account-based exponential backoff checker
 * Prevents credential stuffing against specific accounts without hard lockouts
 */
export function checkAccountBackoff(accountIdentifier: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  consecutiveFailures: number;
} {
  if (!accountIdentifier || !accountIdentifier.trim()) {
    return { allowed: true, retryAfterSeconds: 0, consecutiveFailures: 0 };
  }

  const normalized = accountIdentifier.trim().toLowerCase();
  const record = accountStore.get(normalized);
  const now = Date.now();

  if (!record) {
    return { allowed: true, retryAfterSeconds: 0, consecutiveFailures: 0 };
  }

  if (record.lockUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((record.lockUntil - now) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      consecutiveFailures: record.failures,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    consecutiveFailures: record.failures,
  };
}

/**
 * Records outcome of authentication attempt to update exponential backoff
 */
export function recordAuthAttempt(accountIdentifier: string, success: boolean): void {
  if (!accountIdentifier || !accountIdentifier.trim()) return;

  const normalized = accountIdentifier.trim().toLowerCase();
  const now = Date.now();

  if (success) {
    accountStore.delete(normalized);
    return;
  }

  const current = accountStore.get(normalized) || {
    failures: 0,
    lockUntil: 0,
    lastAttempt: now,
  };

  current.failures += 1;
  current.lastAttempt = now;

  // Apply exponential backoff after grace attempts
  if (current.failures >= RATE_LIMIT_CONFIG.backoff.graceAttempts) {
    const exp = current.failures - RATE_LIMIT_CONFIG.backoff.graceAttempts;
    const backoffSeconds = Math.min(
      RATE_LIMIT_CONFIG.backoff.baseSeconds * Math.pow(2, exp),
      RATE_LIMIT_CONFIG.backoff.maxSeconds
    );
    current.lockUntil = now + backoffSeconds * 1000;
  }

  accountStore.set(normalized, current);
}

/**
 * Standard HTTP Rate Limit Response Generator
 */
export function createRateLimitResponse(
  message: string,
  limit: number,
  remaining: number,
  resetSeconds: number,
  retryAfterSeconds: number
): NextResponse {
  return new NextResponse(
    JSON.stringify({
      error: message,
      retryAfterSeconds,
      rateLimited: true,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Reset': String(resetSeconds),
      },
    }
  );
}
