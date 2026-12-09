/**
 * Teste de contrato do mock de demonstração (P1-2a).
 *
 * O mock (`executeDemoQuery`, em src/lib/demo-mock.ts) precisa devolver, para
 * cada SQL real que a aplicação envia, as colunas que as telas leem. Este
 * teste executa o mock com as queries exatas de `DEFAULT_SQL_QUERIES` — as
 * mesmas que a rota /api/dashboard/analytics, o catálogo e os KPIs enviam —
 * após aplicar a macro de período, exatamente como `executeQuery` faz no
 * caminho demo, e verifica o contrato de colunas de cada endpoint.
 *
 * Se o mock mudar de formato sem que a tela mude (ou vice-versa), este teste
 * quebra primeiro — antes do usuário ver "0 templates" ou tela vazia.
 */
import { describe, expect, it } from 'vitest';
import { executeDemoQuery } from '@/lib/demo-mock';
import { DEFAULT_SQL_QUERIES } from '@/lib/default-queries';
import { applyPeriodMacro } from '@/lib/period';

type Row = Record<string, unknown>;

function runDemo(sql: string, binds: Record<string, unknown> = {}, days = 30): Row[] {
  return executeDemoQuery(applyPeriodMacro(sql, days), binds) as Row[];
}

function expectNumber(row: Row, key: string) {
  expect(row, `coluna ${key} ausente`).toHaveProperty(key);
  expect(typeof row[key], `coluna ${key} deve ser número`).toBe('number');
  expect(Number.isFinite(row[key] as number)).toBe(true);
}

function expectString(row: Row, key: string) {
  expect(row, `coluna ${key} ausente`).toHaveProperty(key);
  expect(typeof row[key], `coluna ${key} deve ser string`).toBe('string');
}

const ENGINES = [
  { label: 'V2', queries: DEFAULT_SQL_QUERIES.analyticQueries },
  {
    label: 'V3',
    queries: DEFAULT_SQL_QUERIES.analyticQueriesV3 ?? DEFAULT_SQL_QUERIES.analyticQueries,
  },
] as const;

describe.each(ENGINES)('contrato do mock de demonstração — motor $label', ({ queries }) => {
  it('top10: devolve até 10 linhas com CD_DOCUMENTO, DS_DOCUMENTO e QTD_TOTAL', () => {
    const rows = runDemo(queries.top10);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(10);
    for (const row of rows) {
      expectNumber(row, 'CD_DOCUMENTO');
      expectString(row, 'DS_DOCUMENTO');
      expectNumber(row, 'QTD_TOTAL');
    }
  });

  it('idle: devolve CD_DOCUMENTO, DS_DOCUMENTO e STATUS_OCIOSIDADE', () => {
    const rows = runDemo(queries.idle);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expectNumber(row, 'CD_DOCUMENTO');
      expectString(row, 'DS_DOCUMENTO');
      expect(row.STATUS_OCIOSIDADE).toBe('SEM USO NO PERÍODO');
    }
  });

  it('catalogTotals: devolve exatamente uma linha com TOTAL_TEMPLATES numérico (não null)', () => {
    // Regressão do P0-1: o mock antigo devolvia [{ TOTAL_TEMPLATES: null }]
    // e o painel exibia "0 templates ativos" com 10 documentos no catálogo.
    const rows = runDemo(queries.catalogTotals);
    expect(rows).toHaveLength(1);
    expectNumber(rows[0], 'TOTAL_TEMPLATES');
    expect(rows[0].TOTAL_TEMPLATES as number).toBeGreaterThan(0);
  });

  it('volume3m: devolve TOTAL_GERAL_PREENCHIDO e TOTAL_GERAL iguais e positivos', () => {
    const rows = runDemo(queries.volume3m);
    expect(rows).toHaveLength(1);
    expectNumber(rows[0], 'TOTAL_GERAL_PREENCHIDO');
    expectNumber(rows[0], 'TOTAL_GERAL');
    expect(rows[0].TOTAL_GERAL_PREENCHIDO as number).toBeGreaterThan(0);
    expect(rows[0].TOTAL_GERAL).toBe(rows[0].TOTAL_GERAL_PREENCHIDO);
  });

  it('unitAdherence: devolve CD_MULTI_EMPRESA, SIGLA_UNIDADE e QTD_TOTAL_PREENCHIDA', () => {
    const rows = runDemo(queries.unitAdherence);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expectNumber(row, 'CD_MULTI_EMPRESA');
      expectString(row, 'SIGLA_UNIDADE');
      expectNumber(row, 'QTD_TOTAL_PREENCHIDA');
    }
  });

  it('unitInactivity: devolve CD_DOCUMENTO, DS_DOCUMENTO, SIGLA_UNIDADE e DIAS_SEM_USO', () => {
    const rows = runDemo(queries.unitInactivity);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expectNumber(row, 'CD_DOCUMENTO');
      expectString(row, 'DS_DOCUMENTO');
      expectString(row, 'SIGLA_UNIDADE');
      expectNumber(row, 'DIAS_SEM_USO');
    }
  });

  it('volumeTurno: devolve as linhas DIA e NOITE com QTD numérico', () => {
    const rows = runDemo(queries.volumeTurno);
    const turnos = rows.map((r) => r.TURNO);
    expect(turnos).toContain('DIA');
    expect(turnos).toContain('NOITE');
    for (const row of rows) {
      expectNumber(row, 'QTD');
      expect((row.QTD as number) >= 0).toBe(true);
    }
  });

  it('slaAssinatura: devolve faixas com FAIXA_SLA e TOTAL numérico', () => {
    const rows = runDemo(queries.slaAssinatura);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expectString(row, 'FAIXA_SLA');
      expectNumber(row, 'TOTAL');
      expect((row.TOTAL as number) >= 0).toBe(true);
    }
  });
});

describe('contrato do mock — KPIs do painel', () => {
  const kpiV2 = DEFAULT_SQL_QUERIES.kpiQueries;
  const kpiV3 = DEFAULT_SQL_QUERIES.kpiQueriesV3 ?? kpiV2;

  it.each([
    ['V2', kpiV2],
    ['V3', kpiV3],
  ])('total (%s): devolve TOTAL_GERAL_PREENCHIDO numérico', (_label, kpi) => {
    const rows = runDemo(kpi.total);
    expect(rows).toHaveLength(1);
    expectNumber(rows[0], 'TOTAL_GERAL_PREENCHIDO');
  });

  it.each([
    ['V2', kpiV2],
    ['V3', kpiV3],
  ])('prod24h (%s): devolve TOTAL_GERAL, QTD_ASSINADO, QTD_FECHADO e TOTAL', (_label, kpi) => {
    const rows = runDemo(kpi.prod24h);
    expect(rows).toHaveLength(1);
    expectNumber(rows[0], 'TOTAL_GERAL');
    expectNumber(rows[0], 'QTD_ASSINADO');
    expectNumber(rows[0], 'QTD_FECHADO');
    expectNumber(rows[0], 'TOTAL');
  });

  it.each([
    ['V2', kpiV2],
    ['V3', kpiV3],
  ])(
    'assinados (%s): QTD_ASSINADO + QTD_FECHADO somam TOTAL_GERAL',
    (_label, kpi) => {
      const rows = runDemo(kpi.assinados);
      expect(rows).toHaveLength(1);
      expectNumber(rows[0], 'TOTAL_GERAL');
      expectNumber(rows[0], 'QTD_ASSINADO');
      expectNumber(rows[0], 'QTD_FECHADO');
      expect(
        (rows[0].QTD_ASSINADO as number) + (rows[0].QTD_FECHADO as number)
      ).toBe(rows[0].TOTAL_GERAL);
    }
  );
});

describe('contrato do mock — catálogo e similaridade', () => {
  it('activeQuery (V2 e V3): devolve CÓDIGO, NOME, TOTAL e ÚLTIMO USO', () => {
    for (const sql of [DEFAULT_SQL_QUERIES.activeQuery, DEFAULT_SQL_QUERIES.activeQueryV3]) {
      const rows = runDemo(sql);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expectNumber(row, 'CÓDIGO');
        expectString(row, 'NOME');
        expectNumber(row, 'TOTAL');
        expectString(row, 'ÚLTIMO USO');
      }
    }
  });

  it('SIMILARITY_COMPARE: devolve as 8 colunas que o drawer lado a lado lê', () => {
    // A query real é montada por buildSimilarityCompareSql() em
    // src/app/api/oracle/execute/route.ts; o mock casa pelos marcadores
    // TEXTO_ATUAL / TEXTO_ANTERIOR.
    const sql = `SELECT TEXTO_ATUAL, TEXTO_ANTERIOR FROM DBAMV.PW_DOCUMENTO_CLINICO WHERE CD_ATENDIMENTO = :CD_ATENDIMENTO`;
    const rows = runDemo(sql, {
      CD_ATENDIMENTO: 770412,
      CD_DOCUMENTO: 9002,
      IDENTIFICADOR: 'REGISTRO_CLINICO',
      DATA_HORA: '2026-11-23 14:20:00',
    });
    expect(rows).toHaveLength(1);
    for (const key of [
      'TEXTO_ATUAL',
      'TEXTO_ANTERIOR',
      'DATA_HORA_ATUAL',
      'DATA_HORA_ANTERIOR',
      'CD_DOCUMENTO_ATUAL',
      'CD_DOCUMENTO_ANTERIOR',
      'CD_REGISTRO_ATUAL',
      'CD_REGISTRO_ANTERIOR',
    ]) {
      expect(rows[0], `coluna ${key} ausente`).toHaveProperty(key);
    }
    expect(rows[0].TEXTO_ATUAL as string).toContain('Paciente vígil');
  });

  it('busca de similaridade: a lista NÃO expõe texto clínico', () => {
    // A query real é montada na rota /api/oracle/execute (SIMILARIDADE) sobre
    // TB_AUDITORIA_SIMILARIDADE com GRAU_SIMILARIDADE; o mock casa por esses
    // marcadores e deve devolver as linhas sem TEXTO_ATUAL/TEXTO_ANTERIOR.
    const sql = `SELECT A.CD_ATENDIMENTO AS ATENDIMENTO, A.CD_DOCUMENTO AS DOCUMENTO, A.GRAU_SIMILARIDADE AS SCORE FROM TB_AUDITORIA_SIMILARIDADE A WHERE A.CD_DOCUMENTO = :CD_DOCUMENTO`;
    const rows = runDemo(sql, { CD_DOCUMENTO: 9002 });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).not.toHaveProperty('TEXTO_ATUAL');
      expect(row).not.toHaveProperty('TEXTO_ANTERIOR');
      expectNumber(row, 'ATENDIMENTO');
      expectNumber(row, 'DOCUMENTO');
      expectNumber(row, 'SCORE');
    }
  });
});
