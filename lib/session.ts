/**
 * Sign-in for the Aura web app: one password (AURA_PASSWORD), signed session cookies.
 *
 * Aura can read your email and act for you, so nothing is served until you sign in.
 * The cookie's signature is keyed to the password (or AURA_SESSION_SECRET), so changing the
 * password signs every device out.
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'aura_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Whether a password is set up (without one, Aura stays locked) */
export function passwordConfigured(): boolean {
  return Boolean(process.env.AURA_PASSWORD);
}

function signingKey(): string | null {
  const password = process.env.AURA_PASSWORD;
  if (!password) return null;
  return process.env.AURA_SESSION_SECRET || createHash('sha256').update(`aura-session:${password}`).digest('hex');
}

function sign(payload: string, key: string): string {
  return createHmac('sha256', key).update(payload).digest('base64url');
}

function sameText(a: string, b: string): boolean {
  // Compare digests so the comparison takes the same time whatever the input length
  const da = createHash('sha256').update(a).digest();
  const db = createHash('sha256').update(b).digest();
  return timingSafeEqual(da, db);
}

/** Whether the given password is the configured one */
export function checkPassword(input: unknown): boolean {
  const password = process.env.AURA_PASSWORD;
  return Boolean(password) && typeof input === 'string' && sameText(input, password!);
}

/** A new session token: expiry time and its signature */
export function createSessionToken(now = Date.now()): string {
  const key = signingKey();
  if (!key) throw new Error('AURA_PASSWORD is not set');
  const expires = String(now + SESSION_MAX_AGE_SECONDS * 1000);
  return `${expires}.${sign(`session:${expires}`, key)}`;
}

/** Whether a session token is genuine and unexpired */
export function verifySessionToken(token: string | undefined, now = Date.now()): boolean {
  const key = signingKey();
  if (!key || !token) return false;
  const [expires, signature] = token.split('.');
  if (!expires || !signature || !/^\d+$/.test(expires) || Number(expires) < now) return false;
  return sameText(signature, sign(`session:${expires}`, key));
}
