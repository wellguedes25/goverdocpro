import util from 'util';
import type { Connection, OracleDb, Pool } from 'oracledb';
import { getData, saveData, DbConnection, HospitalMapping } from './storage';
import { decrypt } from './encryption';
import { queryCache, generateCacheKey } from './cache';
import { isDemoConnection, executeDemoQuery } from './demo-mock';
import { applyPeriodMacro, DEFAULT_PERIOD_DAYS, type PeriodFilter } from './period';

function ensureNodeUtilCompatForOracle(): void {
  const utilCompat = util as typeof util & { isDate?: (value: unknown) => value is Date };
  if (typeof utilCompat.isDate !== 'function') {
    utilCompat.isDate = (value: unknown): value is Date => util.types.isDate(value);
  }
}

let cachedOracleDb: OracleDb | null = null;
export async function loadOracleDb(): Promise<OracleDb> {
  ensureNodeUtilCompatForOracle();
  if (!cachedOracleDb) {
    // Carrega driver nativo sob demanda para evitar erro em ambientes sem Oracle ou no Modo Demonstração
    const mod = await import('oracledb');
    cachedOracleDb = mod.default ?? (mod as unknown as OracleDb);
  }
  return cachedOracleDb;
}

interface CustomPool extends Pool {
  currentAlias?: string;
  activeHospitals?: HospitalMapping[];
}

// Tipagem explícita do global em vez de `global as any` — mais seguro em multi-worker
declare global {
  var oraclePools: Map<string, CustomPool> | undefined;
  var clientInitialized: boolean | undefined;
  var __oracleShutdownRegistered: boolean | undefined;
}

function getPoolRegistry(): Map<string, CustomPool> {
  if (!globalThis.oraclePools) {
    globalThis.oraclePools = new Map<string, CustomPool>();
  }
  return globalThis.oraclePools;
}

export function sanitizeHospitalSigla(sigla: string): string {
  const cleaned = String(sigla || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 16);
  return cleaned || 'UNID';
}

export function generateAcronym(name: string): string {
  if (!name) return 'UNID';
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  
  const stopWords = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM', 'PARA', 'COM', 'A', 'O', 'AS', 'OS']);
  const words = normalized.split(/[^A-Z0-9]+/).filter(w => w.length > 0);
  
  if (words.length === 0) return 'UNID';
  if (words.length === 1) {
    return words[0].substring(0, 4);
  }
  
  const relevantWords = words.filter(w => !stopWords.has(w));
  const wordsToUse = relevantWords.length > 0 ? relevantWords : words;
  
  let acronym = wordsToUse.map(w => w.charAt(0)).join('');
  
  if (acronym.length < 2 && wordsToUse[0].length > 1) {
    acronym = wordsToUse[0].substring(0, 3);
  }
  
  return acronym.substring(0, 6);
}

async function fetchActiveHospitals(pool: CustomPool): Promise<HospitalMapping[]> {
  let conn: Connection | undefined;
  try {
    const oracledb = await loadOracleDb();
    conn = await pool.getConnection();
    const result = await conn.execute<{ CD_MULTI_EMPRESA: number; DS_MULTI_EMPRESA: string }>(
      `SELECT CD_MULTI_EMPRESA, DS_MULTI_EMPRESA FROM DBAMV.MULTI_EMPRESAS WHERE SN_ATIVO = 'S' ORDER BY CD_MULTI_EMPRESA`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const rows = result.rows || [];
    return rows.map(row => {
      const id = row.CD_MULTI_EMPRESA;
      const nome = row.DS_MULTI_EMPRESA;
      const sigla = generateAcronym(nome);
      return {
        id,
        nome,
        sigla,
        ativo: true
      };
    });
  } catch (err) {
    console.error('[Oracle] Erro ao buscar empresas ativas:', err);
    return [];
  } finally {
    if (conn) {
      try {
        await conn.close();
      } catch {}
    }
  }
}

// Handler de shutdown gracioso — fecha os pools ao encerrar o servidor
// Garante que conexões Oracle não fiquem abertas após hot-reload ou SIGTERM
export async function resetOraclePool(connectionId?: string): Promise<void> {
  const registry = getPoolRegistry();
  if (connectionId) {
    const targetPool = registry.get(connectionId);
    if (targetPool) {
      try {
        console.log(`[Oracle] Resetando pool de conexões Oracle (${connectionId})...`);
        await targetPool.close(5);
      } catch (err) {
        console.error(`[Oracle] Erro ao resetar pool Oracle (${connectionId}):`, err);
      } finally {
        registry.delete(connectionId);
      }
    }
    return;
  }

  if (registry.size > 0) {
    console.log(`[Oracle] Resetando ${registry.size} pool(s) de conexões Oracle...`);
    for (const [id, pool] of registry.entries()) {
      try {
        await pool.close(5);
      } catch (err) {
        console.error(`[Oracle] Erro ao resetar pool Oracle (${id}):`, err);
      }
    }
    registry.clear();
  }
}

if (typeof process !== 'undefined' && !globalThis.__oracleShutdownRegistered) {
  const closePool = async () => {
    await resetOraclePool();
  };
  process.on('SIGTERM', closePool);
  process.on('SIGINT', closePool);
  // Flag para evitar múltiplos registros em hot-reloads
  globalThis.__oracleShutdownRegistered = true;
}

async function initOracle() {
  if (!globalThis.clientInitialized) {
    try {
      const oracledb = await loadOracleDb();
      const data = await getData();
      const libDir = process.env.ORACLE_CLIENT_PATH || data.oracleClientPath;

      if (!libDir) {
        console.error('❌ Oracle Client Path is not defined in storage.');
        return;
      }

      console.log(`Attempting to initialize Oracle Client (v5 Thick) with libDir: ${libDir}`);
      oracledb.initOracleClient({ libDir });
      globalThis.clientInitialized = true;
      console.log('✅ Oracle Client initialized successfully (Thick Mode v5).');
    } catch (err) {
      const error = err as Error;
      // NJS-011 / NJS-077: já inicializado em hot-reloads — comportamento esperado
      if (error.message.includes('NJS-011') || error.message.includes('NJS-077')) {
        globalThis.clientInitialized = true;
        return;
      }
      console.error('❌ Error initializing Oracle Client:', error.message);
      throw new Error(`Falha crítica ao carregar Oracle Client: ${error.message}`);
    }
  }
}

function normalizeConnectString(connectString: string): string {
  // Normalização: converte host:port:SID para host:port/service_name (Easy Connect)
  const parts = connectString.split(':');
  if (parts.length === 3 && !connectString.includes('/')) {
    return `${parts[0]}:${parts[1]}/${parts[2]}`;
  }
  return connectString;
}

/**
 * Obtém ou cria o pool de conexões para a conexão ativa.
 * Gerencia a destruição do pool anterior se a conexão mudar.
 */
export async function getPool(connection: DbConnection): Promise<CustomPool> {
  await initOracle();

  const alias = connection.id;
  const connectString = normalizeConnectString(connection.connectString);
  const decryptedPassword = decrypt(connection.password || '');
  const registry = getPoolRegistry();

  // Reutiliza pool existente para esta conexão (isolado por connection.id)
  const existingPool = registry.get(alias);
  if (existingPool) {
    return existingPool;
  }

  console.log(`[Oracle] Creating new pool for: ${connection.name} (${alias})`);
  const oracledb = await loadOracleDb();
  const pool = await oracledb.createPool({
    user: connection.user,
    password: decryptedPassword,
    connectString: connectString,
    poolMin: 2,
    poolMax: 15,
    poolIncrement: 2,
    poolTimeout: 60,
    poolPingInterval: 1, // Valida conexões ociosas há > 1s antes de usar, descartando sessões mortas
    stmtCacheSize: 60,
  }) as CustomPool;

  pool.currentAlias = alias;

  try {
    // Busca as empresas ativas dinamicamente
    console.log(`[Oracle] Fetching active companies dynamically for connection: ${connection.name}`);
    const dbHospitals = await fetchActiveHospitals(pool);
    pool.activeHospitals = dbHospitals;
    console.log(`[Oracle] Active companies loaded from database: ${dbHospitals.map(h => `${h.sigla} (${h.id})`).join(', ')}`);

    // Sincroniza com o storage.json
    const storageData = await getData();
    const existingMappings = storageData.hospitalsMapping || [];
    const updatedMappings: HospitalMapping[] = [];
    let changed = false;

    dbHospitals.forEach((dbH, idx) => {
      const match = existingMappings.find(h => h.id === dbH.id);
      if (match) {
        const validSigla = (match.sigla && match.sigla.trim()) ? match.sigla.trim() : (dbH.sigla || generateAcronym(dbH.nome));
        updatedMappings.push({
          id: dbH.id,
          nome: dbH.nome,
          sigla: validSigla,
          ativo: match.ativo
        });
        if (match.nome !== dbH.nome || match.sigla !== validSigla) {
          changed = true;
        }
      } else {
        // Se for uma nova conexão ou empresa nova, ativa por padrão apenas a primeira empresa
        // para não poluir a interface com dezenas de colunas automáticas
        const defaultAtivo = existingMappings.length === 0 ? idx === 0 : false;
        updatedMappings.push({
          ...dbH,
          sigla: dbH.sigla || generateAcronym(dbH.nome),
          ativo: defaultAtivo
        });
        changed = true;
      }
    });

    // Se houve alguma empresa removida do banco, removemos também do storage para limpar lixo
    if (existingMappings.length !== updatedMappings.length) {
      changed = true;
    }

    if (changed) {
      storageData.hospitalsMapping = updatedMappings;
      await saveData(storageData);
      console.log('[Oracle] storage.json hospitalsMapping updated successfully.');
    }
  } catch (syncErr) {
    console.error('[Oracle] Error synchronizing active companies in getPool:', syncErr);
  }

  registry.set(alias, pool);
  return pool;
}

/**
 * Garante que apenas instruções de leitura (SELECT / WITH) sejam executadas pelo portal.
 */
export function assertReadOnlySql(sql: string): void {
  const withoutComments = String(sql || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .trim();

  if (!/^\s*(SELECT|WITH)\b/i.test(withoutComments)) {
    throw new Error('Operação bloqueada por política de segurança Read-Only: apenas consultas SELECT são permitidas.');
  }

  const withoutStringLiterals = withoutComments.replace(/'(?:''|[^'])*'/g, "''");
  const withoutTrailingSemicolon = withoutStringLiterals.replace(/;+\s*$/, '');
  if (withoutTrailingSemicolon.includes(';')) {
    throw new Error('Operação bloqueada por política de segurança Read-Only: múltiplos comandos SQL não são permitidos.');
  }
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|MERGE|CREATE|EXECUTE|EXEC|BEGIN|DECLARE|CALL|LOCK|RENAME)\b/i.test(withoutTrailingSemicolon)) {
    throw new Error('Operação bloqueada por política de segurança Read-Only: apenas consultas SELECT são permitidas.');
  }
}

/** Linha de resultado de consulta: colunas dinâmicas, valores desconhecidos até o narrowing na fronteira. */
export type OracleRow = Record<string, unknown>;

export function normalizeRowKeys(rows: OracleRow[] | undefined): OracleRow[] {
  if (!rows || !Array.isArray(rows)) return [];
  return rows.map(row => {
    if (!row || typeof row !== 'object') return row;
    const cleanRow: OracleRow = {};
    for (const [k, v] of Object.entries(row)) {
      let cleanKey = k.replace(/"/g, '').trim();
      if (cleanKey === 'CÃ“DIGO' || cleanKey === 'CODIGO' || cleanKey === 'CD_DOCUMENTO') {
        cleanKey = 'CÓDIGO';
      } else if (cleanKey === 'ÃšLTIMO USO' || cleanKey === 'ULTIMO USO' || cleanKey === 'LTIMO USO') {
        cleanKey = 'ÚLTIMO USO';
      } else if (cleanKey === 'NM_TITULO' || cleanKey === 'DS_DOCUMENTO') {
        cleanKey = 'NOME';
      }
      cleanRow[cleanKey] = v;
    }
    return cleanRow;
  });
}

export async function executeQuery(
  connection: DbConnection, 
  sql: string, 
  binds: Record<string, unknown> | unknown[] = {},
  options?: { ttlSeconds?: number, forceRefresh?: boolean, periodDays?: number, period?: PeriodFilter }
): Promise<OracleRow[]> {
  assertReadOnlySql(sql);

  const periodInput = options?.period ?? options?.periodDays ?? DEFAULT_PERIOD_DAYS;
  const periodSql = applyPeriodMacro(sql, periodInput);

  if (isDemoConnection(connection)) {
    return executeDemoQuery(periodSql, binds);
  }
  let conn: Connection | undefined;
  try {
    if (!periodSql) {
      throw new Error('A query SQL fornecida é nula ou indefinida. Verifique o arquivo storage.json.');
    }

    const pool = await getPool(connection);

    // Process SQL Macros for dynamic hospitals
    let finalSql = periodSql;
    const data = await getData();
    
    // Mescla os dados do banco (pool) com as preferências de ativação/siglas do storage.json
    const dbHospitals = pool.activeHospitals || [];
    let activeHospitals: HospitalMapping[] = [];
    const configuredMappings = data.hospitalsMapping || [];
    const hasConfigured = configuredMappings.length > 0;

    if (dbHospitals.length > 0) {
      activeHospitals = dbHospitals.map((dbH, idx) => {
        const match = configuredMappings.find(h => h.id === dbH.id);
        const sigla = (match?.sigla && match.sigla.trim()) ? match.sigla.trim() : (dbH.sigla || generateAcronym(dbH.nome));
        // Se já existem configurações salvas no storage, só ativa o que estiver com ativo === true
        const ativo = match ? Boolean(match.ativo) : (!hasConfigured && idx === 0);
        return {
          id: dbH.id,
          nome: dbH.nome,
          sigla,
          ativo
        };
      }).filter(h => h.ativo);
    } else {
      activeHospitals = configuredMappings.filter(h => h.ativo).map(h => ({
        ...h,
        sigla: (h.sigla && h.sigla.trim()) ? h.sigla.trim() : generateAcronym(h.nome)
      }));
    }
    
    const safeHospitals = activeHospitals
      .map((h) => ({
        id: Number(h.id),
        sigla: sanitizeHospitalSigla(h.sigla),
      }))
      .filter((h) => Number.isFinite(h.id));

    // Legacy support for older variables if any still exist
    if (finalSql.includes(':EMPRESAS_ATIVAS')) {
      const idsString = safeHospitals.length > 0 ? safeHospitals.map((h) => h.id).join(', ') : '-1';
      finalSql = finalSql.replace(/:EMPRESAS_ATIVAS/g, idsString);
    }
    if (finalSql.includes(':DECODE_EMPRESAS')) {
      const decodeSequence = safeHospitals.length > 0 ? safeHospitals.map((h) => `${h.id}, '${h.sigla}'`).join(', ') : "0, 'N/A'";
      finalSql = finalSql.replace(/:DECODE_EMPRESAS/g, decodeSequence);
    }

    const decodeSnippet = safeHospitals.flatMap((h) => [h.id, `'${h.sigla}'`]).join(',');

    // Parameterized DYNAMIC_HOSPITALS_DECODE(col) macro
    const decodeParamRegex = /\/\*\s*DYNAMIC_HOSPITALS_DECODE\(([^)]+)\)\s*\*\//gi;
    finalSql = finalSql.replace(decodeParamRegex, (match, col) => {
      return decodeSnippet ? `Decode(${col}, ${decodeSnippet})` : "'NO_HOSPITALS'";
    });

    // New DYNAMIC_HOSPITALS_* macros
    if (finalSql.includes('/* DYNAMIC_HOSPITALS_PIVOT */')) {
      const pivotSnippet = safeHospitals.map((h) => `MAX(CASE WHEN CD_MULTI_EMPRESA = ${h.id} THEN '1' ELSE '0' END) AS "${h.sigla}"`).join(', ');
      // If no active hospitals, we still need a valid column for Oracle
      finalSql = finalSql.replace(/\/\* DYNAMIC_HOSPITALS_PIVOT \*\//g, pivotSnippet || "'1' AS \"NO_HOSPITALS\"");
    }
    
    if (finalSql.includes('/* DYNAMIC_HOSPITALS_DECODE */')) {
      // If no active hospitals, default to 'NO_HOSPITALS'
      finalSql = finalSql.replace(/\/\*\s*DYNAMIC_HOSPITALS_DECODE\s*\*\/(?:\s*AS\s+EMPRESA)?/gi, decodeSnippet ? `Decode(NVL(PA.CD_MULTI_EMPRESA, PAE.CD_MULTI_EMPRESA),${decodeSnippet}) AS EMPRESA` : "'NO_HOSPITALS' AS EMPRESA");
    }
    
    if (finalSql.includes('/* DYNAMIC_HOSPITALS_IN */')) {
      const inSnippet = safeHospitals.map((h) => h.id).join(', ');
      // IN () is invalid in Oracle. We must provide at least one value. '-1' or 'NULL' works if no IDs exist.
      finalSql = finalSql.replace(/\/\* DYNAMIC_HOSPITALS_IN \*\//g, inSnippet || "-1");
    }

    // Remove ponto e vírgula final se houver
    const cleanSql = finalSql.trim().replace(/;$/, '');

    // Verifica o cache DEPOIS das macros para garantir que mudanças de empresas reflitam na chave de cache
    const cacheKey = generateCacheKey(connection.id, cleanSql, binds);
    if (options?.ttlSeconds && options.ttlSeconds > 0 && !options?.forceRefresh) {
      const cached = queryCache.get<OracleRow[]>(cacheKey);
      if (cached !== undefined) {
        console.log(`[Oracle Cache Hit] Returning cached result for query.`);
        return cached;
      }
    }

    conn = await pool.getConnection();

    const oracledb = await loadOracleDb();
    const start = Date.now();
    const result = await conn.execute<OracleRow>(cleanSql, binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      prefetchRows: 100,
      fetchArraySize: 100,
    });
    const elapsed = Date.now() - start;

    if (elapsed > 5000) {
      console.warn(`[Oracle] Slow query (${elapsed}ms): ${cleanSql.substring(0, 100)}...`);
    }

    const rows = normalizeRowKeys(result.rows);

    // Save to cache if requested
    if (options?.ttlSeconds && options.ttlSeconds > 0) {
      queryCache.set(cacheKey, rows, options.ttlSeconds);
    }

    return rows;
  } catch (err) {
    console.error('[Oracle] Database error:', err);
    // Se a sessão foi morta ou a conexão caiu, limpa o pool para que a próxima tentativa abra conexões limpas
    const errMsg =
      err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message || '')
        : '';
    if (
      errMsg.includes('ORA-00028') ||
      errMsg.includes('ORA-28') ||
      errMsg.includes('DPI-1080') ||
      errMsg.includes('ORA-03113') ||
      errMsg.includes('ORA-03114') ||
      errMsg.includes('NJS-003')
    ) {
      console.warn(`[Oracle] Sessão ou conexão morta identificada em ${connection.id}. Resetando o pool correspondente...`);
      await resetOraclePool(connection.id);
    }
    throw err;
  } finally {
    if (conn) {
      try {
        await conn.close();
      } catch (err) {
        console.error('[Oracle] Error returning connection to pool:', err);
      }
    }
  }
}

export async function testConnection(connection: DbConnection) {
  if (isDemoConnection(connection)) {
    return { success: true };
  }
  await initOracle();
  let conn: Connection | undefined;
  try {
    const oracledb = await loadOracleDb();
    const connectString = normalizeConnectString(connection.connectString);
    const decryptedPassword = decrypt(connection.password || '');
    conn = await oracledb.getConnection({
      user: connection.user,
      password: decryptedPassword,
      connectString: connectString,
    });
    return { success: true };
  } catch (err) {
    const error = err as Error;
    return { success: false, error: error.message };
  } finally {
    if (conn) {
      try {
        await conn.close();
      } catch {}
    }
  }
}

/** Retorna o status atual do pool para o healthcheck da Sidebar */
export function getPoolStatus(connectionId?: string): { active: boolean; alias?: string; poolMin?: number; poolMax?: number } {
  const registry = getPoolRegistry();
  const pool = connectionId
    ? registry.get(connectionId)
    : registry.values().next().value;
  if (!pool) {
    return { active: false };
  }
  return {
    active: true,
    alias: pool.currentAlias,
    poolMin: pool.poolMin,
    poolMax: pool.poolMax,
  };
}
