import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * Log de auditoria (LGPD) em arquivo NDJSON de escrita sequencial
 * (`data/audit-logs.ndjson`, uma linha JSON por evento). O arquivo é
 * append-only: eventos nunca são editados nem apagados pela aplicação.
 *
 * O caminho pode ser sobrescrito pela variável `AUDIT_LOG_FILE` (usado pelos
 * testes automatizados para não tocar no arquivo real).
 *
 * A gravação nunca quebra o fluxo principal: se o disco falhar, o erro é
 * apenas registrado no console e a operação continua.
 */

export type AuditLogAction =
  | 'LOGIN'
  | 'LOGIN_FAIL'
  | 'LOGOUT'
  | 'VIEW_CLINICAL_TEXT'
  | 'RUN_SIMILARITY'
  | 'EXPORT_EXCEL'
  | 'SQL_EXECUTE'
  | 'USER_MUTATION'
  | 'PASSWORD_CHANGE'
  | 'CONFIG_CHANGE';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  action: AuditLogAction;
  resourceType?: string;
  resourceRef?: string;
  /** Motivo/justificativa informado por quem executou a ação (obrigatório para VIEW_CLINICAL_TEXT). */
  reason?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export interface RecordAuditLogInput {
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  action: AuditLogAction;
  resourceType?: string;
  resourceRef?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export function getAuditLogFilePath(): string {
  const override = process.env.AUDIT_LOG_FILE?.trim();
  if (override) return override;
  return path.join(process.cwd(), 'data', 'audit-logs.ndjson');
}

export async function recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry> {
  const entry: AuditLogEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...input,
  };

  try {
    const filePath = getAuditLogFilePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.appendFile(filePath, `${JSON.stringify(entry)}\n`, 'utf-8');
  } catch (err) {
    // A auditoria nunca deve quebrar a operação principal.
    console.error('[AuditLog] Falha ao gravar evento de auditoria:', err);
  }

  return entry;
}

export interface QueryAuditLogsInput {
  action?: string;
  actorId?: string;
  resourceRef?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export async function queryAuditLogs(
  input: QueryAuditLogsInput = {}
): Promise<{ entries: AuditLogEntry[]; total: number }> {
  const filePath = getAuditLogFilePath();
  let raw = '';
  try {
    raw = await fs.readFile(filePath, 'utf-8');
  } catch {
    return { entries: [], total: 0 };
  }

  const all: AuditLogEntry[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      all.push(JSON.parse(trimmed) as AuditLogEntry);
    } catch {
      // Linha corrompida: ignorada, sem quebrar a consulta.
    }
  }

  const from = input.from ? new Date(input.from).getTime() : NaN;
  const to = input.to ? new Date(input.to).getTime() : NaN;
  const filtered = all
    .filter((e) => (input.action ? e.action === input.action : true))
    .filter((e) => (input.actorId ? e.actorId === input.actorId : true))
    .filter((e) =>
      input.resourceRef ? (e.resourceRef || '').includes(input.resourceRef) : true
    )
    .filter((e) => (Number.isNaN(from) ? true : new Date(e.timestamp).getTime() >= from))
    .filter((e) => (Number.isNaN(to) ? true : new Date(e.timestamp).getTime() <= to))
    .sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));

  const total = filtered.length;
  const offset = Math.max(0, input.offset ?? 0);
  const limit = Math.min(200, Math.max(1, input.limit ?? 50));
  return { entries: filtered.slice(offset, offset + limit), total };
}
