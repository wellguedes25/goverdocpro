/**
 * Contrato da linhagem de versões (terceira visão de /linhagem).
 *
 * Fronteira entre a API de leitura e a interface, conforme a documentação do
 * protótipo (documentacao-prototipo-linhagem-goverdoc.pdf, seção 4).
 *
 * REGRA DURA (metadata-only): uma versão carrega apenas dados de cadastro
 * (documento, versão, editor, hospital, situação, data e quantidade de
 * campos). Nunca texto clínico, nunca SQL.
 */

export type MigrationStatus = 'migrado' | 'em-migracao' | 'pendente';

export type EditorVersion = '2.0' | '3.0';

export interface DocumentVersion {
  /** Identificador estável da versão (id_versao no cadastro). */
  id: string;
  /** Nome do documento, ex.: "Evolução Médica". */
  doc: string;
  /** Rótulo da versão, ex.: "Versão 2". */
  ver: string;
  editor: EditorVersion;
  /** Nome do hospital/unidade onde a versão é usada. */
  hosp: string;
  status: MigrationStatus;
  /** Data de criação em ISO (aaaa-mm-dd); a interface formata dd/mm/aaaa. */
  date: string;
  /** Quantidade de campos do formulário. */
  fields: number;
}

/**
 * Relação registrada entre duas versões:
 * - 'veio': a versão de destino foi criada a partir da de origem (cópia/revisão).
 * - 'virou': a versão de destino é a de origem migrada para o editor 3.0.
 */
export type LineageRelationType = 'veio' | 'virou';

export interface LineageVersionLink {
  from: string;
  to: string;
  type: LineageRelationType;
}

export interface LinhagemVersoesResponse {
  versions: DocumentVersion[];
  links: LineageVersionLink[];
  /** true quando os dados são os de exemplo do ambiente de demonstração. */
  demo: boolean;
}
