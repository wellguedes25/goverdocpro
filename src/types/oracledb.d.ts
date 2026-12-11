/**
 * Declaração de tipos mínima do driver `oracledb` (v5, Thick Mode).
 *
 * O pacote instalado não traz tipos e `@types/oracledb` não é dependência
 * do projeto. Esta declaração cobre apenas a superfície realmente usada
 * pelo Goverdoc Pro (src/lib/oracle.ts e src/app/api/scripts/route.ts),
 * com os mesmos nomes e assinaturas da API pública do driver, para que o
 * restante do código seja tipado sem recorrer a `any`.
 */
declare module 'oracledb' {
  export type ExecuteOptions = {
    outFormat?: number;
    prefetchRows?: number;
    fetchArraySize?: number;
    resultSet?: boolean;
    autoCommit?: boolean;
  };

  export type BindDefinition = {
    type: number;
    maxSize?: number;
  };

  export type ExecuteManyOptions = {
    autoCommit?: boolean;
    bindDefs?: Record<string, BindDefinition>;
  };

  export interface ResultSet {
    getRows(numRows: number): Promise<unknown[]>;
    close(): Promise<void>;
  }

  export type Result<T> = {
    rows?: T[];
    resultSet?: ResultSet;
  };

  export interface Connection {
    execute<T = Record<string, unknown>>(
      sql: string,
      binds?: Record<string, unknown> | unknown[],
      options?: ExecuteOptions
    ): Promise<Result<T>>;
    executeMany(
      sql: string,
      binds: Array<Record<string, unknown>>,
      options?: ExecuteManyOptions
    ): Promise<unknown>;
    commit(): Promise<void>;
    rollback(): Promise<void>;
    close(): Promise<void>;
  }

  export interface Pool {
    getConnection(): Promise<Connection>;
    close(timeout?: number): Promise<void>;
    poolMin?: number;
    poolMax?: number;
  }

  export interface PoolAttributes {
    user: string;
    password: string;
    connectString: string;
    poolMin?: number;
    poolMax?: number;
    poolIncrement?: number;
    poolTimeout?: number;
    poolPingInterval?: number;
    stmtCacheSize?: number;
  }

  export interface ConnectionAttributes {
    user: string;
    password: string;
    connectString: string;
  }

  export interface OracleDb {
    OUT_FORMAT_OBJECT: number;
    NUMBER: number;
    STRING: number;
    DATE: number;
    initOracleClient(options: { libDir: string }): void;
    createPool(attributes: PoolAttributes): Promise<Pool>;
    getConnection(attributes: ConnectionAttributes): Promise<Connection>;
  }

  const oracledb: OracleDb;
  export default oracledb;
}
