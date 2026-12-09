/**
 * Testes unitários de src/lib/audit-log.ts (LGPD).
 *
 * O log de auditoria registra quem revelou texto clínico, quando e com qual
 * motivo. Os testes apontam AUDIT_LOG_FILE para um arquivo temporário, para
 * nunca tocar no arquivo real (data/audit-logs.ndjson).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let tmpDir = '';
let logFile = '';

beforeAll(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'goverdoc-audit-'));
  logFile = join(tmpDir, 'audit-logs.ndjson');
  process.env.AUDIT_LOG_FILE = logFile;
});

afterAll(() => {
  delete process.env.AUDIT_LOG_FILE;
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('audit-log', () => {
  it('grava a revelação de texto clínico com ator, motivo e referência', async () => {
    const { recordAuditLog, queryAuditLogs } = await import('@/lib/audit-log');

    const entry = await recordAuditLog({
      actorId: 'usr-admin-seed',
      actorName: 'Administrador Goverdoc',
      actorRole: 'ADMIN',
      action: 'VIEW_CLINICAL_TEXT',
      resourceType: 'SIMILARITY_COMPARE',
      resourceRef: 'ATENDIMENTO:770412|DOC:9002|CAMPO:REGISTRO_CLINICO',
      reason: 'Auditoria de similaridade do documento #9002',
      metadata: { engine: 'V3', rowsReturned: 1 },
      ip: '127.0.0.1',
    });

    expect(entry.id).toBeTruthy();
    expect(entry.timestamp).toBeTruthy();
    expect(entry.action).toBe('VIEW_CLINICAL_TEXT');
    expect(entry.reason).toBe('Auditoria de similaridade do documento #9002');

    const { entries, total } = await queryAuditLogs({
      action: 'VIEW_CLINICAL_TEXT',
    });
    expect(total).toBe(1);
    expect(entries[0].actorId).toBe('usr-admin-seed');
    expect(entries[0].resourceRef).toContain('DOC:9002');
  });

  it('filtra por resourceRef e retorna vazio quando não há eventos', async () => {
    const { queryAuditLogs } = await import('@/lib/audit-log');

    const found = await queryAuditLogs({ resourceRef: 'DOC:9002' });
    expect(found.total).toBe(1);

    const missing = await queryAuditLogs({ resourceRef: 'DOC:9999' });
    expect(missing.total).toBe(0);
    expect(missing.entries).toEqual([]);
  });
});
