import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const LEGACY_CBC_ALGORITHM = 'aes-256-cbc';
const GCM_ALGORITHM = 'aes-256-gcm';
const PREFIX = 'encrypted:';
const GCM_PREFIX = 'encrypted:gcm:';

function parseOrDeriveKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return crypto.createHash('sha256').update(trimmed).digest();
}

function getOrGenerateKey(): Buffer {
  // 1. Prioriza variável de ambiente (obrigatório em containers/Coolify)
  if (process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.trim().length > 0) {
    return parseOrDeriveKey(process.env.ENCRYPTION_KEY);
  }

  // 2. Fallback para arquivo dedicado em data/ (persistente no volume)
  const dataKeyPath = path.join(process.cwd(), 'data', '.encryption_key');
  try {
    if (fs.existsSync(dataKeyPath)) {
      const saved = fs.readFileSync(dataKeyPath, 'utf-8').trim();
      if (saved.length > 0) {
        return parseOrDeriveKey(saved);
      }
    }
  } catch {
    // Segue para fallback .env
  }

  // 3. Fallback legado para .env local
  const envPath = path.join(process.cwd(), '.env');
  try {
    if (fs.existsSync(envPath)) {
      const envContent = fs.readFileSync(envPath, 'utf-8');
      const match = envContent.match(/^ENCRYPTION_KEY=(.+)$/m);
      if (match && match[1] && match[1].trim().length > 0) {
        return parseOrDeriveKey(match[1]);
      }
    }
  } catch {
    // Ignora falha de leitura
  }

  // 4. Gera e persiste em data/.encryption_key (modo restrito 0o600)
  const newKey = crypto.randomBytes(32).toString('hex');
  try {
    const dataDir = path.dirname(dataKeyPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(dataKeyPath, `${newKey}\n`, { encoding: 'utf-8', mode: 0o600 });
    return Buffer.from(newKey, 'hex');
  } catch (persistErr) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        `[Encryption] ENCRYPTION_KEY não configurada e falha ao persistir data/.encryption_key em produção: ${
          persistErr instanceof Error ? persistErr.message : String(persistErr)
        }`
      );
    }
    try {
      fs.writeFileSync(envPath, `\nENCRYPTION_KEY=${newKey}\n`, { encoding: 'utf-8', flag: 'a' });
    } catch {
      // Último recurso em desenvolvimento: usa chave gerada em memória
    }
    return Buffer.from(newKey, 'hex');
  }
}

export function encrypt(text: string): string {
  if (!text) return text;
  if (text.startsWith(PREFIX)) return text; // Already encrypted

  const key = getOrGenerateKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(GCM_ALGORITHM, key, iv);

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `${GCM_PREFIX}${iv.toString('hex')}:${authTag}:${encrypted}`;
}

export function decrypt(encryptedText: string): string {
  if (!encryptedText) return encryptedText;
  if (!encryptedText.startsWith(PREFIX)) return encryptedText; // Not encrypted

  try {
    const key = getOrGenerateKey();

    // Formato autenticado AES-256-GCM
    if (encryptedText.startsWith(GCM_PREFIX)) {
      const parts = encryptedText.substring(GCM_PREFIX.length).split(':');
      if (parts.length !== 3) return encryptedText;

      const iv = Buffer.from(parts[0], 'hex');
      const authTag = Buffer.from(parts[1], 'hex');
      const encryptedData = parts[2];

      const decipher = crypto.createDecipheriv(GCM_ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    }

    // Fallback legado AES-256-CBC para senhas gravadas anteriormente
    const parts = encryptedText.substring(PREFIX.length).split(':');
    if (parts.length !== 2) return encryptedText; // Invalid format

    const iv = Buffer.from(parts[0], 'hex');
    const encryptedData = parts[1];

    const decipher = crypto.createDecipheriv(LEGACY_CBC_ALGORITHM, key, iv);
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    console.error('[Encryption] Failed to decrypt string', error);
    return encryptedText; // Return original if decryption fails (fallback)
  }
}
