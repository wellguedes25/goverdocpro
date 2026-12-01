import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE_NAME, verifySessionToken, type SessionData } from '@/lib/session';
import { getUserById, toPublicUser, type PublicAppUser } from '@/lib/users';
import { DEMO_CONNECTION, DEMO_CONNECTION_ID } from '@/lib/demo-mock';
import type { DbConnection, StorageData } from '@/lib/storage';

export interface AuthGuardSuccess {
  session: SessionData;
  user: PublicAppUser;
  errorResponse?: undefined;
}

export interface AuthGuardFailure {
  session?: undefined;
  user?: undefined;
  errorResponse: NextResponse;
}

export type AuthGuardResult = AuthGuardSuccess | AuthGuardFailure;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

declare global {
  var __goverdocRateLimit: Map<string, RateLimitEntry> | undefined;
}

function getRateLimitStore(): Map<string, RateLimitEntry> {
  if (!globalThis.__goverdocRateLimit) {
    globalThis.__goverdocRateLimit = new Map<string, RateLimitEntry>();
  }
  return globalThis.__goverdocRateLimit;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'local';
}

export function checkRateLimit(
  bucket: string,
  key: string,
  maxAttempts: number
): { allowed: boolean; retryAfterSeconds: number } {
  const store = getRateLimitStore();
  const compositeKey = `${bucket}:${key}`;
  const now = Date.now();
  const existing = store.get(compositeKey);

  if (!existing || now > existing.resetAt) {
    if (existing) store.delete(compositeKey);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordRateLimitHit(bucket: string, key: string, windowMs: number): void {
  const store = getRateLimitStore();
  const compositeKey = `${bucket}:${key}`;
  const now = Date.now();
  const existing = store.get(compositeKey);

  if (!existing || now > existing.resetAt) {
    store.set(compositeKey, { count: 1, resetAt: now + windowMs });
    return;
  }

  store.set(compositeKey, { count: existing.count + 1, resetAt: existing.resetAt });
}

export function clearRateLimit(bucket: string, key: string): void {
  getRateLimitStore().delete(`${bucket}:${key}`);
}

/**
 * Valida sessão HMAC + status atualizado do usuário em users.json (revogação imediata)
 * e bloqueia conexões PRD caso a conta não esteja explicitamente liberada.
 */
export async function requireSession(options?: { role?: 'ADMIN' }): Promise<AuthGuardResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session || !session.userId) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Sessão não autenticada ou expirada.', code: 'UNAUTHENTICATED' },
        { status: 401 }
      ),
    };
  }

  const liveUser = getUserById(session.userId);
  if (!liveUser || !liveUser.active || liveUser.pendingApproval) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Sessão encerrada ou conta inativa.', code: 'SESSION_REVOKED' },
        { status: 401 }
      ),
    };
  }

  const effectiveRole = liveUser.role;
  const effectivePrdApproved = effectiveRole === 'ADMIN' || Boolean(liveUser.prdApproved);

  if (options?.role === 'ADMIN' && effectiveRole !== 'ADMIN') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Acesso restrito a administradores.' },
        { status: 403 }
      ),
    };
  }

  if (session.connectionId !== DEMO_CONNECTION_ID && !effectivePrdApproved) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Acesso ao ambiente PRD não liberado para esta conta.' },
        { status: 403 }
      ),
    };
  }

  return {
    session: {
      ...session,
      role: effectiveRole,
      prdApproved: effectivePrdApproved,
      email: liveUser.email,
      userName: liveUser.name,
    },
    user: toPublicUser(liveUser),
  };
}

/**
 * Resolve a conexão Oracle isolada pela sessão do usuário (nunca expondo PRD para contas Demo).
 */
export function resolveSessionConnection(
  session: SessionData,
  storageData: StorageData
): { connection: DbConnection | null; isDemo: boolean } {
  const canUsePrd = session.role === 'ADMIN' || Boolean(session.prdApproved);

  if (!canUsePrd || session.connectionId === DEMO_CONNECTION_ID) {
    return { connection: DEMO_CONNECTION, isDemo: true };
  }

  const targetId = session.connectionId || storageData.activeConnectionId;
  if (!targetId) {
    return { connection: null, isDemo: false };
  }

  if (targetId === DEMO_CONNECTION_ID) {
    return { connection: DEMO_CONNECTION, isDemo: true };
  }

  const found = (storageData.connections || []).find(
    (c) => String(c.id) === String(targetId)
  );
  return { connection: found || null, isDemo: false };
}
