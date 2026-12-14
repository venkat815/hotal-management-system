import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'ht_admin_session';

function getSigningSecret(): string {
  return process.env['SESSION_SECRET'] || EPHEMERAL_SECRET;
}

export interface AuthenticatedAdmin {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: string;
  authProvider: 'firebase' | 'password';
}

export interface AuthRequest extends Request {
  adminUser?: AuthenticatedAdmin;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

interface SessionPayload {
  sub: number;
  uid: string;
  email: string;
  exp: number;
}

export function createSessionToken(
  userId: number,
  uid: string,
  email: string,
  rememberMe: boolean,
): string {
  const ttlSeconds = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  const payload: SessionPayload = {
    sub: userId,
    uid,
    email,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `ht_sess_${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('ht_sess_')) return null;
  const body = token.slice('ht_sess_'.length);
  const parts = body.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (!parsed || typeof parsed.sub !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      map[key] = decodeURIComponent(val);
    }
  }
  return map;
}

function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (process.env['APP_URL'] ?? '').startsWith('https://')
  );
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  rememberMe: boolean,
): void {
  const isHttps = isHttpsRequest(req);
  const maxAgeSec = rememberMe ? 60 * 60 * 24 * 30 : undefined;
  const directives = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    directives.push('Secure');
    directives.push('Partitioned');
  }
  if (maxAgeSec) {
    directives.push(`Max-Age=${maxAgeSec}`);
  }
  res.setHeader('Set-Cookie', directives.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  const directives = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    directives.push('Secure');
    directives.push('Partitioned');
  }
  res.setHeader('Set-Cookie', directives.join('; '));
}

export async function syncFirebaseAdminUser(
  uid: string,
  email: string,
  name: string,
): Promise<AuthenticatedAdmin | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (existingByUid[0]) {
    const u = existingByUid[0];
    if (!u.isActive || u.role !== 'admin') return null;
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      name: u.name,
      role: u.role,
      authProvider: 'firebase',
    };
  }

  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingByEmail[0]) {
    const u = existingByEmail[0];
    if (!u.isActive || u.role !== 'admin') return null;
    const [updated] = await db
      .update(users)
      .set({ uid, name: name || u.name, updatedAt: new Date() })
      .where(eq(users.id, u.id))
      .returning();
    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      authProvider: 'firebase',
    };
  }

  // Authorize if this is the very first user in the database OR matches configured ADMIN_EMAIL
  const allUsers = await db.select({ id: users.id }).from(users).limit(1);
  const configuredAdminEmail = (process.env['ADMIN_EMAIL'] || '').trim().toLowerCase();
  const canAutoAuthorize =
    allUsers.length === 0 ||
    (configuredAdminEmail.length > 0 && normalizedEmail === configuredAdminEmail);

  if (!canAutoAuthorize) {
    return null;
  }

  const [created] = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      name: name || normalizedEmail.split('@')[0],
      role: 'admin',
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { uid, name: name || normalizedEmail.split('@')[0], updatedAt: new Date() },
    })
    .returning();

  return {
    id: created.id,
    uid: created.uid,
    email: created.email,
    name: created.name,
    role: created.role,
    authProvider: 'firebase',
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  let bearerToken: string | null = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    bearerToken = authHeader.slice('Bearer '.length).trim();
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
  const usedCookieOnly = !bearerToken && Boolean(cookieToken);

  // CSRF guard on state-changing requests authenticated solely via cookie
  if (usedCookieOnly && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const requestedWith = req.headers['x-requested-with'];
    if (requestedWith !== 'HotelThavasiApp') {
      res.status(403).json({ error: 'Forbidden: Missing request verification header.' });
      return;
    }
  }

  const token = bearerToken || cookieToken;
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Administrator sign-in required.' });
    return;
  }

  // 1. Check signed email/password session token
  if (token.startsWith('ht_sess_')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    try {
      const [dbUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1);
      if (!dbUser || !dbUser.isActive || dbUser.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden: Administrator access required.' });
        return;
      }
      req.adminUser = {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        authProvider: 'password',
      };
      next();
      return;
    } catch (error) {
      console.error('Database session lookup failed:', error);
      res.status(500).json({ error: 'Authentication verification failed.' });
      return;
    }
  }

  // 2. Verify Firebase Auth ID token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || '';
    const name = decoded.name || email.split('@')[0] || 'Administrator';
    const adminUser = await syncFirebaseAdminUser(decoded.uid, email, name);
    if (!adminUser) {
      res.status(403).json({
        error:
          'Access denied. Only authorized Hotel Thavasi administrators may access this dashboard.',
      });
      return;
    }
    req.adminUser = adminUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired authentication token.' });
  }
};
