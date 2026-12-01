const SESSION_COOKIE_NAME = 'goverdoc_session';
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 horas
let devFallbackWarned = false;

export interface SessionData {
  userId: string;
  username: string;
  email?: string;
  userName: string;
  role: 'ADMIN' | 'ANALISTA';
  prdApproved?: boolean;
  connectionId: string;
  connectionName: string;
  version: 'V2' | 'V3';
  createdAt: number;
  expiresAt: number;
}

function getSessionSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET or ENCRYPTION_KEY must be configured in production.');
  }

  if (!devFallbackWarned) {
    devFallbackWarned = true;
    console.warn(
      '[Session] SESSION_SECRET/ENCRYPTION_KEY não definidos; usando segredo temporário exclusivo de desenvolvimento.'
    );
  }
  return 'goverdoc-dev-only-session-key-change-in-prod';
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const buffer = new ArrayBuffer(hex.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

async function getHmacKey(usages: ('sign' | 'verify')[]): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(getSessionSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

/**
 * Assina um payload com HMAC-SHA256 usando Web Crypto API (compatível com Edge Runtime e Node.js)
 */
async function signPayload(payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await getHmacKey(['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Cria o token assinado de sessão
 */
export async function createSessionToken(data: Omit<SessionData, 'createdAt' | 'expiresAt'>): Promise<string> {
  const now = Date.now();
  const session: SessionData = {
    ...data,
    createdAt: now,
    expiresAt: now + SESSION_DURATION_MS,
  };

  const payload = btoa(JSON.stringify(session));
  const signature = await signPayload(payload);
  return `${payload}.${signature}`;
}

/**
 * Valida o token de sessão em tempo constante via Web Crypto API
 * (compatível com Middleware Edge e Route Handlers Node.js)
 */
export async function verifySessionToken(token: string | undefined | null): Promise<SessionData | null> {
  if (!token) return null;

  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payload, signature] = parts;
    const signatureBytes = hexToBytes(signature);
    if (!signatureBytes) return null;

    const enc = new TextEncoder();
    const key = await getHmacKey(['verify']);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes,
      enc.encode(payload)
    );

    if (!isValid) {
      return null;
    }

    const session: SessionData = JSON.parse(atob(payload));

    if (!session.userId || !session.expiresAt || Date.now() > session.expiresAt) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

export { SESSION_COOKIE_NAME, SESSION_DURATION_MS };
