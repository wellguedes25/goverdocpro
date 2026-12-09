/**
 * Testes unitários de src/lib/lineage-parser.ts (P1-2c).
 *
 * O parser extrai vínculos de linhagem do SQL das regras dos documentos
 * (scripts de até 12.000 caracteres, truncados silenciosamente na origem) e
 * agrupa documentos em cadeias. Estes testes cobrem as três funções usadas
 * pela tela de Linhagem: extração de códigos, agrupamento em clusters e
 * filtro por foco/profundidade.
 */
import { describe, expect, it } from 'vitest';
import {
  computeClusters,
  extractDocIdsFromSql,
  filterByFocusAndDepth,
  type DocMapEntry,
  type RawPairInput,
} from '@/lib/lineage-parser';
import type { LineageFieldItem } from '@/types/lineage.types';

function docEntry(overrides: Partial<DocMapEntry> = {}): DocMapEntry {
  return {
    title: 'Documento',
    version: 1,
    versionType: 'PUBLISHED',
    tech: 'Editor 3.0',
    engineOrigin: 'V3',
    isLegacyV2: false,
    isBroken: false,
    fields: new Map(),
    ...overrides,
  };
}

function fieldItem(): LineageFieldItem {
  // O filtro só verifica fieldsMap.length; o conteúdo do item não importa.
  return {
    targetTag: 'REGISTRO_CLINICO',
    targetName: 'Registro clínico',
    script: 'SELECT 1 FROM DUAL',
    isDocLevel: false,
    linkKind: 'CONTENT',
    originKind: 'FIELD_ACTION',
  };
}

describe('extractDocIdsFromSql', () => {
  it('extrai CD_DOCUMENTO = número e = string', () => {
    expect(
      extractDocIdsFromSql(
        `SELECT * FROM T WHERE CD_DOCUMENTO = 9001 AND OUTRO.CD_DOCUMENTO = '9002'`
      ).sort((a, b) => a - b)
    ).toEqual([9001, 9002]);
  });

  it('extrai CD_DOCUMENTO IN (lista com aspas e sem aspas)', () => {
    expect(
      extractDocIdsFromSql(`SELECT * FROM T WHERE CD_DOCUMENTO IN (9001, '9002', 9003)`).sort(
        (a, b) => a - b
      )
    ).toEqual([9001, 9002, 9003]);
  });

  it('extrai TO_CHAR(alias.CD_DOCUMENTO) = número', () => {
    expect(
      extractDocIdsFromSql(
        `SELECT * FROM T WHERE TO_CHAR(ED.CD_DOCUMENTO) = '9004'`
      )
    ).toEqual([9004]);
  });

  it('ignora códigos dentro de comentários e de literais textuais', () => {
    const sql = `
      -- CD_DOCUMENTO = 9999
      /* CD_DOCUMENTO = 9998 */
      SELECT 'CD_DOCUMENTO = 9997' AS TEXTO FROM T WHERE CD_DOCUMENTO = 9001
    `;
    expect(extractDocIdsFromSql(sql)).toEqual([9001]);
  });

  it('remove duplicados e ignora zero', () => {
    expect(
      extractDocIdsFromSql(
        `SELECT * FROM T WHERE CD_DOCUMENTO = 9001 OR CD_DOCUMENTO IN (9001, 9002) OR CD_DOCUMENTO = 0`
      ).sort((a, b) => a - b)
    ).toEqual([9001, 9002]);
  });

  it('retorna lista vazia para SQL sem CD_DOCUMENTO', () => {
    expect(extractDocIdsFromSql(`SELECT 1 FROM DUAL`)).toEqual([]);
    expect(extractDocIdsFromSql('')).toEqual([]);
  });
});

describe('computeClusters', () => {
  const docMap = new Map<number, DocMapEntry>([
    [9001, docEntry({ title: 'Doc A' })],
    [9002, docEntry({ title: 'Doc B' })],
    [9003, docEntry({ title: 'Doc C' })],
    [9004, docEntry({ title: 'Doc D' })],
  ]);

  it('agrupa documentos conectados e isola os sem vínculo', () => {
    const { clusters, docClusterMap } = computeClusters(
      [9001, 9002, 9003, 9004],
      [
        { sourceDocId: 9001, targetDocId: 9002, fieldsCount: 3 },
        { sourceDocId: 9002, targetDocId: 9003, fieldsCount: 2 },
      ],
      docMap
    );

    expect(clusters).toHaveLength(2);
    // Maior componente primeiro.
    expect(clusters[0].docIds).toEqual([9001, 9002, 9003]);
    expect(clusters[0].edgeCount).toBe(2);
    expect(clusters[0].totalFieldsLinked).toBe(5);
    expect(clusters[1].docIds).toEqual([9004]);
    expect(docClusterMap.get(9001)).toBe(1);
    expect(docClusterMap.get(9004)).toBe(2);
  });

  it('sinaliza cluster com documento quebrado ou legado V2', () => {
    const map = new Map<number, DocMapEntry>([
      [9001, docEntry({ isBroken: true })],
      [9002, docEntry({ isLegacyV2: true })],
    ]);
    const { clusters } = computeClusters(
      [9001, 9002],
      [{ sourceDocId: 9001, targetDocId: 9002, fieldsCount: 1 }],
      map
    );
    expect(clusters).toHaveLength(1);
    expect(clusters[0].hasBroken).toBe(true);
    expect(clusters[0].hasLegacyV2).toBe(true);
  });

  it('retorna cluster vazio sem documentos', () => {
    const { clusters, docClusterMap } = computeClusters([], [], docMap);
    expect(clusters).toEqual([]);
    expect(docClusterMap.size).toBe(0);
  });
});

describe('filterByFocusAndDepth', () => {
  // Cadeia 9001 -> 9002 -> 9003 -> 9004
  const pairs: RawPairInput[] = [
    { sourceDocId: 9001, targetDocId: 9002, fieldsMap: [fieldItem()] },
    { sourceDocId: 9002, targetDocId: 9003, fieldsMap: [fieldItem()] },
    { sourceDocId: 9003, targetDocId: 9004, fieldsMap: [fieldItem()] },
    // Par sem campos não é vínculo: deve ser ignorado.
    { sourceDocId: 9002, targetDocId: 9999, fieldsMap: [] },
  ];
  const emptySelf = new Map<number, LineageFieldItem[]>();

  it('profundidade 1: só vizinhos diretos do foco', () => {
    const { activeDocIds, hopDistance } = filterByFocusAndDepth(
      9002,
      1,
      pairs,
      emptySelf
    );
    expect([...activeDocIds].sort((a, b) => a - b)).toEqual([9001, 9002, 9003]);
    expect(hopDistance.get(9002)).toBe(0);
    expect(hopDistance.get(9001)).toBe(-1);
    expect(hopDistance.get(9003)).toBe(1);
  });

  it('profundidade 2: alcança dois saltos', () => {
    const { activeDocIds, hopDistance } = filterByFocusAndDepth(
      9002,
      2,
      pairs,
      emptySelf
    );
    expect([...activeDocIds].sort((a, b) => a - b)).toEqual([9001, 9002, 9003, 9004]);
    expect(hopDistance.get(9004)).toBe(2);
  });

  it("profundidade 'all': alcança a cadeia inteira", () => {
    const { activeDocIds } = filterByFocusAndDepth(9001, 'all', pairs, emptySelf);
    expect([...activeDocIds].sort((a, b) => a - b)).toEqual([9001, 9002, 9003, 9004]);
  });

  it('par sem campos não cria vínculo', () => {
    const { activeDocIds } = filterByFocusAndDepth(9002, 'all', pairs, emptySelf);
    expect(activeDocIds.has(9999)).toBe(false);
  });

  it('foco isolado retorna só ele mesmo', () => {
    const { activeDocIds, hopDistance } = filterByFocusAndDepth(
      9004,
      1,
      [],
      emptySelf
    );
    expect([...activeDocIds]).toEqual([9004]);
    expect(hopDistance.get(9004)).toBe(0);
  });
});
