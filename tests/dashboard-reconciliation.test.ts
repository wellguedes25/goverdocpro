/**
 * Teste de reconciliação dos KPIs do painel contra o mock (P1-2b).
 *
 * Regressão do P0-2 (auditoria de 2026-12-06): o painel exibia números
 * contraditórios — turnos somando 118.170 em 7 dias contra volume de 37.460
 * em 30 dias, e faixas de SLA somando 107.760. Cada card media uma população
 * ou janela diferente, e o mock devolvia literais fixos independentes.
 *
 * Após a correção (P0), volume, turnos e SLA derivam da mesma base sintética
 * (soma dos total90d dos DEMO_DOCS, escalada pelo período). Este teste fixa
 * essa invariante: para o mesmo período, volume total = soma dos turnos =
 * soma das faixas de SLA = soma da adesão por unidade.
 */
import { describe, expect, it } from 'vitest';
import { executeDemoQuery } from '@/lib/demo-mock';
import { DEFAULT_SQL_QUERIES } from '@/lib/default-queries';
import { applyPeriodMacro } from '@/lib/period';

type Row = Record<string, unknown>;

const QUERIES = DEFAULT_SQL_QUERIES.analyticQueries;

function runDemo(sql: string, binds: Record<string, unknown> = {}, days = 30): Row[] {
  return executeDemoQuery(applyPeriodMacro(sql, days), binds) as Row[];
}

function sum(rows: Row[], key: string): number {
  return rows.reduce((acc, row) => acc + (Number(row[key]) || 0), 0);
}

describe.each([7, 30, 90, 365])(
  'reconciliação dos KPIs do painel — período de %s dias',
  (days) => {
    it('volume total = soma dos turnos = soma das faixas de SLA', () => {
      const volumeRows = runDemo(QUERIES.volume3m, {}, days);
      const volume = Number(volumeRows[0].TOTAL_GERAL_PREENCHIDO);
      expect(volume).toBeGreaterThan(0);

      const turnos = runDemo(QUERIES.volumeTurno, {}, days);
      expect(sum(turnos, 'QTD')).toBe(volume);

      const sla = runDemo(QUERIES.slaAssinatura, {}, days);
      expect(sum(sla, 'TOTAL')).toBe(volume);
    });

    it('soma da adesão por unidade = volume total', () => {
      const volumeRows = runDemo(QUERIES.volume3m, {}, days);
      const volume = Number(volumeRows[0].TOTAL_GERAL_PREENCHIDO);

      const adherence = runDemo(QUERIES.unitAdherence, {}, days);
      expect(adherence.length).toBeGreaterThan(0);
      expect(sum(adherence, 'QTD_TOTAL_PREENCHIDA')).toBe(volume);
    });
  }
);

describe('reconciliação do catálogo', () => {
  it('templates ativos = total de templates − ociosos (nunca negativo)', () => {
    // Mesma conta que o painel faz em src/app/dashboard/page.tsx.
    const totalTemplates = Number(
      runDemo(QUERIES.catalogTotals)[0].TOTAL_TEMPLATES
    );
    const idleCount = runDemo(QUERIES.idle).length;
    const activeTemplates = Math.max(0, totalTemplates - idleCount);

    expect(totalTemplates).toBeGreaterThan(0);
    expect(idleCount).toBeGreaterThanOrEqual(0);
    expect(activeTemplates).toBeGreaterThanOrEqual(0);
    expect(activeTemplates).toBeLessThanOrEqual(totalTemplates);
  });

  it('documentos ociosos não aparecem no top 10', () => {
    const idleIds = new Set(runDemo(QUERIES.idle).map((r) => r.CD_DOCUMENTO));
    const top10Ids = runDemo(QUERIES.top10).map((r) => r.CD_DOCUMENTO);
    for (const id of top10Ids) {
      expect(idleIds.has(id)).toBe(false);
    }
  });
});
