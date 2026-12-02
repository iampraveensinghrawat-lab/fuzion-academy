import crypto from 'crypto';

export const SESSION_COOKIE_NAME = 'fa_session';
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface SessionPayload {
  userId: string;
  email: string;
  role: 'student' | 'teacher' | 'admin' | 'parent';
  exp: number;
}

const VALID_ROLES = new Set<SessionPayload['role']>([
  'student',
  'teacher',
  'admin',
  'parent',
]);

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || 'fuzion-dev-ephemeral-secret-change-in-prod';
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  ttlMs: number = DEFAULT_TTL_MS
): string {
  const fullPayload: SessionPayload = {
    userId: payload.userId,
    email: payload.email,
    role: payload.role,
    exp: Date.now() + ttlMs,
  };

  const encodedPayload = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [encodedPayload, providedSig] = parts;

  try {
    const expectedSigBuf = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest();
    const providedSigBuf = Buffer.from(providedSig, 'base64url');

    if (
      providedSigBuf.length !== expectedSigBuf.length ||
      !crypto.timingSafeEqual(providedSigBuf, expectedSigBuf)
    ) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.role !== 'string' ||
      !VALID_ROLES.has(parsed.role as SessionPayload['role']) ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return {
      userId: parsed.userId,
      email: parsed.email,
      role: parsed.role as SessionPayload['role'],
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function getSessionFromRequest(req: Request): SessionPayload | null {
  const cookieHeader = req.headers.get('cookie');
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;

    const name = pair.slice(0, eqIndex).trim();
    if (name !== SESSION_COOKIE_NAME) continue;

    const rawValue = pair.slice(eqIndex + 1).trim();
    let decodedValue = rawValue;
    try {
      decodedValue = decodeURIComponent(rawValue);
    } catch {
      decodedValue = rawValue;
    }

    return verifySessionToken(decodedValue);
  }

  return null;
}
