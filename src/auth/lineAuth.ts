import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { unauthorized } from '../errors';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      lineUserId?: string;
    }
  }
}

interface VerifyCacheEntry {
  lineUserId: string;
  expiresAtMs: number;
}

/** Verified-token cache, keyed by the raw token, so repeat calls in one session don't all hit LINE. */
const cache = new Map<string, VerifyCacheEntry>();

async function verifyWithLine(idToken: string): Promise<string> {
  const cached = cache.get(idToken);
  if (cached && cached.expiresAtMs > Date.now()) return cached.lineUserId;

  const res = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: config.lineChannelId }),
  });
  if (!res.ok) throw unauthorized('LINE could not verify this token');
  const body = (await res.json()) as { sub?: string; exp?: number };
  if (!body.sub) throw unauthorized('LINE token has no subject');

  cache.set(idToken, { lineUserId: body.sub, expiresAtMs: (body.exp ?? Math.floor(Date.now() / 1000) + 60) * 1000 });
  return body.sub;
}

/**
 * Verifies `Authorization: Bearer <LINE ID token>` and sets req.lineUserId from the
 * token's `sub` claim. Never trusts a user id from the request body.
 *
 * LINE_AUTH_DEV_BYPASS=true (local/dev only) skips the call to LINE and uses the
 * bearer token value itself as the user id, so the API can be exercised without a
 * real LIFF session (e.g. docker compose smoke tests).
 */
export async function requireLineUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw unauthorized();

    if (config.lineAuthDevBypass) {
      req.lineUserId = token;
      return next();
    }
    if (!config.lineChannelId) throw unauthorized('LINE_CHANNEL_ID is not configured on the server');

    req.lineUserId = await verifyWithLine(token);
    next();
  } catch (err) {
    next(err);
  }
}
