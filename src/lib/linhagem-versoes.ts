import type {
  DocumentVersion,
  EditorVersion,
  LineageRelationType,
  LineageVersionLink,
  LinhagemVersoesResponse,
  MigrationStatus,
} from '@/types/linhagem-versoes.types';

/**
 * Linhagem de versões: consultas de leitura, tradução das linhas do Oracle
 * para o contrato da interface e filtro por hospital/editor.
 *
 * Fonte de dados (PRD): tabela explícita `goverdoc_linhagem`, alimentada pelo
 * processo de migração — relação não registrada não vira seta no grafo.
 * As versões vêm do cadastro governado de documentos.
 *
 * ATENÇÃO: nomes de tabela/coluna abaixo são a sugestão da documentação do
 * protótipo (seção 11) e precisam ser validados contra o schema real do
 * DBAMV antes de qualquer DDL ou deploy em produção:
 *
 *   CREATE TABLE goverdoc_linhagem (
 *     id_versao_origem   NUMBER NOT NULL,
 *     id_versao_destino  NUMBER NOT NULL,
 *     tipo_relacao       VARCHAR2(10) NOT NULL, -- VEIO | VIROU
 *     dt_registro        DATE DEFAULT SYSDATE NOT NULL,
 *     CONSTRAINT chk_linhagem_tipo CHECK (tipo_relacao IN ('VEIO','VIROU')),
 *     CONSTRAINT pk_goverdoc_linhagem
 *       PRIMARY KEY (id_versao_origem, id_versao_destino, tipo_relacao)
 *   );
 *
 * `goverdoc_versoes` representa a visão do cadastro de versões (documento,
 * versão, editor, hospital, situação da migração, data e campos). Se o
 * cadastro real tiver outro nome, basta ajustar esta consulta — o contrato
 * devolvido para a interface não muda.
 *
 * REGRA DURA (metadata-only): as consultas selecionam somente colunas de
 * cadastro e os mapeadores abaixo copiam apenas os campos do contrato,
 * descartando qualquer coluna extra que a consulta venha a trazer. Nenhum
 * texto clínico e nenhum SQL chegam à interface por esta rota.
 */

export const LINHAGEM_VERSOES_SQL = `
  SELECT id_versao      AS "ID",
         ds_documento   AS "DOC",
         ds_versao      AS "VER",
         tp_editor      AS "EDITOR",
         nm_hospital    AS "HOSP",
         st_migracao    AS "STATUS",
         TO_CHAR(dt_criacao, 'YYYY-MM-DD') AS "DATA",
         qt_campos      AS "CAMPOS"
    FROM goverdoc_versoes
   ORDER BY ds_documento, dt_criacao, id_versao
`;

export const LINHAGEM_LINKS_SQL = `
  SELECT id_versao_origem  AS "ORIGEM",
         id_versao_destino AS "DESTINO",
         tipo_relacao      AS "TIPO"
    FROM goverdoc_linhagem
   ORDER BY dt_registro, id_versao_origem, id_versao_destino
`;

type Row = Record<string, unknown>;

function asString(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function normalizeStatus(raw: unknown): MigrationStatus {
  const value = asString(raw).toUpperCase();
  if (value === 'MIGRADO' || value === 'MIGRADA') return 'migrado';
  if (value === 'EM_MIGRACAO' || value === 'EM MIGRACAO' || value === 'EM-MIGRACAO') {
    return 'em-migracao';
  }
  return 'pendente';
}

function normalizeEditor(raw: unknown): EditorVersion {
  const value = asString(raw).toUpperCase();
  return value === '3.0' || value === '3' || value === 'V3' ? '3.0' : '2.0';
}

function normalizeRelation(raw: unknown): LineageRelationType {
  return asString(raw).toUpperCase() === 'VIROU' ? 'virou' : 'veio';
}

/** Normaliza a data para ISO (aaaa-mm-dd); aceita ISO e dd/mm/aaaa. */
function normalizeDate(raw: unknown): string {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const value = asString(raw);
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) {
    return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  return value;
}

/**
 * Traduz as linhas da consulta de versões para o contrato da interface.
 * Whitelist estrita: só os campos do contrato são copiados.
 */
export function mapVersionRows(rows: Row[]): DocumentVersion[] {
  return rows
    .map((row) => ({
      id: asString(row.ID),
      doc: asString(row.DOC),
      ver: asString(row.VER),
      editor: normalizeEditor(row.EDITOR),
      hosp: asString(row.HOSP),
      status: normalizeStatus(row.STATUS),
      date: normalizeDate(row.DATA),
      fields: Number(row.CAMPOS) || 0,
    }))
    .filter((version) => version.id !== '' && version.doc !== '');
}

/**
 * Traduz as linhas de `goverdoc_linhagem` para o contrato da interface.
 * Ligações apontando para versões fora do conjunto devolvido são descartadas
 * (sem linha na tabela ou sem versão no cadastro, sem seta no grafo).
 */
export function mapLinkRows(rows: Row[], knownVersionIds: Set<string>): LineageVersionLink[] {
  const seen = new Set<string>();
  const links: LineageVersionLink[] = [];
  for (const row of rows) {
    const from = asString(row.ORIGEM);
    const to = asString(row.DESTINO);
    const type = normalizeRelation(row.TIPO);
    if (!from || !to || from === to) continue;
    if (!knownVersionIds.has(from) || !knownVersionIds.has(to)) continue;
    const key = `${from}>${to}:${type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ from, to, type });
  }
  return links;
}

export interface LinhagemVersoesFilter {
  hospital?: string | null;
  editor?: string | null;
}

/**
 * Filtro por hospital/editor aplicado no servidor. As ligações devolvidas são
 * apenas as que ligam duas versões do conjunto filtrado, como no protótipo.
 */
export function filterLinhagemVersoes(
  data: Pick<LinhagemVersoesResponse, 'versions' | 'links'>,
  filter: LinhagemVersoesFilter
): Pick<LinhagemVersoesResponse, 'versions' | 'links'> {
  const hospital = filter.hospital?.trim();
  const editor = filter.editor?.trim();
  const versions = data.versions.filter((version) => {
    if (hospital && version.hosp !== hospital) return false;
    if (editor && version.editor !== editor) return false;
    return true;
  });
  const visibleIds = new Set(versions.map((version) => version.id));
  const links = data.links.filter((link) => visibleIds.has(link.from) && visibleIds.has(link.to));
  return { versions, links };
}
