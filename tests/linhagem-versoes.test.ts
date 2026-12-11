/**
 * Linhagem de versões (terceira visão de /linhagem).
 *
 * Contrato do mock de demonstração para as consultas reais da rota
 * /api/oracle/linhagem-versoes, tradução das linhas para o contrato da
 * interface e a regra dura metadata-only: a resposta carrega apenas dados
 * de cadastro das versões, nunca texto clínico nem SQL.
 */
import { describe, expect, it } from 'vitest';
import { executeDemoQuery } from '@/lib/demo-mock';
import {
  LINHAGEM_LINKS_SQL,
  LINHAGEM_VERSOES_SQL,
  filterLinhagemVersoes,
  mapLinkRows,
  mapVersionRows,
} from '@/lib/linhagem-versoes';

type Row = Record<string, unknown>;

const VERSION_KEYS = ['id', 'doc', 'ver', 'editor', 'hosp', 'status', 'date', 'fields'];

function demoVersions() {
  return mapVersionRows(executeDemoQuery(LINHAGEM_VERSOES_SQL) as Row[]);
}

function demoLinks() {
  const versions = demoVersions();
  return mapLinkRows(
    executeDemoQuery(LINHAGEM_LINKS_SQL) as Row[],
    new Set(versions.map((version) => version.id))
  );
}

describe('contrato do mock de demonstração — linhagem de versões', () => {
  it('versões: devolve as 26 versões de exemplo com as colunas do contrato', () => {
    const rows = executeDemoQuery(LINHAGEM_VERSOES_SQL) as Row[];
    expect(rows).toHaveLength(26);
    for (const row of rows) {
      for (const column of ['ID', 'DOC', 'VER', 'EDITOR', 'HOSP', 'STATUS', 'DATA', 'CAMPOS']) {
        expect(row, `coluna ${column} ausente`).toHaveProperty(column);
      }
    }
  });

  it('ligações: devolve as 20 relações registradas (11 veio, 9 virou)', () => {
    const rows = executeDemoQuery(LINHAGEM_LINKS_SQL) as Row[];
    expect(rows).toHaveLength(20);
    expect(rows.filter((row) => row.TIPO === 'VEIO')).toHaveLength(11);
    expect(rows.filter((row) => row.TIPO === 'VIROU')).toHaveLength(9);
  });

  it('toda ligação aponta para versões existentes (sem órfãs)', () => {
    const versions = demoVersions();
    const links = demoLinks();
    expect(links).toHaveLength(20);
    const ids = new Set(versions.map((version) => version.id));
    for (const link of links) {
      expect(ids.has(link.from)).toBe(true);
      expect(ids.has(link.to)).toBe(true);
    }
  });

  it('conjunto de exemplo: 6 documentos, 4 hospitais, datas em ISO', () => {
    const versions = demoVersions();
    expect(new Set(versions.map((version) => version.doc)).size).toBe(6);
    expect(new Set(versions.map((version) => version.hosp)).size).toBe(4);
    for (const version of versions) {
      expect(version.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(['2.0', '3.0']).toContain(version.editor);
      expect(['migrado', 'em-migracao', 'pendente']).toContain(version.status);
      expect(version.fields).toBeGreaterThan(0);
    }
  });
});

describe('regra metadata-only', () => {
  it('versões mapeadas têm exatamente os campos do contrato', () => {
    for (const version of demoVersions()) {
      expect(Object.keys(version).sort()).toEqual([...VERSION_KEYS].sort());
    }
  });

  it('colunas extras da consulta (texto clínico, SQL) são descartadas', () => {
    const [version] = mapVersionRows([
      {
        ID: 101,
        DOC: 'Evolução Médica',
        VER: 'Versão 2',
        EDITOR: 'V3',
        HOSP: 'Matriz',
        STATUS: 'MIGRADO',
        DATA: '08/07/2025',
        CAMPOS: '22',
        TEXTO_CLINICO: 'conteúdo que nunca deve chegar à interface',
        DS_SQL: 'SELECT ...',
        LO_VALOR: 'script da ação',
      },
    ]);
    expect(Object.keys(version).sort()).toEqual([...VERSION_KEYS].sort());
    expect(JSON.stringify(version)).not.toContain('conteúdo');
    expect(JSON.stringify(version)).not.toContain('SELECT');
    expect(version).toEqual({
      id: '101',
      doc: 'Evolução Médica',
      ver: 'Versão 2',
      editor: '3.0',
      hosp: 'Matriz',
      status: 'migrado',
      date: '2025-07-08',
      fields: 22,
    });
  });

  it('ligações mapeadas têm exatamente from/to/type e traduzem VEIO/VIROU', () => {
    const links = mapLinkRows(
      [
        { ORIGEM: 1, DESTINO: 2, TIPO: 'VEIO', DT_REGISTRO: '2026-01-01' },
        { ORIGEM: 2, DESTINO: 3, TIPO: 'VIROU' },
        { ORIGEM: 3, DESTINO: 99, TIPO: 'VEIO' },
        { ORIGEM: 3, DESTINO: 3, TIPO: 'VEIO' },
        { ORIGEM: 1, DESTINO: 2, TIPO: 'VEIO' },
      ],
      new Set(['1', '2', '3'])
    );
    expect(links).toEqual([
      { from: '1', to: '2', type: 'veio' },
      { from: '2', to: '3', type: 'virou' },
    ]);
    for (const link of links) {
      expect(Object.keys(link).sort()).toEqual(['from', 'to', 'type']);
    }
  });
});

describe('filtro por hospital/editor (servidor)', () => {
  it('hospital: Unidade Sul reduz para 5 versões e só ligações internas', () => {
    const filtered = filterLinhagemVersoes(
      { versions: demoVersions(), links: demoLinks() },
      { hospital: 'Unidade Sul' }
    );
    expect(filtered.versions).toHaveLength(5);
    const ids = new Set(filtered.versions.map((version) => version.id));
    for (const link of filtered.links) {
      expect(ids.has(link.from)).toBe(true);
      expect(ids.has(link.to)).toBe(true);
    }
  });

  it('editor: 3.0 devolve só versões do editor novo', () => {
    const filtered = filterLinhagemVersoes(
      { versions: demoVersions(), links: demoLinks() },
      { editor: '3.0' }
    );
    expect(filtered.versions.length).toBeGreaterThan(0);
    expect(filtered.versions.every((version) => version.editor === '3.0')).toBe(true);
  });

  it('sem filtro: devolve o conjunto completo', () => {
    const filtered = filterLinhagemVersoes(
      { versions: demoVersions(), links: demoLinks() },
      {}
    );
    expect(filtered.versions).toHaveLength(26);
    expect(filtered.links).toHaveLength(20);
  });
});
